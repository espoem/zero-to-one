"""Proofs for Module 13: proxies, processes and the stop."""

import asyncio
import signal
import socket
import subprocess
import sys
import time
from collections.abc import AsyncIterable, Iterator
from contextlib import contextmanager
from pathlib import Path

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.sse import EventSourceResponse

from apps.deployed import Streams, create_app
from support import running

FORGED = {"x-forwarded-for": "6.6.6.6, 203.0.113.7", "x-forwarded-proto": "https"}


def test_only_a_trusted_neighbour_may_tell_the_address_of_the_client() -> None:
    def host(trusted: str) -> str:
        with running(create_app(Streams()), forwarded_allow_ips=trusted) as url:
            return str(httpx2.get(f"{url}/whoami", headers=FORGED).json()["host"])

    assert host("10.0.0.1") == "127.0.0.1"  # we are not the proxy, so the headers are ignored
    assert host("127.0.0.1") == "203.0.113.7"  # the last address, which the proxy has added
    assert host("*") == "6.6.6.6"  # the first address, which the client has invented


def test_links_are_right_behind_a_proxy_that_removes_a_prefix() -> None:
    with running(create_app(Streams()), root_path="/shelf") as url:
        headers = {"x-forwarded-proto": "https", "host": "api.example.com"}
        answer = httpx2.get(f"{url}/whoami", headers=headers).json()
        assert answer["link"] == "https://api.example.com/shelf/whoami"
        assert httpx2.get(f"{url}/openapi.json").json()["servers"] == [{"url": "/shelf"}]


@contextmanager
def process(*command: str, port: int) -> Iterator[subprocess.Popen[bytes]]:
    """A real process, because signals reach only the main thread."""
    child = subprocess.Popen(
        [sys.executable, "-m", *command, "--port", str(port)],
        cwd=Path(__file__).parent,
        stderr=subprocess.PIPE,
    )
    try:
        deadline = time.monotonic() + 20
        while True:
            try:
                httpx2.get(f"http://127.0.0.1:{port}/health/ready")
                break
            except httpx2.TransportError:
                assert child.poll() is None, child.stderr and child.stderr.read()
                assert time.monotonic() < deadline
                time.sleep(0.02)
        yield child
    finally:
        child.kill()
        child.communicate(timeout=10)


def free_port() -> int:
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 0))
        return int(probe.getsockname()[1])


def test_a_stop_ends_the_streams_politely_and_refuses_new_ones() -> None:
    port = free_port()
    with (
        process("apps.deployed", port=port) as child,
        httpx2.Client(base_url=f"http://127.0.0.1:{port}") as client,
        client.stream("GET", "/events") as stream,
    ):
        lines = stream.iter_lines()
        assert next(lines) == "event: hello"
        start = time.monotonic()
        child.send_signal(signal.SIGTERM)
        rest = [line for line in lines if line]
        assert "event: bye" in rest
        # Later than the end of the lame duck time: a 503 would stop the `EventSource` for good.
        assert rest[-1].startswith("retry: ")
        assert 2000 <= int(rest[-1].removeprefix("retry: ")) <= 5000
        # The server still answers for one second, so that the balancer can see the change.
        assert client.get("/health/ready").status_code == 503
        assert client.get("/events").status_code == 503
        child.wait(10)
        assert time.monotonic() - start < 5
        assert child.returncode == -signal.SIGTERM


def test_a_stream_that_does_not_listen_is_cut_at_the_time_limit() -> None:
    example = FastAPI()

    @example.get("/", response_class=EventSourceResponse)
    async def forever() -> AsyncIterable[int]:
        yield 1
        await asyncio.Event().wait()

    start = time.monotonic()
    with httpx2.Client() as client:
        with running(example, timeout_graceful_shutdown=1) as url:
            answer = client.send(client.build_request("GET", url), stream=True)
            lines = answer.iter_lines()
            assert next(lines) == "data: 1"
        assert time.monotonic() - start >= 1
        with pytest.raises(httpx2.RemoteProtocolError):
            list(lines)


def test_a_failed_start_ends_the_process_with_an_error() -> None:
    code = (
        "import uvicorn; from fastapi import Depends, FastAPI\n"
        "def broken(): raise ConnectionError('no database')\n"
        "async def read(_=Depends(broken, scope='lifespan')): ...\n"
        "app = FastAPI(); app.get('/')(read); uvicorn.run(app, port=0)"
    )
    done = subprocess.run([sys.executable, "-c", code], capture_output=True, timeout=20)
    assert done.returncode == 3
    assert b"no database" in done.stderr
