"""
Kinnest local development server.

Serves the project folder with caching disabled, so the browser always
loads your latest changes. ES modules require http:// (not file://).

    python tools/serve.py            # http://localhost:5173
    python tools/serve.py 8080       # custom port
"""

import http.server
import os
import socketserver
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 5173


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript",
        ".mjs": "text/javascript",
        ".svg": "image/svg+xml",
        ".webmanifest": "application/manifest+json",
    }

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

    def log_message(self, fmt, *args):  # quieter console
        if not self.path.startswith("/assets/"):
            super().log_message(fmt, *args)


class Server(socketserver.ThreadingTCPServer):
    # Python's default queue of 5 pending connections is too small: a browser
    # opens more than that at once while loading the page's CSS, scripts and
    # icons, and on Windows the extra ones are refused, which leaves the app
    # stuck on its loading screen or unable to open a page.
    request_queue_size = 128
    allow_reuse_address = True
    daemon_threads = True


if __name__ == "__main__":
    os.chdir(ROOT)
    with Server(("127.0.0.1", PORT), NoCacheHandler) as httpd:
        print(f"Kinnest is running at http://localhost:{PORT}  (Ctrl+C to stop)")
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            print("\nStopped.")
