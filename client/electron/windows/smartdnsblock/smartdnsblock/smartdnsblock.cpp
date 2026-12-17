// Copyright 2018 The Outline Authors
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

// If this doesn't come first, there will be compile errors.
#include <winsock2.h>

#include <cstddef>
#include <cstring>
#include <iostream>

#include <iphlpapi.h>

#include <fwpmtypes.h>
#include <fwpmu.h>
#include <rpcdce.h>

#if defined(__MINGW32__)
#include "mingw_wfp.h"
#elif defined(_MSC_VER)
#pragma comment(lib, "iphlpapi.lib")
#pragma comment(lib, "fwpuclnt.lib")
#pragma comment(lib, "rpcrt4.lib")
#endif

using namespace ::std;

PCWSTR TAP_DEVICE_NAME = L"outline-tap0";
ULONG GET_ADAPTERS_ADDRESSES_BUFFER_SIZE = 16384;

PCWSTR FILTER_PROVIDER_NAME = L"Outline";
PCWSTR SUBLAYER_NAME = L"Smart DNS Block";

UINT64 MAX_TRIES = 2;
UINT64 LOWER_FILTER_WEIGHT = 10;
UINT64 HIGHER_FILTER_WEIGHT = 20;

// On 32-bit Windows, GetAdaptersAddresses can return nodes aligned to four bytes
// even when the compiler requires eight-byte alignment for IP_ADAPTER_ADDRESSES.
template <typename T>
T ReadAdapterField(const unsigned char* address, size_t offset) {
  T value;
  memcpy(&value, address + offset, sizeof(value));
  return value;
}

bool FindAdapterIndex(const void* adapters, PCWSTR name, UINT32* index) {
  auto address = static_cast<const unsigned char*>(adapters);
  while (address) {
    auto friendlyName = ReadAdapterField<PCWSTR>(
        address, offsetof(IP_ADAPTER_ADDRESSES, FriendlyName));
    if (friendlyName && wcscmp(name, friendlyName) == 0) {
      *index = ReadAdapterField<ULONG>(
          address, offsetof(IP_ADAPTER_ADDRESSES, IfIndex));
      return true;
    }
    address = reinterpret_cast<const unsigned char*>(
        ReadAdapterField<PIP_ADAPTER_ADDRESSES>(
            address, offsetof(IP_ADAPTER_ADDRESSES, Next)));
  }
  return false;
}

bool TestAdapterLookup() {
  alignas(IP_ADAPTER_ADDRESSES) unsigned char storage[2 * sizeof(IP_ADAPTER_ADDRESSES) + 8] = {};
  auto first = storage + 4;
  auto second = first + sizeof(IP_ADAPTER_ADDRESSES);
  auto next = reinterpret_cast<PIP_ADAPTER_ADDRESSES>(second);
  PCWSTR firstName = L"other";
  PCWSTR secondName = TAP_DEVICE_NAME;
  ULONG expectedIndex = 42;
  memcpy(first + offsetof(IP_ADAPTER_ADDRESSES, Next), &next, sizeof(next));
  memcpy(first + offsetof(IP_ADAPTER_ADDRESSES, FriendlyName), &firstName, sizeof(firstName));
  memcpy(second + offsetof(IP_ADAPTER_ADDRESSES, FriendlyName), &secondName, sizeof(secondName));
  memcpy(second + offsetof(IP_ADAPTER_ADDRESSES, IfIndex), &expectedIndex, sizeof(expectedIndex));
  UINT32 index = 0;
  return FindAdapterIndex(first, TAP_DEVICE_NAME, &index) && index == expectedIndex &&
         !FindAdapterIndex(first, L"missing", &index);
}

int main(int argc, char **argv) {
  bool checkAdapters = argc == 2 && strcmp(argv[1], "--check-adapters") == 0;
  if (checkAdapters && !TestAdapterLookup()) {
    wcerr << "synthetic adapter lookup failed" << endl;
    return 1;
  }
  // Lookup the interface index of outline-tap0.
  PIP_ADAPTER_ADDRESSES adaptersAddresses = NULL;

  UINT64 count = 0;
  DWORD result = 0;
  do {
    adaptersAddresses = (IP_ADAPTER_ADDRESSES*)malloc(GET_ADAPTERS_ADDRESSES_BUFFER_SIZE);
    if (!adaptersAddresses) {
      wcerr << "could not allocate network device list" << endl;
      return 1;
    }

    // Required value will be told to GET_ADAPTERS_ADDRESSES_BUFFER_SIZE
    // if GetAdaptersAddresses() returns ERROR_BUFFER_OVERFLOW:
    //   https://docs.microsoft.com/en-us/windows/win32/api/iphlpapi/nf-iphlpapi-getadaptersaddresses#return-value
    result = GetAdaptersAddresses(AF_INET, 0, NULL, adaptersAddresses,
                                  &GET_ADAPTERS_ADDRESSES_BUFFER_SIZE);

    if (result != NO_ERROR) {
      wcerr << "could not fetch network device list: " << result << endl;
      free(adaptersAddresses);
      adaptersAddresses = NULL;
    } else {
      wcout << "fetch network device list success!";
    }
  } while ((result == ERROR_BUFFER_OVERFLOW) && (count++ < MAX_TRIES));

  if (result != NO_ERROR) {
    wcerr << "could not fetch network device list: " << result << endl;
    return 1;
  }

  UINT32 interfaceIndex = 0;
  if (checkAdapters) {
    // Visit every real node without installing WFP filters or requiring a TAP adapter.
    FindAdapterIndex(adaptersAddresses, L"", &interfaceIndex);
    free(adaptersAddresses);
    wcout << "adapter lookup checks passed" << endl;
    return 0;
  }
  bool found = FindAdapterIndex(adaptersAddresses, TAP_DEVICE_NAME, &interfaceIndex);
  free(adaptersAddresses);
  if (!found) {
    wcerr << "could not find " << TAP_DEVICE_NAME << endl;
    return 1;
  }

  wcout << "found " << TAP_DEVICE_NAME << " at index " << interfaceIndex << endl;

  // Connect to the filtering engine. By using a dynamic session, all of our changes are
  // *non-destructive* and will vanish on exit/crash/whatever.
  FWPM_SESSION0 session;
  memset(&session, 0, sizeof(session));
  session.flags = FWPM_SESSION_FLAG_DYNAMIC;

  HANDLE engine = 0;
  result = FwpmEngineOpen0(NULL, RPC_C_AUTHN_DEFAULT, NULL, &session, &engine);
  if (result != ERROR_SUCCESS) {
    wcerr << "could not connect to to filtering engine: " << result << endl;
    return 1;
  }
  wcout << "connected to filtering engine" << endl;

  // Create our own sublayer.
  //
  // This is recommended by the API documentation to avoid weird interactions with other
  // applications' filters:
  //   https://docs.microsoft.com/en-us/windows/desktop/fwp/best-practices
  //
  // Notes:
  //  - Without a unique ID our filters will be added to FWPM_SUBLAYER_UNIVERSAL *even if they
  //    reference this new sublayer*.
  //  - Since the documentation doesn't say much about sublayer weights, we specify the highest
  //    possible sublayer weight. This seems to work well.
  FWPM_SUBLAYER0 sublayer;
  memset(&sublayer, 0, sizeof(sublayer));
  UuidCreate(&sublayer.subLayerKey);
  sublayer.displayData.name = (PWSTR)SUBLAYER_NAME;
  sublayer.weight = MAXUINT16;

  result = FwpmSubLayerAdd0(engine, &sublayer, NULL);
  if (result != ERROR_SUCCESS) {
    wcerr << "could not create filtering sublayer: " << result << endl;
    return 1;
  }
  wcout << "created filtering sublayer" << endl;

  // Create our filters:
  //  - The first blocks all UDP traffic bound for port 53.
  //  - The second allows all traffic on the TAP device.
  //
  // Crucially, the second has a higher weight.
  //
  // Note:
  //  - Since OutlineService adds a blanket block on all IPv6 traffic, we only need to create IPv4
  //    filters.
  //  - Thanks to the simplicity of the filters and how they will be automatically destroyed on
  //    exit, there's no need to use a transaction here.

  // Blanket UDP port 53 block.
  FWPM_FILTER_CONDITION0 udpBlockConditions[2];
  udpBlockConditions[0].fieldKey = FWPM_CONDITION_IP_PROTOCOL;
  udpBlockConditions[0].matchType = FWP_MATCH_EQUAL;
  udpBlockConditions[0].conditionValue.type = FWP_UINT8;
  udpBlockConditions[0].conditionValue.uint16 = IPPROTO_UDP;
  udpBlockConditions[1].fieldKey = FWPM_CONDITION_IP_REMOTE_PORT;
  udpBlockConditions[1].matchType = FWP_MATCH_EQUAL;
  udpBlockConditions[1].conditionValue.type = FWP_UINT16;
  udpBlockConditions[1].conditionValue.uint16 = 53;

  FWPM_FILTER0 udpBlockFilter;
  memset(&udpBlockFilter, 0, sizeof(udpBlockFilter));
  udpBlockFilter.filterCondition = udpBlockConditions;
  udpBlockFilter.numFilterConditions = 2;
  udpBlockFilter.displayData.name = (PWSTR)FILTER_PROVIDER_NAME;
  udpBlockFilter.subLayerKey = sublayer.subLayerKey;
  udpBlockFilter.layerKey = FWPM_LAYER_ALE_AUTH_CONNECT_V4;
  udpBlockFilter.action.type = FWP_ACTION_BLOCK;
  udpBlockFilter.weight.type = FWP_UINT64;
  udpBlockFilter.weight.uint64 = &LOWER_FILTER_WEIGHT;
  UINT64 filterId;
  result = FwpmFilterAdd0(engine, &udpBlockFilter, NULL, &filterId);
  if (result != ERROR_SUCCESS) {
    wcerr << "could not block port 53: " << result << endl;
    return 1;
  }
  wcout << "port 53 blocked with filter " << filterId << endl;

  // Allow all traffic on the TAP device.
  FWPM_FILTER_CONDITION0 tapDeviceAllowCondition[1];
  tapDeviceAllowCondition[0].fieldKey = FWPM_CONDITION_LOCAL_INTERFACE_INDEX;
  tapDeviceAllowCondition[0].matchType = FWP_MATCH_EQUAL;
  tapDeviceAllowCondition[0].conditionValue.type = FWP_UINT32;
  tapDeviceAllowCondition[0].conditionValue.uint32 = interfaceIndex;

  FWPM_FILTER0 tapDeviceAllowFilter;
  memset(&tapDeviceAllowFilter, 0, sizeof(tapDeviceAllowFilter));
  tapDeviceAllowFilter.filterCondition = tapDeviceAllowCondition;
  tapDeviceAllowFilter.numFilterConditions = 1;
  tapDeviceAllowFilter.displayData.name = (PWSTR)FILTER_PROVIDER_NAME;
  tapDeviceAllowFilter.subLayerKey = sublayer.subLayerKey;
  tapDeviceAllowFilter.layerKey = FWPM_LAYER_ALE_AUTH_CONNECT_V4;
  tapDeviceAllowFilter.action.type = FWP_ACTION_PERMIT;
  tapDeviceAllowFilter.weight.type = FWP_UINT64;
  tapDeviceAllowFilter.weight.uint64 = &HIGHER_FILTER_WEIGHT;

  result = FwpmFilterAdd0(engine, &tapDeviceAllowFilter, NULL, &filterId);
  if (result != ERROR_SUCCESS) {
    wcerr << "could not allow traffic on " << TAP_DEVICE_NAME << ": " << result << endl;
    return 1;
  }
  wcout << "allowed traffic on " << TAP_DEVICE_NAME << " with filter " << filterId << endl;

  // Wait forever.
  system("pause");
}
