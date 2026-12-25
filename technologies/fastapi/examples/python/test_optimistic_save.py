"""Tests for changes without a lock."""

import asyncio

from hypothesis import given
from hypothesis import strategies as st

from lib.optimistic_save import Row, change, save


class SlowStore:
    """Each operation gives way to other tasks as often as the list says."""

    def __init__(self, delays: list[int]) -> None:
        self.row = Row[list[str]](1, [])
        self._delays = iter(delays)

    async def _wait(self) -> None:
        for _ in range(next(self._delays, 0)):
            await asyncio.sleep(0)

    async def read(self) -> Row[list[str]]:
        await self._wait()
        return self.row

    async def write(self, seen: Row[list[str]], value: list[str]) -> Row[list[str]] | None:
        await self._wait()
        result = save(self.row, seen, value)
        self.row = result or self.row
        return result


@given(st.integers(1, 5), st.integers(1, 3), st.lists(st.integers(0, 4), max_size=30))
def test_every_confirmed_change_is_in_the_final_value_exactly_once(
    clients: int, attempts: int, delays: list[int]
) -> None:
    async def main() -> None:
        store = SlowStore(delays)
        names = [f"c{i}" for i in range(clients)]
        results = await asyncio.gather(
            *(change(store, lambda value, n=name: [*value, n], attempts) for name in names)  # type: ignore[misc]
        )
        confirmed = [name for name, result in zip(names, results, strict=True) if result]
        assert sorted(store.row.value) == confirmed
        assert store.row.version == 1 + len(confirmed)
        assert len(confirmed) >= min(clients, attempts)

    asyncio.run(main())


def test_a_change_that_was_based_on_an_old_version_is_refused() -> None:
    first = Row(1, "draft")
    second = save(first, first, "by Eva")
    assert second == Row(2, "by Eva")
    assert save(second, first, "by Adam") is None
