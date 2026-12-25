"""Proofs for Module 09: streams, server-sent events and WebSockets."""

import asyncio
import gc
import threading
import time
from collections.abc import AsyncIterable, AsyncIterator, Callable, Iterator

import httpx2
import pytest
from fastapi import Depends, FastAPI, WebSocket, WebSocketException
from fastapi.sse import EventSourceResponse
from websockets.exceptions import ConnectionClosed, InvalidStatus
from websockets.sync.client import ClientConnection, connect
from websockets.typing import Origin

from apps.live import Channel, LiveFeed, app
from support import running

PAGE = Origin("https://app.example.com")


@pytest.fixture
def live() -> LiveFeed:
    return LiveFeed()


@pytest.fixture
def url(live: LiveFeed) -> Iterator[str]:
    app.dependency_overrides[LiveFeed] = lambda: live
    with running(app) as address:
        yield address
    app.dependency_overrides.clear()


def until(condition: Callable[[], bool], seconds: float = 5) -> None:
    deadline = time.monotonic() + seconds
    while not condition():
        assert time.monotonic() < deadline, "waited too long"
        time.sleep(0.005)


def say(url: str, *texts: str) -> None:
    for text in texts:
        httpx2.post(f"{url}/messages", json={"text": text}).raise_for_status()


def listen(url: str, seen: str | None, count: int) -> list[dict[str, str]]:
    """Reads `count` events and closes the connection."""
    headers = {} if seen is None else {"last-event-id": seen}
    events: list[dict[str, str]] = [{}]
    with httpx2.stream("GET", f"{url}/messages", headers=headers) as answer:
        for line in answer.iter_lines():
            if line and not line.startswith(":"):
                name, _, value = line.partition(": ")
                events[-1][name] = value
            elif not line and events[-1]:
                if len(events) == count:
                    return events
                events.append({})
    raise AssertionError("the stream ended")


def test_a_client_continues_where_it_stopped(url: str) -> None:
    say(url, "a", "b", "c")
    first = listen(url, "0", 1)
    assert first == [{"id": "1", "data": '{"text":"a"}'}]
    assert [event["id"] for event in listen(url, first[0]["id"], 2)] == ["2", "3"]


def test_a_client_that_was_away_too_long_must_reload(url: str, live: LiveFeed) -> None:
    say(url, *("x" for _ in range(102)))
    assert listen(url, "1", 1) == [{"event": "reload", "data": "{}", "id": "102"}]
    assert len(listen(url, "2", 100)) == 100
    assert listen(url, "999", 1)[0]["event"] == "reload"  # an id from before a restart


def test_a_closed_page_ends_its_reader(url: str, live: LiveFeed) -> None:
    with httpx2.stream("GET", f"{url}/messages"):
        until(lambda: live.readers == 1)
    until(lambda: live.readers == 0)


def test_only_a_dependency_is_closed_at_once_when_a_stream_waits_at_its_yield() -> None:
    log: list[str] = []
    example = FastAPI()

    async def connection() -> AsyncIterator[None]:
        yield
        log.append("dependency")

    @example.get("/", dependencies=[Depends(connection, scope="request")])
    async def fast() -> AsyncIterable[str]:
        try:
            while True:
                yield "x" * 10_000  # faster than the client reads
        finally:
            log.append("generator")

    gc.disable()
    try:
        with running(example) as address:
            with httpx2.stream("GET", address) as answer:
                next(answer.iter_bytes())
                time.sleep(0.3)  # now all buffers are full
            until(lambda: "dependency" in log)
            time.sleep(0.2)
            assert log == ["dependency"]
            gc.collect()
            until(lambda: "generator" in log)
    finally:
        gc.enable()


def test_a_quiet_stream_sends_a_sign_of_life(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("fastapi.routing._PING_INTERVAL", 0.02)
    example = FastAPI()

    @example.get("/", response_class=EventSourceResponse)
    async def quiet() -> AsyncIterable[int]:
        await asyncio.sleep(0.1)
        yield 1

    with running(example) as address:
        text = httpx2.get(address).text
    assert text.startswith(": ping\n\n")
    assert text.endswith("data: 1\n\n")


def test_an_error_in_a_stream_looks_like_an_early_end() -> None:
    example = FastAPI()

    @example.get("/")
    async def broken() -> AsyncIterable[int]:
        yield 1
        raise ValueError("no more data")

    with running(example) as address, httpx2.stream("GET", address) as answer:
        assert answer.status_code == 200
        lines = answer.iter_lines()
        assert next(lines) == "1"
        with pytest.raises(httpx2.RemoteProtocolError):
            next(lines)


def test_json_lines_arrive_one_by_one(url: str) -> None:
    answer = httpx2.get(f"{url}/export")
    assert answer.headers["content-type"] == "application/jsonl"
    assert answer.text.splitlines() == [f'{{"text":"line {n}"}}' for n in range(3)]


def join(url: str, origin: Origin | None = PAGE) -> ClientConnection:
    return connect(url.replace("http", "ws") + "/channel", origin=origin)


def test_all_members_get_each_message(url: str) -> None:
    with join(url) as eva, join(url) as adam:
        eva.send('{"text": "hello"}')
        assert (eva.recv(5), adam.recv(5)) == ("hello", "hello")


def test_a_wrong_message_closes_only_this_connection(url: str) -> None:
    with join(url) as eva, join(url) as adam:
        eva.send("no json")
        with pytest.raises(ConnectionClosed) as caught:
            eva.recv(5)
        assert caught.value.rcvd is not None
        assert (caught.value.rcvd.code, caught.value.rcvd.reason) == (1007, "Not a message")
        adam.send('{"text": "still here"}')
        assert adam.recv(5) == "still here"


def test_a_page_of_another_domain_cannot_connect(url: str) -> None:
    for origin in (Origin("https://evil.example"), None):
        with pytest.raises(InvalidStatus) as caught:
            join(url, origin)
        assert caught.value.response.status_code == 403


def test_a_slow_member_is_thrown_out_and_the_others_get_everything() -> None:
    async def main() -> None:
        channel = Channel(limit=2)
        async with channel.member() as quick, channel.member() as slow:
            for number in range(3):
                channel.send(str(number))
                assert await quick.get() == str(number)
            assert channel.size == 1
            with pytest.raises(asyncio.QueueShutDown):
                await slow.get()

    asyncio.run(main())


def test_an_exception_before_accept_is_an_http_answer_and_later_a_close_code() -> None:
    example = FastAPI()

    @example.websocket("/{accepted}")
    async def refuse(websocket: WebSocket, accepted: bool) -> None:
        if accepted:
            await websocket.accept()
        raise WebSocketException(1008, "No")

    with running(example) as address:
        address = address.replace("http", "ws")
        with pytest.raises(InvalidStatus) as before:
            connect(f"{address}/false")
        with connect(f"{address}/true") as connection, pytest.raises(ConnectionClosed) as after:
            connection.recv(5)
    assert before.value.response.status_code == 403
    assert after.value.rcvd is not None
    assert after.value.rcvd.code == 1008


def test_many_readers_need_no_thread(url: str, live: LiveFeed) -> None:
    async def main() -> list[str]:
        limits = httpx2.Limits(max_connections=None)
        async with httpx2.AsyncClient(base_url=url, limits=limits, timeout=10) as client:

            async def first_line() -> str:
                async with client.stream("GET", "/messages") as answer:
                    async for line in answer.aiter_lines():
                        return line
                return "nothing"

            readers = [asyncio.create_task(first_line()) for _ in range(200)]
            while live.readers < 200:
                await asyncio.sleep(0.01)
            before = threading.active_count()
            await client.post("/messages", json={"text": "to all"})
            lines = await asyncio.gather(*readers)
            assert threading.active_count() <= before + 1
            return lines

    assert asyncio.run(main()) == ['data: {"text":"to all"}'] * 200
