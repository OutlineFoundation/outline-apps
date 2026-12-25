// Copyright 2026 The Outline Authors
//
// Licensed under the Apache License, Version 2.0 (the "License");
// you may not use this file except in compliance with the License.
// You may obtain a copy of the License at
//
//     http://www.apache.org/licenses/LICENSE-2.0
//
// Unless required by applicable law or agreed to in writing, software
// distributed under the License is distributed on an "AS IS" BASIS,
// WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
// See the License for the specific language governing permissions and
// limitations under the License.

import Capacitor
import Foundation

/// Capacitor plugin that performs HTTPS requests to an Outline server's
/// self-signed management API, pinning the connection to the certificate
/// fingerprint from the management config.
///
/// The browser inside the WebView cannot trust a self-signed certificate (and a
/// cross-origin call would be blocked by CORS), so the management API must be
/// reached from native code. Each request runs on its own pinned `URLSession`,
/// mirroring the desktop Outline Manager's trust-on-first-use.
@objc(ManagementHttpPlugin)
public class ManagementHttpPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "ManagementHttpPlugin"
    public let jsName = "ManagementHttp"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    @objc public func request(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString) else {
            call.reject("A valid 'url' is required.")
            return
        }
        // Plain HTTP has no certificate to pin.
        guard url.scheme?.lowercased() == "https" else {
            call.reject("The 'url' must use HTTPS.")
            return
        }
        guard let certSha256 = call.getString("certSha256"), !certSha256.isEmpty else {
            call.reject("'certSha256' is required to pin the server certificate.")
            return
        }
        let method = call.getString("method") ?? "GET"

        var request = URLRequest(url: url)
        request.httpMethod = method
        if let headers = call.getObject("headers") {
            for (key, value) in headers {
                if let stringValue = value as? String {
                    request.setValue(stringValue, forHTTPHeaderField: key)
                }
            }
        }
        if let body = call.getString("body") {
            request.httpBody = body.data(using: .utf8)
            if request.value(forHTTPHeaderField: "Content-Type") == nil {
                request.setValue("application/json", forHTTPHeaderField: "Content-Type")
            }
        }

        // A fresh pinned session per call keeps the delegate's expected
        // fingerprint scoped to this one server.
        let session = URLSession(
            configuration: .ephemeral,
            delegate: CertPinningDelegate(certSha256: certSha256),
            delegateQueue: nil
        )
        let task = session.dataTask(with: request) { data, response, error in
            session.finishTasksAndInvalidate()
            if let error = error {
                call.reject(error.localizedDescription, nil, error)
                return
            }
            guard let http = response as? HTTPURLResponse else {
                call.reject("Unexpected response from the management API.")
                return
            }
            let text = String(data: data ?? Data(), encoding: .utf8) ?? ""
            call.resolve([
                "status": http.statusCode,
                "body": text,
            ])
        }
        task.resume()
    }
}
