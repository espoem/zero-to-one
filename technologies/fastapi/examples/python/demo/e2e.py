"""Starts the whole demo with real processes, breaks it in ten ways and checks the result.

python -m demo.e2e
"""

import asyncio
import json
import os
import shlex
import signal
import subprocess
import sys
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Iterable
from contextlib import asynccontextmanager, suppress
from functools import partial
from pathlib import Path
from typing import Any

import httpx2
import psycopg

TRACK = Path(__file__).parents[3]
SERVER = "postgres:postgres@127.0.0.1"
DATABASE_PORT, PROXY_PORT = 55434, 55435
PORTS = (8310, 8311)

type Event = tuple[int, str, dict[str, Any]]


class Gate:
    """A connection to the database that the test can cut."""

    def __init__(self) -> None:
        self.tasks: set[asyncio.Task[None]] = set()
        self.server: asyncio.Server | None = None

    async def open(self) -> None:
        self.server = await asyncio.start_server(self.serve, "127.0.0.1", PROXY_PORT)

    async def cut(self) -> None:
        assert self.server
        self.server.close()
        for task in self.tasks:
            task.cancel()
        await asyncio.gather(*self.tasks, return_exceptions=True)

    async def serve(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        task = asyncio.current_task()
        assert task
        self.tasks.add(task)
        far_reader, far_writer = await asyncio.open_connection("127.0.0.1", DATABASE_PORT)
        try:
            with suppress(OSError, asyncio.CancelledError):  # `cut` ends the connection
                async with asyncio.TaskGroup() as group:
                    group.create_task(copy(reader, far_writer))
                    group.create_task(copy(far_reader, writer))
        finally:
            self.tasks.discard(task)
            writer.close()
            far_writer.close()


async def copy(reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
    while data := await reader.read(65536):
        writer.write(data)
        await writer.drain()
    writer.close()


class World:
    """All running programs."""

    def __init__(self) -> None:
        self.children: list[subprocess.Popen[bytes]] = []
        self.gate = Gate()
        self.apis = [self.start("api", "--port", str(port)) for port in PORTS]

    def start(self, program: str, *arguments: str, **more: str) -> subprocess.Popen[bytes]:
        environment = os.environ | {
            "DEMO_DATABASE_URL": f"postgresql+psycopg://{SERVER}:{PROXY_PORT}/demo",
            "DEMO_LEASE": "PT2S",
            "DEMO_LAME_DUCK": "1",
            "DEMO_PAGE_PAUSE": "PT0.02S",
            **more,
        }
        command = [sys.executable, "-m", f"demo.{program}", *arguments]
        child = subprocess.Popen(command, env=environment, cwd=Path(__file__).parents[1])
        self.children.append(child)
        return child

    @asynccontextmanager
    async def workers(
        self, count: int, **more: str
    ) -> AsyncIterator[list[subprocess.Popen[bytes]]]:
        workers = [self.start("worker", **more) for _ in range(count)]
        try:
            yield workers
        finally:
            for worker in workers:
                await end(worker, signal.SIGTERM)

    async def replace_api(self, index: int) -> None:
        self.apis[index] = self.start("api", "--port", str(PORTS[index]))
        await until("the process is ready", lambda: is_ready(index))


async def end(child: subprocess.Popen[bytes], how: signal.Signals) -> int:
    if child.poll() is None:
        child.send_signal(how)
    return await asyncio.to_thread(child.wait, 25)


async def until(what: str, true: Callable[[], Awaitable[bool]], seconds: float = 25) -> None:
    deadline = time.monotonic() + seconds
    while not await true():
        assert time.monotonic() < deadline, f"not in time: {what}"
        await asyncio.sleep(0.03)


client = httpx2.AsyncClient(timeout=10, limits=httpx2.Limits(max_connections=None))


def url(index: int, path: str) -> str:
    return f"http://127.0.0.1:{PORTS[index]}{path}"


async def status(index: int, path: str) -> int:
    try:
        return (await client.get(url(index, path))).status_code
    except httpx2.TransportError:
        return 0


async def is_ready(index: int) -> bool:
    return await status(index, "/health/ready") == 200


async def send(index: int, content: bytes) -> httpx2.Response:
    return await client.post(url(index, "/documents"), files={"file": ("a.txt", content)})


async def upload(content: bytes) -> str:
    answer = await send(0, content)
    assert answer.status_code == 202, answer.text
    return str(answer.json()["id"])


async def read(index: int, document: str) -> dict[str, Any]:
    answer = await client.get(url(index, f"/documents/{document}"))
    return dict(answer.raise_for_status().json())


async def queue() -> dict[str, float]:
    return dict((await client.get(url(1, "/queue"))).raise_for_status().json())


async def follow(index: int, document: str, seen: int = 0) -> AsyncIterator[Event]:
    """The events of a stream, until it ends or breaks."""
    headers = {"last-event-id": str(seen)}
    path = url(index, f"/documents/{document}/events")
    async with client.stream("GET", path, headers=headers) as answer:
        assert answer.status_code == 200
        fields: dict[str, str] = {}
        try:
            async for line in answer.aiter_lines():
                if line:
                    name, _, value = line.partition(": ")
                    fields[name] = value
                    continue
                if "id" in fields:
                    yield int(fields["id"]), fields["event"], json.loads(fields["data"])
                fields = {}
        except httpx2.RemoteProtocolError:
            return


async def all_events(document: str, index: int = 1) -> list[Event]:
    events = [event async for event in follow(index, document)]
    assert [number for number, _, _ in events] == list(range(1, len(events) + 1))
    return events


def pages(count: int, mark: str) -> bytes:
    """A text with this number of pages. The mark makes it different from all others."""
    return "\n".join(f"{mark} line {n}" for n in range(count * 40)).encode()


def kinds(events: Iterable[Event]) -> list[str]:
    return [kind for _, kind, _ in events]


async def one_document(world: World) -> None:
    async with world.workers(1):
        document = await upload(pages(3, "first"))
        events = await all_events(document)
        assert kinds(events) == ["queued", "page", "page", "page", "done"]
        result = {"lines": 120, "words": 360, "top": [["first", 120], ["line", 120], ["0", 1]]}
        assert events[-1][2] == result == (await read(0, document))["result"]
    again = {"last-event-id": "5"}
    answer = await client.get(url(0, f"/documents/{document}/events"), headers=again)
    assert answer.status_code == 204  # the browser does not connect again


async def the_same_upload_many_times(_: World) -> None:
    before = await queue()
    for number in range(100):
        content = f"same {number}".encode()
        answers = await asyncio.gather(*(send(n % 2, content) for n in range(4)))
        assert [answer.status_code for answer in answers] == [202] * 4
        assert len({answer.json()["id"] for answer in answers}) == 1
    assert (await queue())["open"] == before["open"] + 100


async def bad_uploads(_: World) -> None:
    before = await queue()
    for index, content, expected in [
        (0, b"x" * 1024 * 1024, 413),
        (1, b"\xff\xfe", 422),
        (1, b"a\0b", 422),
    ]:
        assert (await send(index, content)).status_code == expected

    async def parts() -> AsyncIterator[bytes]:
        yield b'--b\r\nContent-Disposition: form-data; name="file"; filename="a"\r\n\r\n'
        for _ in range(1100):
            yield b"x" * 1024
        yield b"\r\n--b--\r\n"

    form = {"content-type": "multipart/form-data; boundary=b"}
    answer = await client.post(url(0, "/documents"), content=parts(), headers=form)
    assert answer.status_code == 413  # nobody announced the size

    body = b'--b\r\nContent-Disposition: form-data; name="file"; filename="a"\r\n\r\nhalf'
    for announced, wait in ((len(body) - 2, True), (len(body) + 1000, False)):
        reader, writer = await asyncio.open_connection("127.0.0.1", PORTS[0])
        head = (
            "POST /documents HTTP/1.1\r\nHost: test\r\nConnection: close\r\n"
            f"Content-Type: {form['content-type']}\r\nContent-Length: {announced}\r\n\r\n"
        )
        writer.write(head.encode() + body)
        await writer.drain()
        if wait:  # the announced size was too small, so the file is incomplete and does not count
            line = await reader.readline()
            assert line.split()[1] == b"422", line
        writer.close()  # otherwise, the client leaves in the middle
    await asyncio.sleep(0.2)
    assert await queue() | {"oldest_seconds": 0} == before | {"oldest_seconds": 0}


async def an_api_process_dies_during_a_stream(world: World) -> None:
    async with world.workers(2):
        document = await upload(pages(40, "resume"))
        events: list[Event] = []
        async for event in follow(0, document):
            events.append(event)
            if len(events) == 5:
                await end(world.apis[0], signal.SIGKILL)
        assert 5 <= len(events) < 42
        events += [event async for event in follow(1, document, seen=events[-1][0])]
        assert events == await all_events(document)
        assert kinds(events) == ["queued", *["page"] * 40, "done"]
    await world.replace_api(0)


async def first_page(document: str) -> None:
    async for _, kind, _ in follow(1, document):
        if kind == "page":
            return


async def a_worker_dies(world: World) -> None:
    document = await upload(pages(30, "killed"))
    worker = world.start("worker")
    await first_page(document)
    await end(worker, signal.SIGKILL)
    assert (await read(0, document))["state"] == "open"
    async with world.workers(1):
        events = await all_events(document)
    after = await read(0, document)
    assert (after["state"], after["attempt"]) == ("done", 2)
    assert kinds(events).count("done") == 1
    assert after["result"]["lines"] == 1200


async def a_worker_comes_back_late(world: World) -> None:
    document = await upload(pages(30, "late"))
    late = world.start("worker")
    await first_page(document)
    late.send_signal(signal.SIGSTOP)
    async with world.workers(1):

        async def taken() -> bool:
            return bool((await read(0, document))["attempt"] == 2)

        await until("the second worker has the document", taken)
        late.send_signal(signal.SIGCONT)  # both work on it now
        events = await all_events(document)
        assert await end(late, signal.SIGTERM) == 0
    assert await all_events(document) == events
    read_pages = [data["page"] for _, kind, data in events if kind == "page"]
    before = len(read_pages) - 30
    assert before > 0
    # Nothing of the first worker is between the pages of the second one.
    assert read_pages == [*range(1, before + 1), *range(1, 31)]
    assert kinds(events)[-1] == "done"


async def a_document_that_kills_its_workers(world: World) -> None:
    document = await upload(pages(30, "poison"))
    late = world.start("worker", DEMO_LEASE="PT0.5S")
    await first_page(document)
    late.send_signal(signal.SIGSTOP)
    for attempt in (2, 3):
        worker = world.start("worker", DEMO_LEASE="PT0.5S")

        async def taken(number: int = attempt) -> bool:
            return bool((await read(0, document))["attempt"] == number)

        await until(f"attempt {attempt}", taken)
        await end(worker, signal.SIGKILL)
    async with world.workers(1):
        events = await all_events(document)
        good = await upload(b"the next document")
        assert kinds(await all_events(good))[-1] == "done"
    assert events[-1][1:] == ("failed", {"attempts": 3})
    # The same upload again gives the document new attempts. Two at once give them only once.
    before = len(events)
    both = await asyncio.gather(*(upload(pages(30, "poison")) for _ in range(2)))
    assert set(both) == {document}
    async with world.workers(1):
        again: list[Event] = []
        async for event in follow(0, document, seen=before):
            again.append(event)
            if len(again) == 2:
                late.send_signal(signal.SIGCONT)  # the worker of attempt 1, much too late
    assert kinds(again) == ["queued", *["page"] * 30, "done"]
    assert [data["page"] for _, kind, data in again if kind == "page"] == [*range(1, 31)]
    assert await end(late, signal.SIGTERM) == 0


async def a_long_queue_and_new_uploads(world: World) -> None:
    before = await queue()
    for start in range(0, 400, 20):
        await asyncio.gather(*(upload(f"old {start + n}".encode()) for n in range(20)))
    assert (await queue())["open"] == before["open"] + 400
    stop = asyncio.Event()

    async def keep_writing() -> int:
        count = 0
        while not stop.is_set():
            await upload(f"new {count}".encode())
            count += 1
            await asyncio.sleep(0.02)
        return count

    writing = asyncio.create_task(keep_writing())
    async with world.workers(3):

        async def nearly_empty() -> bool:
            return (await queue())["open"] < 10

        await until("the queue is short although new documents come", nearly_empty)
        assert (await queue())["oldest_seconds"] < 2
        stop.set()
        written = await writing

        async def empty() -> bool:
            return (await queue())["open"] == 0

        await until("the queue is empty", empty)
    after = await queue()
    assert written > 10
    assert after["done"] == before["done"] + before["open"] + 400 + written
    assert after["failed"] == before["failed"]


async def ending_of(events: AsyncIterator[Event]) -> float:
    async for _ in events:
        pass
    return time.monotonic()


async def a_quiet_stop(world: World) -> None:
    async with world.workers(1) as [worker]:
        document = await upload(pages(100, "stop"))
        waiting = await upload(b"waits behind the long one")
        quiet = asyncio.create_task(ending_of(follow(0, waiting)))
        events: list[Event] = []
        async for event in follow(0, document):
            events.append(event)
            if len(events) == 3:
                start = time.monotonic()
                world.apis[0].send_signal(signal.SIGTERM)

                async def not_ready() -> bool:
                    return await status(0, "/health/ready") == 503

                await until("the ready check says no", not_ready)
                assert await status(0, "/health/live") == 200
        assert len(events) < 102  # the stream has ended before the document
        assert await quiet - start < 1  # also a stream without any event
        assert await end(world.apis[0], signal.SIGTERM) == -signal.SIGTERM
        assert time.monotonic() - start < 5
        # The worker gets the signal too, but it finishes its document first.
        assert await end(worker, signal.SIGTERM) == 0
        events += [event async for event in follow(1, document, seen=events[-1][0])]
        assert events == await all_events(document)
        assert (await read(1, document))["attempt"] == 1
    await world.replace_api(0)


async def the_database_goes_away(world: World) -> None:
    async with world.workers(1):
        document = await upload(pages(100, "away"))
        await first_page(document)
        await world.gate.cut()
        assert [await status(1, f"/health/{kind}") for kind in ("live", "ready")] == [200, 503]
        answer = await send(1, b"during the failure")
        assert (answer.status_code, answer.headers["retry-after"]) == (503, "2")
        await world.gate.open()
        await until("ready again", lambda: is_ready(1))
        assert kinds(await all_events(document))[-1] == "done"
        assert kinds(await all_events(await upload(b"after the failure"))) == [
            "queued",
            "page",
            "done",
        ]


async def main() -> None:
    admin = f"postgresql://{SERVER}:{DATABASE_PORT}/postgres"
    with psycopg.connect(admin, autocommit=True) as connection:
        connection.execute("DROP DATABASE IF EXISTS demo WITH (FORCE)")
        connection.execute("CREATE DATABASE demo")
    world = World()
    try:
        await world.gate.open()
        tables = world.start("create_tables")
        assert await asyncio.to_thread(tables.wait, 20) == 0
        for index in (0, 1):
            await until("the process is ready", partial(is_ready, index))
        for check in (
            one_document,
            the_same_upload_many_times,
            bad_uploads,
            an_api_process_dies_during_a_stream,
            a_worker_dies,
            a_worker_comes_back_late,
            a_document_that_kills_its_workers,
            a_long_queue_and_new_uploads,
            a_quiet_stop,
            the_database_goes_away,
        ):
            start = time.monotonic()
            await check(world)
            print(f"ok  {check.__name__} ({time.monotonic() - start:.1f} s)", flush=True)
    finally:
        for child in world.children:
            if child.poll() is None:
                child.send_signal(signal.SIGCONT)
                child.kill()
                child.wait(10)
        await client.aclose()


if __name__ == "__main__":
    compose = shlex.split(os.environ.get("COMPOSE", "docker compose"))
    try:
        subprocess.run([*compose, "up", "-d", "--wait"], cwd=TRACK, check=True)
        asyncio.run(main())
        print("The demo works.")
    finally:
        subprocess.run([*compose, "down", "-v"], cwd=TRACK, check=True)
