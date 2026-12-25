"""The systems of the demo: three shop servers and a client behind a load balancer."""

import json
import random
import threading
import time
from collections import Counter
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.error import URLError
from urllib.request import urlopen

BROKEN = "3.0"


class Shop:
    """A server that reads its configuration only at a restart. The version 3.0 does not work."""

    def __init__(self, folder: Path) -> None:
        self.folder = folder
        self.active = 0
        self.lock = threading.Lock()
        self.restart()
        shop = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                if self.path == "/active":
                    return self.answer(200, {"requests": shop.active})
                with shop.lock:
                    shop.active += 1
                try:
                    if self.path == "/buy":
                        time.sleep(0.02)
                    self.answer(500 if shop.version == BROKEN else 200, {"version": shop.version})
                finally:
                    with shop.lock:
                        shop.active -= 1

            def do_POST(self) -> None:
                shop.restart()
                self.answer(200, {})

            def answer(self, status: int, body: dict[str, object]) -> None:
                content = json.dumps(body).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(content)))
                self.end_headers()
                self.wfile.write(content)

            def log_message(self, format: str, *args: object) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.port = self.server.server_port
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def restart(self) -> None:
        self.version = json.loads((self.folder / "app.json").read_text())["version"]


class Client:
    """Buys all the time, each time from a host that the load balancer lists."""

    def __init__(self, balancer: Path) -> None:
        self.balancer = balancer
        self.answers: Counter[str] = Counter()
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self.run)

    def run(self) -> None:
        while not self.stop.is_set():
            try:
                port = random.choice(list(self.balancer.iterdir())).read_text().strip()
                with urlopen(f"http://127.0.0.1:{port}/buy", timeout=5) as answer:
                    self.answers[json.load(answer)["version"]] += 1
            except FileNotFoundError:
                continue  # The host left the load balancer after it was listed.
            except URLError:
                self.answers["failed"] += 1

    def __enter__(self) -> Client:
        self.thread.start()
        return self

    def __exit__(self, *_: object) -> None:
        self.stop.set()
        self.thread.join()
