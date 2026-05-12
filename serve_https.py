#!/usr/bin/env python3
"""Tiny HTTPS static file server for local development."""
import http.server
import ssl
import sys
from pathlib import Path

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8443
HERE = Path(__file__).resolve().parent

handler = http.server.SimpleHTTPRequestHandler
httpd = http.server.HTTPServer(("0.0.0.0", PORT), handler)

ctx = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
ctx.load_cert_chain(certfile=HERE / "cert.pem", keyfile=HERE / "key.pem")
httpd.socket = ctx.wrap_socket(httpd.socket, server_side=True)

print(f"Serving HTTPS on https://0.0.0.0:{PORT} (Ctrl-C to stop)")
httpd.serve_forever()
