"""Tests for the order in which resources open and close."""

from collections.abc import Iterator, Sequence
from contextlib import contextmanager

import pytest
from hypothesis import given
from hypothesis import strategies as st

from lib.dependency_scope import Provider, with_dependencies


@st.composite
def graphs(draw: st.DrawFn) -> list[list[int]]:
    # Resource i can need only resources with a smaller number, so there is no circle.
    size = draw(st.integers(1, 6))
    return [
        draw(st.lists(st.sampled_from(range(i)), unique=True)) if i else [] for i in range(size)
    ]


def provider(i: int, needs: list[int], broken: int, log: list[str]) -> Provider:
    @contextmanager
    def open_resource(_values: Sequence[str]) -> Iterator[str]:
        if i == broken:
            raise OSError(f"r{i} does not open")
        log.append(f"open r{i}")
        try:
            yield f"r{i}"
        finally:
            log.append(f"close r{i}")

    return Provider([f"r{need}" for need in needs], open_resource)


@given(graphs(), st.integers(-1, 5))
def test_each_resource_opens_once_and_closing_is_the_exact_reverse(
    needs: list[list[int]], broken: int
) -> None:
    log: list[str] = []
    providers = {f"r{i}": provider(i, needs[i], broken, log) for i in range(len(needs))}
    if 0 <= broken < len(needs):
        with pytest.raises(OSError, match="does not open"):
            with_dependencies(providers, list(providers), len)
    else:
        assert with_dependencies(providers, list(providers), len) == len(needs)

    opened = [line.removeprefix("open ") for line in log if line.startswith("open")]
    closed = [line.removeprefix("close ") for line in log if line.startswith("close")]
    assert len(set(opened)) == len(opened)
    assert closed == opened[::-1]
    for position, name in enumerate(opened):
        assert all(opened.index(need) < position for need in providers[name].needs)


def test_an_error_while_closing_does_not_keep_the_others_open() -> None:
    closed: list[str] = []

    def closing(name: str, fails: bool) -> Provider:
        @contextmanager
        def open_resource(_values: Sequence[str]) -> Iterator[str]:
            yield name
            closed.append(name)
            if fails:
                raise OSError(f"{name} does not close")

        return Provider([], open_resource)

    providers = {"pool": closing("pool", False), "session": closing("session", True)}
    with pytest.raises(OSError, match="session does not close"):
        with_dependencies(providers, ["pool", "session"], len)
    assert closed[0] == "session"
