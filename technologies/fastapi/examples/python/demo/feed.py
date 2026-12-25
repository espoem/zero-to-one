"""Wakes up the streams of this process when something happens in the database."""

import asyncio
import logging
from collections.abc import Iterator
from contextlib import contextmanager
from uuid import UUID

import psycopg

from apps.deployed import Streams
from demo.database import CHANNEL

log = logging.getLogger("uvicorn.error")


class Feed(Streams):
    """One connection listens for all streams. A stream then reads its events itself."""

    def __init__(self) -> None:
        super().__init__()
        self._watching: dict[UUID, set[asyncio.Event]] = {}

    @contextmanager
    def watch(self, document_id: UUID) -> Iterator[asyncio.Event]:
        changed = asyncio.Event()
        watching = self._watching.setdefault(document_id, set())
        watching.add(changed)
        try:
            yield changed
        finally:
            watching.discard(changed)
            if not watching:
                self._watching.pop(document_id, None)

    def wake_all(self) -> None:
        for watching in self._watching.values():
            for changed in watching:
                changed.set()

    def stop(self) -> None:
        super().stop()
        self.wake_all()

    async def listen(self, url: str) -> None:
        """Runs as long as the process. After a lost connection, it begins again."""
        while True:
            try:
                async with await psycopg.AsyncConnection.connect(
                    url, autocommit=True, connect_timeout=3
                ) as connection:
                    await connection.execute(f"LISTEN {CHANNEL}")
                    self.wake_all()  # signals were lost while nobody was listening
                    async for signal in connection.notifies():
                        for changed in self._watching.get(UUID(signal.payload), ()):
                            changed.set()
            except psycopg.OperationalError as error:
                log.warning("Not listening: %s", type(error).__name__)
            await asyncio.sleep(0.5)
