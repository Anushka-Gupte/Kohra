"""Zero-Docker local HTTP dev server running the exact AWS Lambda handlers on port 3000."""

from __future__ import annotations

import os
import sys
import urllib.parse
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
from typing import Any

SRC_DIR = str(Path(__file__).resolve().parent / "src")
if SRC_DIR not in sys.path:
    sys.path.insert(0, SRC_DIR)

# Load root .env if present (without overriding explicit shell env vars)
_dotenv = Path(__file__).resolve().parents[1] / ".env"
if _dotenv.exists():
    for _line in _dotenv.read_text(encoding="utf-8").splitlines():
        _s = _line.strip()
        if "=" in _s and not _s.startswith("#"):
            _k, _v = _s.split("=", 1)
            os.environ.setdefault(_k.strip(), _v.strip().strip('"').strip("'"))

# Default to in-memory local cache with REAL live Open-Meteo + RailRadar data
os.environ.setdefault("KOHRA_LOCAL_MEMORY", "true")
os.environ.setdefault("DATA_MODE", "LIVE")

from handlers.api_handlers import (  # noqa: E402
    advise_handler,
    analyze_handler,
    catalog_handler,
    corridors_status_handler,
    health_handler,
    train_lookup_handler,
    watchlist_handler,
)
from handlers.http_utils import CORS_HEADERS, build_runtime, error_response  # noqa: E402
from handlers.watcher_handler import lambda_handler as watcher_handler  # noqa: E402
from handlers.weather_ingestor_handler import lambda_handler as weather_handler  # noqa: E402

RUNTIME = build_runtime(use_memory=True, dry_run_alerts=True, force_new=True)


class KohraLocalHandler(BaseHTTPRequestHandler):
    def _send_lambda_response(self, resp: dict[str, Any]) -> None:
        status = int(resp.get("statusCode", 200))
        headers = resp.get("headers") or CORS_HEADERS
        body = str(resp.get("body", "")).encode("utf-8")
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        for k, v in CORS_HEADERS.items():
            self.send_header(k, v)
        self.end_headers()

    def _dispatch(self, method: str) -> None:
        parsed = urllib.parse.urlparse(self.path)
        path = parsed.path.rstrip("/")
        query = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
        content_len = int(self.headers.get("Content-Length", "0"))
        raw_body = self.rfile.read(content_len).decode("utf-8") if content_len > 0 else ""

        event: dict[str, Any] = {
            "requestContext": {"http": {"method": method, "path": path}},
            "headers": {k: v for k, v in self.headers.items()},
            "queryStringParameters": query,
            "pathParameters": {},
            "body": raw_body,
        }

        if method == "GET" and path == "/api/health":
            resp = health_handler(event, None, runtime=RUNTIME)
        elif method == "GET" and path == "/api/catalog":
            resp = catalog_handler(event, None, runtime=RUNTIME)
        elif method == "GET" and path.startswith("/api/train/"):
            event["pathParameters"] = {"train_number": path.split("/api/train/", 1)[1]}
            resp = train_lookup_handler(event, None, runtime=RUNTIME)
        elif method == "GET" and path == "/api/corridors/status":
            resp = corridors_status_handler(event, None, runtime=RUNTIME)
        elif method == "POST" and path == "/api/analyze":
            resp = analyze_handler(event, None, runtime=RUNTIME)
        elif method == "POST" and path == "/api/advise":
            resp = advise_handler(event, None, runtime=RUNTIME)
        elif method in {"GET", "POST"} and path == "/api/watch":
            resp = watchlist_handler(event, None, runtime=RUNTIME)
        elif method == "DELETE" and path.startswith("/api/watch/"):
            event["pathParameters"] = {"journey_id": path.split("/api/watch/", 1)[1]}
            resp = watchlist_handler(event, None, runtime=RUNTIME)
        elif method == "POST" and path == "/api/demo/trigger-check":
            resp = watcher_handler(event, None, runtime=RUNTIME)
        elif method == "POST" and path == "/api/admin/refresh-weather":
            resp = weather_handler(event, None, runtime=RUNTIME)
        else:
            resp = error_response(404, f"Route {method} {path} not found.")

        self._send_lambda_response(resp)

    def do_GET(self) -> None:  # noqa: N802
        self._dispatch("GET")

    def do_POST(self) -> None:  # noqa: N802
        self._dispatch("POST")

    def do_DELETE(self) -> None:  # noqa: N802
        self._dispatch("DELETE")


def main() -> None:
    port = int(os.getenv("PORT", "3000"))
    server = HTTPServer(("127.0.0.1", port), KohraLocalHandler)
    print(
        f"Kohra local API running on http://127.0.0.1:{port} "
        f"(DATA_MODE={os.getenv('DATA_MODE', 'LIVE')}, real Open-Meteo + RailRadar)"
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
