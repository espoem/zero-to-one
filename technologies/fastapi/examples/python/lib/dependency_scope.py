"""Opens resources with everything they need and closes them in reverse order."""

from collections.abc import Callable, Mapping, Sequence
from contextlib import AbstractContextManager, ExitStack
from dataclasses import dataclass


@dataclass(frozen=True)
class Provider:
    """Says which other values it needs and how to open the resource from them."""

    needs: Sequence[str]
    open: Callable[[Sequence[str]], AbstractContextManager[str]]


def with_dependencies[T](
    providers: Mapping[str, Provider],
    wanted: Sequence[str],
    use: Callable[[Sequence[str]], T],
) -> T:
    """Each resource is opened once. The needs must not form a circle."""
    cache: dict[str, str] = {}
    with ExitStack() as opened:

        def solve(name: str) -> str:
            if name not in cache:
                provider = providers[name]
                values = [solve(need) for need in provider.needs]
                cache[name] = opened.enter_context(provider.open(values))
            return cache[name]

        return use([solve(name) for name in wanted])
