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

import CryptoKit
import Foundation

/// A `URLSessionDelegate` that pins the server's self-signed TLS certificate by
/// its SHA-256 fingerprint.
///
/// Outline's management API is served over HTTPS with a self-signed certificate
/// that is **not** in any system trust store. The connection is trusted by
/// comparing the SHA-256 of the server's leaf certificate (DER encoding) against
/// the `certSha256` from the management config. This is the same
/// trust-on-first-use pinning the desktop Outline Manager performs; without it
/// the TLS handshake would fail against the system trust evaluation.
final class CertPinningDelegate: NSObject, URLSessionDelegate {
    /// Expected fingerprint, normalized to uppercase hex with no separators.
    private let expectedHex: String

    init(certSha256: String) {
        self.expectedHex =
            certSha256
            .replacingOccurrences(of: ":", with: "")
            .replacingOccurrences(of: " ", with: "")
            .uppercased()
    }

    func urlSession(
        _ session: URLSession,
        didReceive challenge: URLAuthenticationChallenge,
        completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void
    ) {
        guard
            challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
            let trust = challenge.protectionSpace.serverTrust,
            let leaf = Self.leafCertificate(from: trust)
        else {
            completionHandler(.cancelAuthenticationChallenge, nil)
            return
        }

        let der = SecCertificateCopyData(leaf) as Data
        let hex = Self.sha256Hex(ofDER: der)

        if hex == expectedHex {
            completionHandler(.useCredential, URLCredential(trust: trust))
        } else {
            completionHandler(.cancelAuthenticationChallenge, nil)
        }
    }

    /// The leaf (server) certificate of a trust object.
    static func leafCertificate(from trust: SecTrust) -> SecCertificate? {
        if #available(iOS 15.0, macOS 12.0, *) {
            let chain = SecTrustCopyCertificateChain(trust) as? [SecCertificate]
            return chain?.first
        } else {
            return SecTrustGetCertificateAtIndex(trust, 0)
        }
    }

    /// Compute the uppercase-hex SHA-256 of a DER certificate.
    static func sha256Hex(ofDER der: Data) -> String {
        SHA256.hash(data: der).map { String(format: "%02X", $0) }.joined()
    }
}
