/**
 * Copyright 2026 The Outline Authors
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

export type ManagementHttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE';

export interface ManagementRequest {
  /** HTTP method. */
  method: ManagementHttpMethod;
  /**
   * Full URL of a management API endpoint, e.g.
   * `https://<host>:<port>/<secret>/access-keys`. The host is typically a bare
   * IP serving a self-signed certificate, so this never resolves through the
   * system trust store — see `certSha256`.
   */
  url: string;
  /**
   * The expected SHA-256 of the server's leaf certificate (DER encoding), as it
   * appears in the Outline management config. The connection is trusted only if
   * the server presents a certificate with this fingerprint. Hex, with ':' or
   * spaces and either case tolerated.
   */
  certSha256: string;
  /** Optional request headers. `Content-Type: application/json` is assumed when a body is sent and no Content-Type is given. */
  headers?: Record<string, string>;
  /** Optional request body, already serialized (typically a JSON string). */
  body?: string;
}

export interface ManagementResponse {
  /** HTTP status code returned by the server. */
  status: number;
  /** Raw response body as text. */
  body: string;
}

export interface ManagementHttpPlugin {
  /**
   * Perform one HTTPS request to a server's self-signed management API,
   * trusting the TLS connection only when the server's leaf certificate matches
   * `certSha256`. Rejects on a pin mismatch or any transport error; a non-2xx
   * HTTP status is returned (resolved), not rejected, so callers can read the
   * server's error body.
   */
  request(options: ManagementRequest): Promise<ManagementResponse>;
}
