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
using System.IO.Pipes;
using System.Runtime.InteropServices;
using System.Text;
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

    private static void Reply(NamedPipeServerStream pipe, string action, int index) {
        byte[] data = Encoding.UTF8.GetBytes("{\"action\":\"" + action + "\",\"statusCode\":0,\"connectionStatus\":0,\"gatewayAdapterIndex\":\"" + index + "\"}");
        pipe.Write(data, 0, data.Length);
    }

    // A Shadowsocks UDP reply carries the same address and payload format as
    // the request. Echoing one ciphertext datagram gives us a local peer.
    private static void CheckPacketPath(UdpClient peer) {
        var echo = Task.Run(() => {
            var source = new IPEndPoint(IPAddress.Any, 0);
            byte[] packet = peer.Receive(ref source);
            peer.Send(packet, packet.Length, source);
        });
        using (var app = new UdpClient()) {
            app.Connect("192.0.2.75", 17777);
            app.Client.ReceiveTimeout = 1000;
            byte[] payload = Guid.NewGuid().ToByteArray();
            var source = new IPEndPoint(IPAddress.Any, 0);
            // TAP address and media changes propagate asynchronously.
            for (int i = 0; i < 15; i++) {
                app.Send(payload, payload.Length);
                try {
                    if (!app.Receive(ref source).SequenceEqual(payload))
                        throw new Exception("Unexpected tunneled payload");
                    echo.GetAwaiter().GetResult();
                    Console.WriteLine("UDP round trip via TAP, lwIP and the loopback Shadowsocks endpoint");
                    return;
                } catch (SocketException e) {
                    if (e.SocketErrorCode != SocketError.TimedOut) throw;
                }
            }
            throw new Exception("Timed out waiting for a tunneled UDP reply");
        }
    }

    public static void Run(string backendDir, int index) {
        if (!SetDllDirectory(backendDir)) throw new System.ComponentModel.Win32Exception();
        int token = RegisterCallback(listener);
        try {
            Call("SetVPNStateChangeListener", token.ToString());
            // Supply only the gateway responses. No capture routes are installed
            // on the CI runner. Forwarding uses the installed TAP and real lwIP.
            using (var peer = new UdpClient(new IPEndPoint(IPAddress.Loopback, 0)))
            using (var pipe = new NamedPipeServerStream("OutlineServicePipe", PipeDirection.InOut, 1, PipeTransmissionMode.Message)) {
                var server = Task.Run(() => {
                    pipe.WaitForConnection();
                    Receive(pipe, "configureRouting");
                    Reply(pipe, "configureRouting", -1);
                    Reply(pipe, "statusChanged", index);
                    Receive(pipe, "resetRouting");
                    Reply(pipe, "resetRouting", index);
                });
                int port = ((IPEndPoint)peer.Client.LocalEndPoint).Port;
                Call("EstablishVPN", "{\"vpn\":{\"id\":\"test\"},\"isAutoConnect\":true,\"client\":\"transport: {$type: shadowsocks, endpoint: '127.0.0.1:" + port + "', cipher: chacha20-ietf-poly1305, secret: test}\"}");
                ExpectState("Connecting");
                ExpectState("Connected");
                CheckPacketPath(peer);
                int baseline = 0;
                using (Process self = Process.GetCurrentProcess()) {
                    for (int cycle = 0; cycle < 105; cycle++) {
                        Call("SuspendWindowsVPN", "");
                        ExpectState("Connecting");
                        Call("ResumeWindowsVPN", "");
                        ExpectState("Connected");
                        self.Refresh();
                        if (cycle == 4) baseline = self.HandleCount;
                    }
                    Console.WriteLine("Process handles after warm-up: {0}, after 100 TAP reopens: {1}", baseline, self.HandleCount);
                    if (self.HandleCount > baseline + 16) throw new Exception("TAP handles grew across reconnects");
                }
                Call("CloseVPN", "");
                ExpectState("Disconnecting");
                ExpectState("Disconnected");
                if (!server.Wait(10000)) throw new Exception("Missing reset acknowledgement");
            }
        } finally { UnregisterCallback(token); }
    }
}

