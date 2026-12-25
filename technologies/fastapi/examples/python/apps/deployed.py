"""A service that stops without cutting its streams.

python -m apps.deployed --port 8000
"""

import argparse
import asyncio
import logging
import random
from collections.abc import AsyncIterable
from types import FrameType

import uvicorn
from fastapi import Depends, FastAPI, HTTPException, Request
from fastapi.sse import EventSourceResponse, ServerSentEvent

from lib.drain_gate import Gate, enter, leave, stop

log = logging.getLogger("uvicorn.error")

LAME_DUCK = 1  # seconds in which the process still answers after the stop signal


def come_back(lame_duck: int) -> int:
    """Milliseconds until a browser may connect again.

    Before the end of the lame duck time, it could reach this process and get a 503. After such
    an answer, `EventSource` does not try again.
    """
    return 1000 * (lame_duck + 1) + random.randint(0, 3000)


class Streams:
    """Knows all open streams and tells them when the process has to stop."""

    def __init__(self) -> None:
        self.gate = Gate()
        self.stopping = asyncio.Event()

    def stop(self) -> None:
        self.gate = stop(self.gate)
        self.stopping.set()

    async def place(self) -> AsyncIterable[None]:
        """A dependency with `yield` for each path that sends a stream."""
        gate = enter(self.gate)
        if gate is None:
            raise HTTPException(503, "Stopping", {"retry-after": "1"})
        self.gate = gate
        try:
            yield
        finally:
            self.gate = leave(self.gate)
            if self.gate.state == "closed":
                log.info("The last stream has ended")


def create_app(streams: Streams) -> FastAPI:
    app = FastAPI()

    @app.get("/health/ready")
    async def ready() -> str:
        if streams.stopping.is_set():
            raise HTTPException(503, "Stopping")
        return "ok"

    @app.get("/whoami")
    async def whoami(request: Request) -> dict[str, str]:
        host = request.client.host if request.client else "unknown"
        return {"host": host, "link": str(request.url_for("whoami"))}

    @app.get(
        "/events",
        response_class=EventSourceResponse,
        dependencies=[Depends(streams.place, scope="request")],
    )
    async def events() -> AsyncIterable[ServerSentEvent]:
        yield ServerSentEvent(event="hello", data={})
        await streams.stopping.wait()  # a real stream also waits for new events here
        yield ServerSentEvent(event="bye", data={}, retry=come_back(LAME_DUCK))

    return app


class Server(uvicorn.Server):
    """The lifespan ends only after the last connection. That is too late for streams."""

    def __init__(self, config: uvicorn.Config, streams: Streams) -> None:
        super().__init__(config)
        self.streams = streams

    def handle_exit(self, sig: int, frame: FrameType | None) -> None:
        asyncio.get_running_loop().call_soon_threadsafe(self.streams.stop)
        super().handle_exit(sig, frame)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    arguments = parser.parse_args()
    streams = Streams()
    config = uvicorn.Config(
        create_app(streams),
        host=arguments.host,
        port=arguments.port,
        timeout_lame_duck=LAME_DUCK,
        timeout_graceful_shutdown=20,
    )
    Server(config, streams).run()
