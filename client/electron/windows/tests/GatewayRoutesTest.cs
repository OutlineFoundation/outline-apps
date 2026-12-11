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
using System.Runtime.InteropServices;
using OutlineService;
using Row = OutlineService.Ipv4RoutingTable.MIB_IPFORWARDROW;

public static class GatewayRoutesTest
{
    public static void Run()
    {
        const int tap = 5;
        // A skipped row used to leave the scan pointer in place. Put two
        // ineligible rows before the gateways, and a 0.0.0.0/8 route between them.
        var rows = new[] {
            new Row { dwForwardDest = 1, dwForwardMask = uint.MaxValue },
            new Row { dwForwardIfIndex = tap },
            new Row { dwForwardIfIndex = 9, dwForwardMetric1 = 20 },
            new Row { dwForwardIfIndex = 3, dwForwardMask = 255 }, // 0.0.0.0/8
            new Row { dwForwardIfIndex = 7, dwForwardMetric1 = 10 },
        };
        // GetIpForwardTable returns a DWORD count followed by contiguous native rows.
        int rowSize = Marshal.SizeOf<Row>();
        var table = Marshal.AllocHGlobal(sizeof(uint) + rows.Length * rowSize);
        try
        {
            for (int i = 0; i < rows.Length; i++)
            {
                Marshal.StructureToPtr(rows[i], table + sizeof(uint) + i * rowSize, false);
            }
            Marshal.WriteInt32(table, rows.Length);
            if (Ipv4RoutingTable.FindDefaultGateway(table, tap)?.dwForwardIfIndex != 7)
            {
                throw new Exception("Missed the lower-metric default gateway after a skipped row");
            }
            // Expose only the two ineligible rows to exercise the no-gateway case.
            Marshal.WriteInt32(table, 2);
            if (Ipv4RoutingTable.FindDefaultGateway(table, tap) != null)
            {
                throw new Exception("Selected a non-default route or the TAP adapter");
            }
        }
        finally
        {
            Marshal.FreeHGlobal(table);
        }
    }
}
