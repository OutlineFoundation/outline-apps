# capacitor-plugin-management-http

A small Capacitor plugin that performs HTTPS requests to an Outline server's
**self-signed management API**, trusting the connection only when the server's
leaf certificate matches a pinned SHA-256 fingerprint.

## Why this exists

The Outline management API is served over HTTPS with a **self-signed
certificate** (the `certSha256` in the management config, e.g.
`{"apiUrl":"https://<host>:<port>/<secret>","certSha256":"..."}`). Two browser
constraints make it impossible to call that API from the WebView directly:

- A browser will not trust a self-signed certificate.
- A cross-origin `fetch` to the server would be blocked by CORS.

So the request must be made from **native code**. This plugin does exactly that
on iOS and Android, pinning the certificate the same way the desktop Outline
Manager (and a native mobile manager) already do. It is the one native piece a
cross-platform Capacitor manager needs; the rest of the manager can be shared
web UI.

## API

```ts
import {ManagementHttp} from 'capacitor-plugin-management-http';

const res = await ManagementHttp.request({
  method: 'GET',
  url: 'https://<host>:<port>/<secret>/access-keys',
  certSha256: '<fingerprint from the management config>',
  // headers?: Record<string, string>
  // body?: string  // JSON string for POST/PUT
});
// res.status: number, res.body: string
```

- A **pin mismatch or transport error rejects** the promise.
- A **non-2xx HTTP status resolves** (it is not an error), so callers can read
  the server's error body.

## Trust model

Both platforms compute the **SHA-256 of the server's leaf certificate (DER
encoding)**, format it as uppercase hex, and compare it to the normalized
`certSha256` (`:` / spaces / case tolerated). The fingerprint is the only thing
trusted — no system trust store, no CA. Keep the management config in secure
storage (iOS Keychain / Android Keystore); it grants full control of the server.

## Status

Scaffolding only — not yet wired into an app target. The web implementation is a
stub that throws, because pinned requests are not possible in a browser; use the
in-memory demo/mock server for web.
