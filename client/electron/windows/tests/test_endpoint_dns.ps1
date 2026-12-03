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
# Send only a fresh test namespace to the local TCP DNS fixture. The runner
# keeps its normal DNS servers, default route and disconnected VPN.
$dnsTest = Join-Path $TestDirectory 'windns.test.exe'
$env:GOARCH = $GoArch
$env:CGO_ENABLED = '0'
go test -c -o $dnsTest ./client/go/outline/electron/internal/windns
if ($LASTEXITCODE -ne 0) { throw 'Could not compile the Windows DNS tests' }
$uplink = Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -and $_.IPv4Address } | Select-Object -First 1
if (-not $uplink) { throw 'No IPv4 gateway interface found' }
$env:OUTLINE_TEST_DNS_ZONE = "outline-$([guid]::NewGuid().ToString('N')).test"
$env:OUTLINE_TEST_DNS_INDEX = $uplink.InterfaceIndex
$env:OUTLINE_TEST_DNS_IP = @($uplink.IPv4Address)[0].IPAddress
$rule = Add-DnsClientNrptRule -Namespace ".$env:OUTLINE_TEST_DNS_ZONE" -NameServers $env:OUTLINE_TEST_DNS_IP -PassThru
try {
    & $dnsTest '-test.v' '-test.timeout=1m'
    if ($LASTEXITCODE -ne 0) { throw 'Windows DNS tests failed' }
} finally {
    Remove-DnsClientNrptRule -Name $rule.Name -Force
}
