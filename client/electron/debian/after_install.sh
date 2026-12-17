#!/bin/bash

# Copyright 2024 The Outline Authors
#
# Licensed under the Apache License, Version 2.0 (the "License");
# you may not use this file except in compliance with the License.
# You may obtain a copy of the License at
#
#      http://www.apache.org/licenses/LICENSE-2.0
#
# Unless required by applicable law or agreed to in writing, software
# distributed under the License is distributed on an "AS IS" BASIS,
# WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
# See the License for the specific language governing permissions and
# limitations under the License.

# Dependencies:
#   - libcap2-bin: setcap

set -eux

# The application process creates its TUN interface and marks proxy sockets, so
# it still requires CAP_NET_ADMIN until those operations move to a privileged
# helper. NetworkManager performs the remaining network configuration; the
# application does not need CAP_DAC_OVERRIDE.
/usr/sbin/setcap cap_net_admin=ep /opt/Outline/Outline

# From electron's hint:
#   > The SUID sandbox helper binary was found, but is not configured correctly.
#   > Rather than run without sandboxing I'm aborting now. You need to make sure
#   > that /opt/Outline/chrome-sandbox is owned by root and has mode 4755.
#
# https://github.com/electron/electron/issues/42510
/usr/bin/chmod 4755 /opt/Outline/chrome-sandbox
