// Copyright 2026 The Outline Authors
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

// This loopback peer is built for the installer test artifact. It decrypts and
// echoes application traffic locally and answers the client's HTTP health check.
package main

import (
	"bufio"
	"fmt"
	"io"
	"log"
	"net"
	"net/http"
	"strings"
	"sync/atomic"

	"github.com/shadowsocks/go-shadowsocks2/socks"
	"golang.getoutline.org/sdk/transport/shadowsocks"
)

func main() {
	key, err := shadowsocks.NewEncryptionKey("chacha20-ietf-poly1305", "test")
	if err != nil {
		log.Fatal(err)
	}
	streams, err := net.Listen("tcp4", "127.0.0.1:0")
	if err != nil {
		log.Fatal(err)
	}
	packets, err := net.ListenPacket("udp4", streams.Addr().String())
	if err != nil {
		log.Fatal(err)
	}
	fmt.Println(streams.Addr().(*net.TCPAddr).Port)
	go echoPackets(packets, key)
	var reports atomic.Int32
	for {
		conn, err := streams.Accept()
		if err != nil {
			log.Fatal(err)
		}
		go echoStream(conn, key, &reports)
	}
}

func echoPackets(conn net.PacketConn, key *shadowsocks.EncryptionKey) {
	input, output := make([]byte, 65535), make([]byte, 65535)
	for {
		n, source, err := conn.ReadFrom(input)
		if err != nil {
			log.Fatal(err)
		}
		plain, err := shadowsocks.Unpack(nil, input[:n], key)
		if err != nil {
			log.Fatal(err)
		}
		data, err := shadowsocks.Pack(output, plain, key)
		if err != nil {
			log.Fatal(err)
		}
		if _, err := conn.WriteTo(data, source); err != nil {
			log.Fatal(err)
		}
	}
}

func echoStream(conn net.Conn, key *shadowsocks.EncryptionKey, reports *atomic.Int32) {
	defer conn.Close()
	reader, writer := shadowsocks.NewReader(conn, key), shadowsocks.NewWriter(conn, key)
	dest, err := socks.ReadAddr(reader)
	if err != nil {
		return
	}
	if dest.String() == "192.0.2.75:17778" {
		var query [1]byte
		if _, err := io.ReadFull(reader, query[:]); err == nil {
			fmt.Fprintln(writer, reports.Load())
		}
		return
	}
	if strings.HasSuffix(dest.String(), ":80") {
		if req, err := http.ReadRequest(bufio.NewReader(reader)); err == nil {
			if req.URL.Path == "/session-report" {
				reports.Add(1)
			}
			io.WriteString(writer, "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n\r\n")
		}
		return
	}
	io.Copy(writer, reader)
}
