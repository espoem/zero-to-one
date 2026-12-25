"""Tests for the search in a tree of routers."""

from collections.abc import Callable
from itertools import count

from fastapi import APIRouter, FastAPI
from fastapi.testclient import TestClient
from hypothesis import given, settings
from hypothesis import strategies as st

from lib.route_tree import Pattern, Route, Router, find_route

parts = st.sampled_from(["a", "b", "{id}"])
methods = st.sampled_from(["GET", "PUT"])
routes = st.builds(Route, methods, st.lists(parts, min_size=1, max_size=2).map(tuple))
inner = st.builds(
    Router,
    st.lists(parts, max_size=1).map(tuple),
    st.lists(routes, max_size=4).map(tuple),
)
trees = st.builds(Router, st.just(()), st.lists(routes | inner, max_size=5).map(tuple))
counter = count()
paths = st.lists(st.sampled_from(["a", "b", "c"]), min_size=1, max_size=3).map(tuple)


def answer(number: int) -> Callable[[], int]:
    return lambda: number


def text(pattern: Pattern) -> str:
    """Writes a pattern as a path. FastAPI wants a different name for each parameter."""
    return "".join(f"/{{p{next(counter)}}}" if part == "{id}" else f"/{part}" for part in pattern)


def build(target: FastAPI | APIRouter, router: Router, names: dict[int, Route]) -> None:
    """Writes the same tree with the classes of FastAPI. Each route answers with its number."""
    for child in router.children:
        if isinstance(child, Router):
            part = APIRouter()
            build(part, child, names)
            target.include_router(part, prefix=text(child.prefix))
        else:
            number = len(names)
            names[number] = child

            target.add_api_route(text(child.path), answer(number), methods=[child.method])


@settings(max_examples=150, deadline=None)
@given(trees, methods, paths)
def test_fastapi_finds_the_same_route(tree: Router, method: str, path: tuple[str, ...]) -> None:
    app = FastAPI()
    names: dict[int, Route] = {}
    build(app, tree, names)
    response = TestClient(app).request(method, "/" + "/".join(path))
    found = find_route(tree, method, path)
    assert response.status_code == (found[1] if found else 404)
    if found and found[1] == 200:
        assert names[response.json()] == found[0]


def test_a_fixed_path_behind_a_parameter_is_never_reached() -> None:
    by_id = Route("GET", ("documents", "{id}"))
    latest = Route("GET", ("documents", "latest"))
    path = ("documents", "latest")
    assert find_route(Router(children=(by_id, latest)), "GET", path) == (by_id, 200)
    assert find_route(Router(children=(latest, by_id)), "GET", path) == (latest, 200)
