# Copyright 2026 The Outline Authors
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#     http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

param(
    [Parameter(Mandatory)][ValidateSet('386', 'arm64')][string]$GoArch,
    [Parameter(Mandatory)][string]$TestDirectory
)

$ErrorActionPreference = 'Stop'
$dnsTest = Join-Path $TestDirectory 'windns.test.exe'
$env:GOARCH = $GoArch
$env:CGO_ENABLED = '0'
go test -c -o $dnsTest ./client/go/outline/electron/internal/windns
if ($LASTEXITCODE -ne 0) { throw 'Could not compile the Windows DNS tests' }
# Give the test its own adapter and DNS server. The runner keeps its uplink
# DNS configuration and default route, and Outline stays disconnected.
$machine = [Runtime.InteropServices.RuntimeInformation]::OSArchitecture
$driverArch = if ($machine -eq 'Arm64') { 'arm64' } else { 'amd64' }
$devcon = "./third_party/tap-windows6/bin/$driverArch/devcon.exe"
$existing = @(Get-NetAdapter -IncludeHidden | ForEach-Object InterfaceGuid)
$testAdapter = $null
$nrptRule = $null
try {
    & $devcon install "$env:windir/INF/netloop.inf" '*MSLOOP'
    if ($LASTEXITCODE -ne 0) { throw 'Could not install the Microsoft loopback adapter' }
    for ($i = 0; $i -lt 30; $i++) {
        $testAdapter = Get-NetAdapter -IncludeHidden | Where-Object {
            $_.InterfaceGuid -notin $existing -and $_.InterfaceDescription -like 'Microsoft KM-TEST Loopback Adapter*'
        } | Select-Object -First 1
        if ($testAdapter) { break }
        Start-Sleep -Seconds 1
    }
    if (-not $testAdapter) { throw 'Test adapter did not appear' }
    $index = $testAdapter.InterfaceIndex
    $env:OUTLINE_TEST_DNS_ZONE = "outline-$([guid]::NewGuid().ToString('N')).test"
    $env:OUTLINE_TEST_DNS_INDEX = $index
    $env:OUTLINE_TEST_DNS_IP = '192.0.2.53'
    Set-NetIPInterface -InterfaceIndex $index -AddressFamily IPv4 -InterfaceMetric 5000 -DadTransmits 0
    New-NetIPAddress -InterfaceIndex $index -IPAddress $env:OUTLINE_TEST_DNS_IP -PrefixLength 32 -PolicyStore ActiveStore | Out-Null
    Set-DnsClient -InterfaceIndex $index -RegisterThisConnectionsAddress $false
    Set-DnsClientServerAddress -InterfaceIndex $index -ServerAddresses $env:OUTLINE_TEST_DNS_IP
    & $dnsTest '-test.v' '-test.timeout=1m'
    if ($LASTEXITCODE -ne 0) { throw 'Windows DNS tests failed' }
    # Windows rejects an interface-scoped query for a name under an NRPT rule.
    # The lookup must fall back to the rule's server, which is the same fixture.
    $env:OUTLINE_TEST_DNS_ZONE = "outline-$([guid]::NewGuid().ToString('N')).test"
    $nrptRule = Add-DnsClientNrptRule -Namespace ".$env:OUTLINE_TEST_DNS_ZONE" -NameServers $env:OUTLINE_TEST_DNS_IP -PassThru
    & $dnsTest '-test.v' '-test.timeout=1m' '-test.run=^TestInterfaceDNSOverTCP$'
    if ($LASTEXITCODE -ne 0) { throw 'Windows DNS tests failed under an NRPT rule' }
} finally {
    if ($nrptRule) {
        Remove-DnsClientNrptRule -Name $nrptRule.Name -Force
    }
    if ($testAdapter) {
        & $devcon remove "@$($testAdapter.PnPDeviceID)"
        if ($LASTEXITCODE -ne 0) { throw 'Could not remove the test adapter' }
    }
}
