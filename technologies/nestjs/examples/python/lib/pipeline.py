"""Sends one request through guards, interceptors and a handler."""

from collections.abc import Awaitable, Callable, Sequence
from dataclasses import dataclass

type Next[R] = Callable[[], Awaitable[R]]


@dataclass(frozen=True)
class ErrorFilter[R]:
    fits: Callable[[Exception], bool]
    answer: Callable[[Exception], R]


@dataclass(frozen=True)
class Pipeline[C, R]:
    handler: Callable[[C], Awaitable[R]]
    guards: Sequence[Callable[[C], bool]] = ()
    interceptors: Sequence[Callable[[C, Next[R]], Awaitable[R]]] = ()
    """Each one wraps the rest. Without a call of next, the handler does not run."""
    filters: Sequence[ErrorFilter[R]] = ()
    """From the route to the whole application. Only the first one that fits gets the error."""


class ForbiddenError(Exception):
    pass


async def run_pipeline[C, R](pipeline: Pipeline[C, R], context: C) -> R:
    async def enter(index: int) -> R:
        if index == len(pipeline.interceptors):
            return await pipeline.handler(context)
        return await pipeline.interceptors[index](context, lambda: enter(index + 1))

    try:
        if not all(allows(context) for allows in pipeline.guards):
            raise ForbiddenError
        return await enter(0)
    except Exception as error:
        for error_filter in pipeline.filters:
            if error_filter.fits(error):
                return error_filter.answer(error)
        raise
