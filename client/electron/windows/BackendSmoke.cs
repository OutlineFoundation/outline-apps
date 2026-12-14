// Copyright 2026 The Outline Authors
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//      http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.Linq;
using System.Net;
using System.Net.Sockets;
using System.IO;
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

// Called by smoke_test_installer.ps1 in a process matching the installed DLL.
public static class BackendSmoke {
    [StructLayout(LayoutKind.Sequential)]
    private struct Result { public IntPtr Output, Error; }
    [DllImport("backend.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern Result InvokeMethod(string method, string input);
    [DllImport("backend.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void FreeCGoString(IntPtr value);
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate IntPtr Callback(IntPtr value);
    [DllImport("backend.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern int RegisterCallback(Callback cb);
    [DllImport("backend.dll", CallingConvention = CallingConvention.Cdecl)]
    private static extern void UnregisterCallback(int token);
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
    private static extern bool SetDllDirectory(string path);

    private static readonly BlockingCollection<string> states = new BlockingCollection<string>();
    private static readonly Callback listener = data => {
        states.Add(Marshal.PtrToStringAnsi(data));
        FreeCGoString(data);
        return IntPtr.Zero;
    };

    private static void Call(string method, string input) {
        var r = InvokeMethod(method, input);
        try {
            if (r.Error != IntPtr.Zero) throw new Exception(method + ": " + Marshal.PtrToStringAnsi(r.Error));
        } finally {
            FreeCGoString(r.Error);
            FreeCGoString(r.Output);
        }
    }

    private static void ExpectState(string status) {
        string state;
        if (!states.TryTake(out state, 10000) || state != "{\"id\":\"test\",\"status\":\"" + status + "\"}")
            throw new Exception("Expected " + status + ", got " + state);
    }

    private static void Receive(NamedPipeServerStream pipe, string action) {
        byte[] buf = new byte[1024];
        int n = pipe.Read(buf, 0, buf.Length);
        if (!pipe.IsMessageComplete || !Encoding.UTF8.GetString(buf, 0, n).Contains("\"action\":\"" + action + "\""))
            throw new Exception("Expected " + action);
    }

    private static void Reply(NamedPipeServerStream pipe, string action, int index, int status = 0) {
        byte[] data = Encoding.UTF8.GetBytes("{\"action\":\"" + action + "\",\"statusCode\":0,\"connectionStatus\":" + status + ",\"gatewayAdapterIndex\":\"" + index + "\"}");
        pipe.Write(data, 0, data.Length);
    }

    // Use new application sockets while the TAP media, address and route come up.
    private static void CheckPacketPath() {
        var tap = new IPEndPoint(IPAddress.Parse("10.0.85.2"), 0);
        var target = new IPEndPoint(IPAddress.Parse("192.0.2.75"), 17777);
        byte[] payload = Guid.NewGuid().ToByteArray();
        var timer = Stopwatch.StartNew();
        while (true) {
            try {
                using (var app = new UdpClient(tap)) {
                    app.Client.ReceiveTimeout = 1000;
                    app.Connect(target);
                    app.Send(payload, payload.Length);
                    var source = new IPEndPoint(IPAddress.Any, 0);
                    if (!app.Receive(ref source).SequenceEqual(payload))
                        throw new Exception("Unexpected tunneled UDP payload");
                }
                break;
            } catch (SocketException e) {
                if (timer.Elapsed >= TimeSpan.FromSeconds(30) ||
                    (e.SocketErrorCode != SocketError.TimedOut && e.SocketErrorCode != SocketError.HostUnreachable &&
                     e.SocketErrorCode != SocketError.NetworkUnreachable && e.SocketErrorCode != SocketError.NetworkDown &&
                     e.SocketErrorCode != SocketError.AddressNotAvailable)) throw;
                Thread.Sleep(250);
            }
        }
        using (var app = new TcpClient(tap)) {
            app.ReceiveTimeout = 5000;
            app.Connect(target);
            var stream = app.GetStream();
            stream.Write(payload, 0, payload.Length);
            using (var reader = new BinaryReader(stream)) {
                if (!reader.ReadBytes(payload.Length).SequenceEqual(payload))
                    throw new Exception("Unexpected tunneled TCP payload");
            }
        }
        Console.WriteLine("UDP and TCP round trips via TAP, lwIP and the loopback Shadowsocks endpoint");
    }

    // Keep both application sockets open across every gateway notification.
    // The loopback peer remains reachable on the original TCP connection.
    private static void CheckGatewayChange(NamedPipeServerStream pipe, int index) {
        var tap = new IPEndPoint(IPAddress.Parse("10.0.85.2"), 0);
        var target = new IPEndPoint(IPAddress.Parse("192.0.2.75"), 17777);
        using (var tcp = new TcpClient(tap))
        using (var udp = new UdpClient(tap)) {
            tcp.ReceiveTimeout = 5000;
            tcp.Connect(target);
            udp.Client.ReceiveTimeout = 1000;
            udp.Connect(target);
            var stream = tcp.GetStream();
            using (var reader = new BinaryReader(stream)) {
                Action checkTCP = () => {
                    byte[] data = Guid.NewGuid().ToByteArray();
                    stream.Write(data, 0, data.Length);
                    if (!reader.ReadBytes(data.Length).SequenceEqual(data))
                        throw new Exception("Lost the established TCP stream across a gateway change");
                };
                checkTCP();
                CheckDatagram(udp, true);

                // A positive index with no such interface forces Winsock to
                // reject new upstream binds. An old UDP association would echo.
                Reply(pipe, "statusChanged", Int32.MaxValue);
                ExpectState("Connecting");
                ExpectState("Connected");
                checkTCP();
                CheckDatagram(udp, false);

                Reply(pipe, "statusChanged", -1, 2);
                ExpectState("Connecting");
                CheckDatagram(udp, false);

                Reply(pipe, "statusChanged", index);
                ExpectState("Connected");
                checkTCP();
                CheckDatagram(udp, true);
            }
        }
        Console.WriteLine("TCP stream survived gateway changes and the same UDP socket recovered after uplink loss");
    }

    private static void CheckDatagram(UdpClient udp, bool expectEcho) {
        var source = new IPEndPoint(IPAddress.Any, 0);
        var timer = Stopwatch.StartNew();
        byte[] data = Guid.NewGuid().ToByteArray();
        // lwIP releases an old association asynchronously. Retry on the same
        // socket so recovery requires reusing its application source port.
        do {
            udp.Send(data, data.Length);
            try {
                if (!udp.Receive(ref source).SequenceEqual(data) || !expectEcho)
                    throw new Exception("Unexpected UDP echo during gateway change");
                return;
            } catch (SocketException e) {
                if (e.SocketErrorCode != SocketError.TimedOut) throw;
                if (!expectEcho) return;
            }
        } while (timer.Elapsed < TimeSpan.FromSeconds(8));
        throw new Exception("UDP association failed to recover on the selected adapter");
    }

    // The peer counts HTTP reports. A one-shot reporter runs once per VPN session
    // even when its direct sockets change adapters or the TAP device reopens.
    private static void ExpectOneReport() {
        var timer = Stopwatch.StartNew();
        do {
            using (var tcp = new TcpClient("192.0.2.75", 17778)) {
                tcp.ReceiveTimeout = 5000;
                var stream = tcp.GetStream();
                stream.WriteByte(0);
                using (var reader = new StreamReader(stream)) {
                    int count = Int32.Parse(reader.ReadLine());
                    if (count == 1) return;
                    if (count > 1) throw new Exception("Reporter restarted during handoff: " + count);
                }
            }
            Thread.Sleep(100);
        } while (timer.Elapsed < TimeSpan.FromSeconds(5));
        throw new Exception("Missing initial session report");
    }

    private static NamedPipeServerStream ServicePipe() {
        return new NamedPipeServerStream("OutlineServicePipe", PipeDirection.InOut, 1, PipeTransmissionMode.Message);
    }

    private static Task Serve(NamedPipeServerStream pipe, int index, bool offline) {
        return Task.Run(() => {
            pipe.WaitForConnection();
            Receive(pipe, "configureRouting");
            Reply(pipe, "configureRouting", offline ? -1 : index);
            if (offline) Reply(pipe, "statusChanged", index);
        });
    }

    private static void CloseVPN(NamedPipeServerStream pipe, int index) {
        var server = Task.Run(() => {
            Receive(pipe, "resetRouting");
            Reply(pipe, "resetRouting", index);
        });
        Call("CloseVPN", "");
        ExpectState("Disconnecting");
        ExpectState("Disconnected");
        if (!server.Wait(10000)) throw new Exception("Missing reset acknowledgement");
    }

    public static void Run(string backendDir, int index) {
        if (!SetDllDirectory(backendDir)) throw new System.ComponentModel.Win32Exception();
        int port = Int32.Parse(Environment.GetEnvironmentVariable("OUTLINE_TEST_PEER_PORT"));
        const string tapConfig = "\"interfaceName\":\"outline-tap0\",\"ipAddress\":\"10.0.85.2\",\"dnsLinkLocalAddress\":\"169.254.113.53\"";
        string client = "\"client\":\"transport: {endpoint: '127.0.0.1:" + port + "', cipher: chacha20-ietf-poly1305, secret: test}\\nreporter: {$type: http, request: {url: 'http://192.0.2.75/session-report'}}\"";
        int token = RegisterCallback(listener);
        try {
            Call("SetVPNStateChangeListener", token.ToString());
            using (var pipe = ServicePipe()) {
                var server = Serve(pipe, index, true);
                Call("EstablishVPN", "{\"vpn\":{\"id\":\"test\"," + tapConfig + "}," + client + ",\"isAutoConnect\":true}");
                ExpectState("Connecting");
                ExpectState("Connected");
                server.GetAwaiter().GetResult();
                CheckPacketPath();
                ExpectOneReport();
                CheckGatewayChange(pipe, index);
                int[] counts = new int[3];
                using (Process self = Process.GetCurrentProcess()) {
                    // Compare equal bursts after the runtime thread pools have
                    // warmed up. Sample at idle so in-flight health probes and
                    // finalizers in the test host do not skew the comparison.
                    for (int batch = 1; ; batch++) {
                        for (int cycle = 0; cycle < 100; cycle++) {
                            Call("SuspendWindowsVPN", "");
                            ExpectState("Connecting");
                            Call("ResumeWindowsVPN", "");
                            ExpectState("Connected");
                        }
                        Thread.Sleep(2000);
                        GC.Collect();
                        GC.WaitForPendingFinalizers();
                        self.Refresh();
                        int handles = self.HandleCount;
                        Console.WriteLine("After {0} TAP reopens: {1} handles, {2} threads", 100 * batch, handles, self.Threads.Count);
                        // The CLR and Go can add worker threads in later batches.
                        // Require a plateau across three consecutive samples.
                        counts[(batch - 1) % counts.Length] = handles;
                        if (batch >= counts.Length && counts.Max() - counts.Min() <= 16) break;
                        if (batch == 8) throw new Exception("VPN host handle count did not stabilize");
                    }
                }
                CheckPacketPath();
                ExpectOneReport();
                Console.WriteLine("One session report across gateway changes and power cycles");
                CloseVPN(pipe, index);
            }
            using (var pipe = ServicePipe()) {
                var configured = Serve(pipe, index, false);
                // Also exercise the older request shape, which supplied only the VPN ID.
                Call("EstablishVPN", "{\"vpn\":{\"id\":\"test\"}," + client + "}");
                ExpectState("Connecting");
                ExpectState("Connected");
                configured.GetAwaiter().GetResult();
                CloseVPN(pipe, index);
            }
        } finally { UnregisterCallback(token); }
    }
}
