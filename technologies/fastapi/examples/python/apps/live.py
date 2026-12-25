"""A feed as server-sent events, a channel with WebSockets and an export line by line."""

import asyncio
from collections.abc import AsyncIterable, AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated

from fastapi import (
    Depends,
    FastAPI,
    Header,
    WebSocket,
    WebSocketDisconnect,
    WebSocketException,
    status,
)
from fastapi.sse import EventSourceResponse, ServerSentEvent
from pydantic import BaseModel, ValidationError

from lib.event_feed import Feed

ORIGINS = {"https://app.example.com"}


class Message(BaseModel):
    text: str


class LiveFeed:
    """A feed that wakes up its readers. Each reader has only a position, no queue."""

    def __init__(self) -> None:
        self.feed = Feed[Message](size=100)
        self._changed = asyncio.Condition()
        self.readers = 0

    async def publish(self, message: Message) -> int:
        async with self._changed:
            self._changed.notify_all()
            return self.feed.publish(message)

    async def read(self, seen: int) -> AsyncIterator[ServerSentEvent]:
        self.readers += 1
        try:
            while True:
                async with self._changed:
                    await self._changed.wait_for(lambda: self.feed.newest != seen)
                    events = self.feed.after(seen)
                if events is None:  # the client must load the current state itself
                    seen = self.feed.newest
                    # Browsers ignore an event without data.
                    yield ServerSentEvent(event="reload", id=str(seen), data={})
                    continue
                for seen, message in events:
                    yield ServerSentEvent(id=str(seen), data=message)
        finally:
            self.readers -= 1


class Channel:
    """Sends each message to all members. A member that is too slow is thrown out."""

    def __init__(self, limit: int) -> None:
        self._limit = limit
        self._members: set[asyncio.Queue[str]] = set()

    @asynccontextmanager
    async def member(self) -> AsyncIterator[asyncio.Queue[str]]:
        queue: asyncio.Queue[str] = asyncio.Queue(self._limit)
        self._members.add(queue)
        try:
            yield queue
        finally:
            self._members.discard(queue)

    def send(self, text: str) -> None:
        """Never waits. One slow member must not stop the others."""
        for queue in list(self._members):
            try:
                queue.put_nowait(text)
            except asyncio.QueueFull:
                self._members.discard(queue)
                queue.shutdown(immediate=True)

    @property
    def size(self) -> int:
        return len(self._members)


type FeedDep = Annotated[LiveFeed, Depends(LiveFeed, scope="lifespan")]


async def open_channel() -> Channel:
    return Channel(limit=100)


type ChannelDep = Annotated[Channel, Depends(open_channel, scope="lifespan")]

app = FastAPI()


@app.post("/messages")
async def write(message: Message, live: FeedDep) -> int:
    return await live.publish(message)


@app.get("/messages", response_class=EventSourceResponse)
async def follow(
    live: FeedDep, last_event_id: Annotated[int | None, Header()] = None
) -> AsyncIterable[ServerSentEvent]:
    seen = live.feed.newest if last_event_id is None else last_event_id
    async for event in live.read(seen):
        yield event


@app.get("/export")
async def export() -> AsyncIterable[Message]:
    """JSON Lines: `yield` with a type and no `response_class`."""
    for number in range(3):
        yield Message(text=f"line {number}")


async def allowed_origin(origin: Annotated[str | None, Header()] = None) -> None:
    """Browsers always send `Origin`. CORS does not protect WebSockets."""
    if origin not in ORIGINS:
        raise WebSocketException(status.WS_1008_POLICY_VIOLATION, "Wrong origin")


@app.websocket("/channel", dependencies=[Depends(allowed_origin)])
async def talk(websocket: WebSocket, channel: ChannelDep) -> None:
    await websocket.accept()

    async def receive() -> None:
        async for text in websocket.iter_text():
            try:
                channel.send(Message.model_validate_json(text).text)
            except ValidationError:
                await websocket.close(status.WS_1007_INVALID_FRAME_PAYLOAD_DATA, "Not a message")
                return

    async with channel.member() as queue:
        receiver = asyncio.create_task(receive())
        receiver.add_done_callback(lambda _: queue.shutdown(immediate=True))
        try:
            while True:
                await websocket.send_text(await queue.get())
        except asyncio.QueueShutDown:
            if not receiver.done():
                await websocket.close(status.WS_1013_TRY_AGAIN_LATER, "Too slow")
        except WebSocketDisconnect:
            pass
        finally:
            receiver.cancel()
