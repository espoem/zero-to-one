"""Tests for the way of a request."""

import asyncio
from collections.abc import Callable

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.pipeline import ErrorFilter, ForbiddenError, Next, Pipeline, run_pipeline

STEPS = st.lists(st.booleans(), max_size=3)


def until_failure(name: str, steps: list[bool]) -> list[str]:
    """The names of the steps up to the first one that fails."""
    count = steps.index(False) + 1 if False in steps else len(steps)
    return [f"{name}{i}" for i in range(count)]


@given(STEPS, STEPS, st.booleans())
def test_the_steps_run_in_the_expected_order(
    guards: list[bool], interceptors: list[bool], handler_works: bool
) -> None:
    log: list[str] = []

    def guard(name: str, passes: bool) -> Callable[[None], bool]:
        def run(_: None) -> bool:
            log.append(name)
            return passes

        return run

    async def intercept(i: int, passes: bool, following: Next[str]) -> str:
        log.append(f"in{i}")
        if not passes:
            raise ValueError
        result = await following()
        log.append(f"out{i}")
        return result

    async def handler(_: None) -> str:
        log.append("handler")
        if not handler_works:
            raise ValueError
        return "ok"

    pipeline = Pipeline[None, str](
        handler=handler,
        guards=[guard(f"guard{i}", passes) for i, passes in enumerate(guards)],
        interceptors=[
            lambda _, following, i=i, passes=passes: intercept(i, passes, following)
            for i, passes in enumerate(interceptors)
        ],
        filters=[ErrorFilter(lambda _: True, lambda error: type(error).__name__)],
    )
    result = asyncio.run(run_pipeline(pipeline, None))

    expected = until_failure("guard", guards)
    if all(guards):
        expected += until_failure("in", interceptors)
        if all(interceptors):
            expected.append("handler")
            if handler_works:
                expected += [f"out{i}" for i in reversed(range(len(interceptors)))]
    assert log == expected
    works = all(guards) and all(interceptors) and handler_works
    assert result == ("ok" if works else "ValueError" if all(guards) else "ForbiddenError")


def test_an_error_without_a_filter_reaches_the_caller() -> None:
    async def handler(_: None) -> str:
        return "secret"

    pipeline = Pipeline[None, str](handler=handler, guards=[lambda _: False])
    with pytest.raises(ForbiddenError):
        asyncio.run(run_pipeline(pipeline, None))
