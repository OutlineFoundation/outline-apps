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

package org.outline

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.BufferedReader
import java.net.URL
import java.security.MessageDigest
import java.security.cert.CertificateException
import java.security.cert.X509Certificate
import java.util.concurrent.Executors
import javax.net.ssl.HostnameVerifier
import javax.net.ssl.HttpsURLConnection
import javax.net.ssl.SSLContext
import javax.net.ssl.SSLSocketFactory
import javax.net.ssl.TrustManager
import javax.net.ssl.X509TrustManager

/**
 * Capacitor plugin that performs HTTPS requests to an Outline server's
 * self-signed management API, pinning the connection to the certificate
 * fingerprint from the management config.
 *
 * The WebView's browser cannot trust a self-signed certificate (and a
 * cross-origin call would be blocked by CORS), so the management API is reached
 * from native code here. The server is trusted only when its leaf certificate's
 * SHA-256 (DER) matches the expected fingerprint — the same check the iOS
 * `CertPinningDelegate` and the desktop Outline Manager perform.
 */
@CapacitorPlugin(name = "ManagementHttp")
class ManagementHttpPlugin : Plugin() {
    private val executor = Executors.newCachedThreadPool()

    @PluginMethod
    fun request(call: PluginCall) {
        val urlString = call.getString("url")
            ?: return call.reject("A valid 'url' is required.")
        val expectedHex = call.getString("certSha256")
            ?.replace(":", "")?.replace(" ", "")?.uppercase()
            ?: return call.reject("'certSha256' is required to pin the server certificate.")
        val method = call.getString("method") ?: "GET"

        executor.execute {
            var connection: HttpsURLConnection? = null
            try {
                connection = (URL(urlString).openConnection() as HttpsURLConnection).apply {
                    sslSocketFactory = pinnedSocketFactory(expectedHex)
                    // Self-signed certificate on a bare IP: the hostname is not
                    // meaningful, trust is established by the pinned fingerprint.
                    hostnameVerifier = HostnameVerifier { _, _ -> true }
                    requestMethod = method
                    connectTimeout = 15_000
                    readTimeout = 30_000
                }

                call.getObject("headers")?.let { headers ->
                    headers.keys().forEach { key ->
                        connection.setRequestProperty(key, headers.getString(key))
                    }
                }

                call.getString("body")?.let { body ->
                    if (connection.getRequestProperty("Content-Type") == null) {
                        connection.setRequestProperty("Content-Type", "application/json")
                    }
                    connection.doOutput = true
                    connection.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                }

                val status = connection.responseCode
                val stream =
                    if (status in 200..299) connection.inputStream else connection.errorStream
                val text = stream?.bufferedReader()?.use(BufferedReader::readText) ?: ""

                call.resolve(
                    JSObject().apply {
                        put("status", status)
                        put("body", text)
                    }
                )
            } catch (e: Exception) {
                call.reject(e.message ?: "Management request failed.", e)
            } finally {
                connection?.disconnect()
            }
        }
    }

    /** SSLSocketFactory that trusts only a leaf cert whose DER SHA-256 == expectedHex. */
    private fun pinnedSocketFactory(expectedHex: String): SSLSocketFactory {
        val trustManager = object : X509TrustManager {
            override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) {
                val digest = MessageDigest.getInstance("SHA-256").digest(chain[0].encoded)
                val hex = digest.joinToString("") { "%02X".format(it) }
                if (hex != expectedHex) {
                    throw CertificateException("Certificate pin mismatch for the management API.")
                }
            }

            override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) {}

            override fun getAcceptedIssuers(): Array<X509Certificate> = arrayOf()
        }
        return SSLContext.getInstance("TLS").apply {
            init(null, arrayOf<TrustManager>(trustManager), null)
        }.socketFactory
    }
}
