"""Collects the keys that many callers ask for and loads them together."""

import asyncio
from collections.abc import Awaitable, Callable, Hashable, Mapping


class Loader[K: Hashable, V]:
    def __init__(self, load_many: Callable[[list[K]], Awaitable[Mapping[K, V]]]) -> None:
        """`load_many` returns a mapping: the order does not matter, and a row may be missing."""
        self._load_many = load_many
        self._batch: dict[K, asyncio.Future[V | None]] = {}
        self._task: asyncio.Task[None] | None = None

    async def load(self, key: K) -> V | None:
        if not self._batch:
            self._task = asyncio.create_task(self._run())
        future = self._batch.setdefault(key, asyncio.get_running_loop().create_future())
        return await asyncio.shield(future)

    async def _run(self) -> None:
        batch, self._batch = self._batch, {}
        try:
            found = await self._load_many(list(batch))
        except Exception as error:  # noqa: BLE001 -- every caller gets the error
            for future in batch.values():
                future.set_exception(error)
        else:
            for key, future in batch.items():
                future.set_result(found.get(key))
