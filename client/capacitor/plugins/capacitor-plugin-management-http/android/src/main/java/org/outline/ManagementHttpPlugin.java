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

package org.outline;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.BufferedReader;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSocketFactory;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

/**
 * Capacitor plugin that performs HTTPS requests to an Outline server's
 * self-signed management API, pinning the connection to the certificate
 * fingerprint from the management config.
 *
 * <p>The WebView's browser cannot trust a self-signed certificate (and a
 * cross-origin call would be blocked by CORS), so the management API is reached
 * from native code here. The server is trusted only when its leaf certificate's
 * SHA-256 (DER) matches the expected fingerprint — the same check the iOS
 * {@code CertPinningDelegate} and the desktop Outline Manager perform.
 */
@CapacitorPlugin(name = "ManagementHttp")
public class ManagementHttpPlugin extends Plugin {
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @PluginMethod
    public void request(PluginCall call) {
        final String urlString = call.getString("url");
        if (urlString == null) {
            call.reject("A valid 'url' is required.");
            return;
        }
        final String certSha256 = call.getString("certSha256");
        if (certSha256 == null) {
            call.reject("'certSha256' is required to pin the server certificate.");
            return;
        }
        final String expectedHex =
            certSha256.replace(":", "").replace(" ", "").toUpperCase();
        final String method = call.getString("method", "GET");

        executor.execute(() -> {
            HttpsURLConnection connection = null;
            try {
                connection = (HttpsURLConnection) new URL(urlString).openConnection();
                connection.setSSLSocketFactory(pinnedSocketFactory(expectedHex));
                // Self-signed certificate on a bare IP: the hostname is not
                // meaningful, trust is established by the pinned fingerprint.
                connection.setHostnameVerifier((hostname, session) -> true);
                connection.setRequestMethod(method);
                connection.setConnectTimeout(15_000);
                connection.setReadTimeout(30_000);

                final JSObject headers = call.getObject("headers");
                if (headers != null) {
                    final Iterator<String> keys = headers.keys();
                    while (keys.hasNext()) {
                        final String key = keys.next();
                        connection.setRequestProperty(key, headers.getString(key));
                    }
                }

                final String body = call.getString("body");
                if (body != null) {
                    if (connection.getRequestProperty("Content-Type") == null) {
                        connection.setRequestProperty("Content-Type", "application/json");
                    }
                    connection.setDoOutput(true);
                    try (OutputStream out = connection.getOutputStream()) {
                        out.write(body.getBytes(StandardCharsets.UTF_8));
                    }
                }

                final int status = connection.getResponseCode();
                final InputStream stream =
                    (status >= 200 && status <= 299)
                        ? connection.getInputStream()
                        : connection.getErrorStream();
                final String text = readAll(stream);

                final JSObject result = new JSObject();
                result.put("status", status);
                result.put("body", text);
                call.resolve(result);
            } catch (Exception e) {
                call.reject(e.getMessage() != null ? e.getMessage() : "Management request failed.", e);
            } finally {
                if (connection != null) {
                    connection.disconnect();
                }
            }
        });
    }

    /** Reads an entire stream as UTF-8 text, preserving its exact contents. */
    private static String readAll(InputStream stream) throws java.io.IOException {
        if (stream == null) {
            return "";
        }
        final StringBuilder builder = new StringBuilder();
        try (BufferedReader reader =
                new BufferedReader(new InputStreamReader(stream, StandardCharsets.UTF_8))) {
            final char[] buffer = new char[4096];
            int read;
            while ((read = reader.read(buffer)) != -1) {
                builder.append(buffer, 0, read);
            }
        }
        return builder.toString();
    }

    /** SSLSocketFactory that trusts only a leaf cert whose DER SHA-256 == expectedHex. */
    private static SSLSocketFactory pinnedSocketFactory(final String expectedHex) throws Exception {
        final X509TrustManager trustManager = new X509TrustManager() {
            @Override
            public void checkServerTrusted(X509Certificate[] chain, String authType)
                    throws CertificateException {
                final MessageDigest sha256;
                try {
                    sha256 = MessageDigest.getInstance("SHA-256");
                } catch (NoSuchAlgorithmException e) {
                    throw new CertificateException("SHA-256 is unavailable.", e);
                }
                final byte[] digest = sha256.digest(chain[0].getEncoded());
                final StringBuilder hex = new StringBuilder(digest.length * 2);
                for (final byte b : digest) {
                    hex.append(String.format("%02X", b));
                }
                if (!hex.toString().equals(expectedHex)) {
                    throw new CertificateException("Certificate pin mismatch for the management API.");
                }
            }

            @Override
            public void checkClientTrusted(X509Certificate[] chain, String authType) {}

            @Override
            public X509Certificate[] getAcceptedIssuers() {
                return new X509Certificate[0];
            }
        };
        final SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, new TrustManager[] {trustManager}, null);
        return context.getSocketFactory();
    }
}
