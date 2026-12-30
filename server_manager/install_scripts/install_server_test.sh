#!/bin/bash
#
# Copyright 2026 The Outline Authors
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

set -euo pipefail

INSTALLER="$(dirname "${BASH_SOURCE[0]}")/install_server.sh"
TEST_DIR="$(mktemp -d)"
readonly INSTALLER TEST_DIR
function cleanup() {
  rm -f -- "${TEST_DIR}"/{swapfile,active,output,meminfo,helpers.sh,full-log,last-error}
  if [[ -d "${TEST_DIR}/fstab" ]]; then
    rmdir -- "${TEST_DIR}/fstab"
  else
    rm -f -- "${TEST_DIR}/fstab"
  fi
  rmdir -- "${TEST_DIR}"
}
trap cleanup EXIT
# shellcheck disable=SC2034 # Used by the extracted logging helpers.
readonly FULL_LOG="${TEST_DIR}/full-log" LAST_ERROR="${TEST_DIR}/last-error" SENTRY_LOG_FILE=''

# Load only the installer helpers, not the entry point, and use scratch files.
sed -n '/^function log_command()/,/^function command_exists/{ /^function command_exists/!p; }
  /^function log_for_sentry()/,/^}/p
  /^readonly MIN_MEMORY_PLUS_SWAP_KIB=/,/^function verify_docker_running()/{ /^function verify_docker_running()/!p; }' \
  "${INSTALLER}" |
  sed "s#'/swapfile'#'${TEST_DIR}/swapfile'#; s#/proc/meminfo#${TEST_DIR}/meminfo#g; s#/etc/fstab#${TEST_DIR}/fstab#g" \
    > "${TEST_DIR}/helpers.sh"
# shellcheck source=/dev/null
source "${TEST_DIR}/helpers.sh"

function fallocate() {
  [[ "$1" == --length ]] && truncate --size "$2" -- "$3"
}
function mkswap() {
  [[ "$(stat -c %a "$1")" == 600 ]]
}
function swapon() {
  [[ "${FAIL_SWAPON:-0}" == 0 ]] && touch -- "${TEST_DIR}/active"
}
function swapoff() {
  [[ "${FAIL_SWAPOFF:-0}" == 0 ]] && rm -- "${TEST_DIR}/active"
}
function assert() {
  local -r description="$1"
  shift
  if ! "$@"; then
    printf 'FAIL: %s\n' "${description}" >&2
    exit 1
  fi
}

function assert_no_swap() {
  [[ ! -e "${SWAP_FILE}" && ! -e "${TEST_DIR}/active" ]]
}

printf 'MemTotal: 2097152 kB\nSwapTotal: 0 kB\n' > "${TEST_DIR}/meminfo"
maybe_add_swap </dev/null > "${TEST_DIR}/output"
assert 'no prompt at the 2 GiB threshold' test ! -s "${TEST_DIR}/output"
assert 'no swap file at the 2 GiB threshold' assert_no_swap

printf 'MemTotal: 1048576 kB\nSwapTotal: 1048572 kB\n' > "${TEST_DIR}/meminfo"
maybe_add_swap <<< n > "${TEST_DIR}/output"
assert 'a declined prompt has no side effects' assert_no_swap

printf 'MemTotal: 1048576 kB\nSwapTotal: 0 kB\n' > "${TEST_DIR}/meminfo"
: > "${TEST_DIR}/fstab"
maybe_add_swap </dev/null > "${TEST_DIR}/output"
assert 'unattended setup activates swap' test -f "${TEST_DIR}/active"
assert 'size covers the shortfall plus the swap header' \
  test "$(stat -c %s "${SWAP_FILE}")" -eq $((1025 * 1024 * 1024))
maybe_add_swap <<< y > "${TEST_DIR}/output"
assert 'rerunning does not duplicate the swap entry' \
  test "$(grep -Fxc "${SWAP_FILE} none swap sw 0 0" "${TEST_DIR}/fstab")" -eq 1
rm -- "${TEST_DIR}/active" "${SWAP_FILE}" "${TEST_DIR}/fstab"

: > "${TEST_DIR}/fstab"
FAIL_SWAPON=1 maybe_add_swap <<< y > "${TEST_DIR}/output"
assert 'activation failure removes the unconfigured file' assert_no_swap
assert 'activation failure does not write fstab' test ! -s "${TEST_DIR}/fstab"

printf '%s none swap sw,noauto 0 0\n' "${SWAP_FILE}" > "${TEST_DIR}/fstab"
maybe_add_swap <<< y > "${TEST_DIR}/output"
assert 'noauto is reported' grep -q 'uses noauto' "${TEST_DIR}/output"
assert 'swap is rolled back when noauto prevents persistence' assert_no_swap
assert 'the existing noauto entry is unchanged' \
  test "$(cat "${TEST_DIR}/fstab")" = "${SWAP_FILE} none swap sw,noauto 0 0"

printf '%s none swap sw,pri=10 0 0\n' "${SWAP_FILE}" > "${TEST_DIR}/fstab"
maybe_add_swap <<< y > "${TEST_DIR}/output"
assert 'an existing auto-enabled entry allows activation' test -f "${TEST_DIR}/active"
assert 'the existing auto-enabled entry is reused' \
  test "$(cat "${TEST_DIR}/fstab")" = "${SWAP_FILE} none swap sw,pri=10 0 0"
rm -- "${TEST_DIR}/active" "${SWAP_FILE}"

rm -- "${TEST_DIR}/fstab"
mkdir -- "${TEST_DIR}/fstab"
maybe_add_swap <<< y > "${TEST_DIR}/output" 2>&1
assert 'persistence failure deactivates and removes swap' assert_no_swap
FAIL_SWAPOFF=1 maybe_add_swap <<< y > "${TEST_DIR}/output" 2>&1
assert 'an active file is preserved if swapoff fails' test -f "${SWAP_FILE}"
assert 'failed rollback is reported' grep -q 'is still active' "${TEST_DIR}/output"
printf 'Installer swap tests passed.\n'
