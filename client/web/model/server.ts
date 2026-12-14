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

// TODO: add guidelines for this file

// TODO(daniellacosse): determine what properties should be controlled only by the Server implementation and make them readonly
// A summary of the transports a server config uses, for metrics. It holds no
// address, secret or other value from the config.
export interface TransportSummary {
  // The transport types in use, from a fixed list of names and joined by `+`.
  // For example "shadowsocks" or "shadowsocks+websocket".
  readonly kind: string;
  // Whether the config offered a transport this client does not support, so
  // that the client fell back to a later option.
  readonly fallback: boolean;
}

export interface Server {
  // A unique id that identifies this Server.
  readonly id: string;

  // The name of this server, as given by the user.
  name: string;

  // Whether the access key is dynamic: the session config is fetched from the
  // key provider on each connection, instead of being part of the key.
  readonly isDynamic: boolean;

  // The address of the service.
  address: string;

  // A summary of the transports in use, for metrics. Known for static keys;
  // for dynamic keys only once connected.
  readonly transport: TransportSummary;

  // The message identifier corresponding to the server error state. This identifier
  // must match one of the localized app message.
  errorMessageId?: string;

  // Connects to the server, redirecting the device's traffic.
  connect(): Promise<void>;

  // Disconnects from the server and stops any traffic redirection.
  disconnect(): Promise<void>;

  // Checks whether the server is already active and in use.
  checkRunning(): Promise<boolean>;
}

export interface ServerRepository {
  add(accessKey: string): Promise<void>;
  rename(serverId: string, name: string): void;
  forget(serverId: string): Promise<void>;
  undoForget(serverId: string): void;
  getAll(): Server[];
  getById(serverId: string): Server | undefined;
}
