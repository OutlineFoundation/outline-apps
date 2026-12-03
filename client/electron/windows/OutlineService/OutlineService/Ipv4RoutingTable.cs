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

namespace OutlineService
{
    internal static class Ipv4RoutingTable
    {
        // Managed layout of MIB_IPFORWARDROW from the Windows SDK's ipmib.h.
        // GetIpForwardTable returns native memory. The .NET Framework marshaler
        // needs the row's field order and widths to read it and advance to the next row.
        // https://learn.microsoft.com/en-us/windows/win32/api/ipmib/ns-ipmib-mib_ipforwardrow
        [StructLayout(LayoutKind.Sequential)]
        internal class MIB_IPFORWARDROW
        {
            internal uint dwForwardDest;
            internal uint dwForwardMask;
            internal uint dwForwardPolicy;
            internal uint dwForwardNextHop;
            internal int dwForwardIfIndex;
            internal uint dwForwardType;
            internal uint dwForwardProto;
            internal uint dwForwardAge;
            internal uint dwForwardNextHopAS;
            internal uint dwForwardMetric1;
            internal uint dwForwardMetric2;
            internal uint dwForwardMetric3;
            internal uint dwForwardMetric4;
            internal uint dwForwardMetric5;
        }

        // Read the variable-length MIB_IPFORWARDTABLE one row at a time.
        internal static MIB_IPFORWARDROW FindDefaultGateway(IntPtr table, int tapInterfaceIndex)
        {
            int count = Marshal.ReadInt32(table);
            int rowSize = Marshal.SizeOf(typeof(MIB_IPFORWARDROW));
            var firstRow = table + sizeof(uint);
            MIB_IPFORWARDROW best = null;
            for (int i = 0; i < count; i++)
            {
                var row = Marshal.PtrToStructure<MIB_IPFORWARDROW>(firstRow + i * rowSize);
                if (row.dwForwardDest == 0 && row.dwForwardMask == 0 && row.dwForwardIfIndex != tapInterfaceIndex
                    && (best == null || row.dwForwardMetric1 < best.dwForwardMetric1))
                {
                    best = row;
                }
            }
            return best;
        }
    }
}
