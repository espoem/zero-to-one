"""The program that reads the documents. Any number of copies can run.

python -m demo.worker
"""

import asyncio
import logging
import random
import signal
from collections import Counter
from contextlib import suppress
from datetime import timedelta
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import async_sessionmaker

from demo.database import Document, Factory, add_event, lock, lock_next, open_engine
from demo.settings import Settings
from lib.job_lease import claim, finish, postpone

log = logging.getLogger("worker")

PAGE = 40  # lines


class LostLease(Exception):
    """Another worker has the document now."""


class Reader:
    """The work on one document with one attempt."""

    def __init__(self, factory: Factory, settings: Settings, id: UUID, attempt: int) -> None:
        self.factory = factory
        self.settings = settings
        self.id = id
        self.attempt = attempt

    async def read(self) -> None:
        async with self.factory() as session:
            content = await session.scalar(select(Document.content).where(Document.id == self.id))
        lines = (content or b"").decode().splitlines()
        pages = [lines[i : i + PAGE] for i in range(0, len(lines), PAGE)]
        words: Counter[str] = Counter()
        for number, page in enumerate(pages, 1):
            words.update(word.casefold() for line in page for word in line.split())
            await asyncio.sleep(self.settings.page_pause.total_seconds())
            await self.report(number, len(pages))
        top = sorted(words.items(), key=lambda item: (-item[1], item[0]))[:3]
        await self.done({"lines": len(lines), "words": words.total(), "top": top})

    async def report(self, page: int, pages: int) -> None:
        """Tells the progress and gets more time."""
        async with self.factory.begin() as session:
            document, now = await lock(session, self.id)
            longer = postpone(document.lease(), self.attempt, now + self.settings.lease)
            if longer is None:
                raise LostLease
            document.store(longer)
            await add_event(session, self.id, "page", page=page, pages=pages)

    async def done(self, result: dict[str, Any]) -> None:
        """The result, the state and the last event are stored together or not at all."""
        async with self.factory.begin() as session:
            document, _ = await lock(session, self.id)
            final = finish(document.lease(), self.attempt)
            if final is None:
                raise LostLease
            document.store(final)
            document.result = result
            await add_event(session, self.id, "done", **result)

    async def give_back(self) -> None:
        async with self.factory.begin() as session:
            document, now = await lock(session, self.id)
            pause = self.settings.retry_pause * 2 ** (self.attempt - 1) * random.uniform(0.5, 1)
            later = postpone(document.lease(), self.attempt, now + pause)
            if later:
                document.store(later)


async def run_next(factory: Factory, settings: Settings) -> bool:
    """Reads the next document. `False` means that there was none."""
    async with factory.begin() as session:
        row = await lock_next(session)
        if row is None:
            return False
        document, now = row
        limit = document.earlier_attempts + settings.attempts
        taken = claim(document.lease(), now, settings.lease, limit)
        if taken is None:
            return False
        document.store(taken)
        if taken.state == "failed":
            await add_event(session, document.id, "failed", attempts=taken.attempt)
            log.error("Document %s has failed", document.id)
            return True
    reader = Reader(factory, settings, document.id, taken.attempt)
    try:
        await reader.read()
    except LostLease:
        log.warning("Document %s has another worker now", document.id)
    except Exception:
        log.warning("Attempt %s of %s failed", taken.attempt, document.id, exc_info=True)
        await reader.give_back()
    return True


async def main() -> None:
    settings = Settings()
    stop = asyncio.Event()
    for name in (signal.SIGTERM, signal.SIGINT):
        asyncio.get_running_loop().add_signal_handler(name, stop.set)
    async with open_engine(settings) as engine:
        factory = async_sessionmaker(engine, expire_on_commit=False)
        while not stop.is_set():
            try:
                found = await run_next(factory, settings)
            except Exception as error:  # the database is away; the lease will end by itself
                log.warning("No contact with the database: %s", type(error).__name__)
                found = False
            if not found:
                pause = timedelta(seconds=random.uniform(0.2, 0.4))
                with suppress(TimeoutError):
                    await asyncio.wait_for(stop.wait(), pause.total_seconds())


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO, format="%(levelname)s worker: %(message)s")
    asyncio.run(main())
