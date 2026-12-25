"""Tests for the loader."""

import asyncio

from hypothesis import given
from hypothesis import strategies as st

from lib.loader import Loader

KEYS = st.integers(0, 9)


@given(st.lists(KEYS, min_size=1), st.sets(KEYS))
def test_all_keys_of_one_moment_need_one_load(wanted: list[int], stored: set[int]) -> None:
    loads: list[list[int]] = []

    async def load_many(keys: list[int]) -> dict[int, str]:
        loads.append(keys)
        return {key: f"row {key}" for key in stored if key in keys}

    async def main() -> list[str | None]:
        loader = Loader(load_many)
        return await asyncio.gather(*(loader.load(key) for key in wanted))

    assert asyncio.run(main()) == [f"row {key}" if key in stored else None for key in wanted]
    assert loads == [list(dict.fromkeys(wanted))]


def test_an_error_reaches_all_callers() -> None:
    async def load_many(_keys: list[int]) -> dict[int, str]:
        raise ConnectionError

    async def main() -> list[str | None | BaseException]:
        loader = Loader(load_many)
        calls = [loader.load(1), loader.load(2)]
        return await asyncio.gather(*calls, return_exceptions=True)

    assert all(isinstance(result, ConnectionError) for result in asyncio.run(main()))
