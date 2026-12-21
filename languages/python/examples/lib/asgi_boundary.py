"""Pure route-resolution and egress-projection rules for Module 15."""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class Route:
    """A declared route with optional path-parameter converters."""

    method: str
    pattern: tuple[str, ...]
    converters: Mapping[str, Callable[[str], object]]
    handler: str


@dataclass(frozen=True)
class RouteMatch:
    """Outcome of first-match resolution: 200, 404, 405, or 422."""

    status: int
    handler: str | None = None
    params: Mapping[str, object] | None = None


@dataclass(frozen=True)
class RawResponse:
    """A directly constructed Response that bypasses egress projection."""

    payload: Mapping[str, Any]


def resolve_route(routes: Sequence[Route], method: str, path: str) -> RouteMatch:
    """Match routes in declaration order; validation failures never fall through."""
    segments = tuple(part for part in path.strip("/").split("/") if part) if path != "/" else ()
    path_matched = False

    for route in routes:
        if len(route.pattern) != len(segments):
            continue

        params: dict[str, object] = {}
        shape_matched = True
        invalid = False
        for pattern_segment, segment in zip(route.pattern, segments, strict=True):
            if pattern_segment.startswith("{") and pattern_segment.endswith("}"):
                name = pattern_segment[1:-1]
                converter = route.converters.get(name)
                try:
                    params[name] = converter(segment) if converter is not None else segment
                except TypeError, ValueError:
                    invalid = True
                continue
            if pattern_segment != segment:
                shape_matched = False
                break

        if not shape_matched:
            continue

        path_matched = True
        if route.method != method:
            continue
        if invalid:
            return RouteMatch(422)
        return RouteMatch(200, route.handler, params)

    return RouteMatch(405 if path_matched else 404)


def project_response(
    value: Mapping[str, Any] | RawResponse,
    response_model_fields: frozenset[str] | None,
) -> Mapping[str, Any] | RawResponse:
    """Apply egress projection unless a Response object was returned directly."""
    if isinstance(value, RawResponse):
        return value
    if response_model_fields is None:
        return dict(value)
    return {key: item for key, item in value.items() if key in response_model_fields}
