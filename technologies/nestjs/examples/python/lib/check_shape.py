"""Checks unknown data against a shape and reports every wrong place."""

from collections.abc import Mapping
from dataclasses import dataclass, field


@dataclass(frozen=True)
class Integer:
    min: int
    max: int


@dataclass(frozen=True)
class Text:
    max_length: int


@dataclass(frozen=True)
class ListOf:
    item: Shape
    max_items: int


@dataclass(frozen=True)
class Record:
    fields: Mapping[str, Shape]
    optional: frozenset[str] = field(default_factory=frozenset)


type Shape = Integer | Text | ListOf | Record


def check_shape(shape: Shape, data: object) -> tuple[object, list[str]]:
    """Returns a copy with only the declared fields, and the path of each wrong value."""
    errors: list[str] = []

    def copy(part: Shape, value: object, path: tuple[str, ...]) -> object:
        match part, value:
            case Integer(), int() if not isinstance(value, bool) and part.min <= value <= part.max:
                return value
            case Text(), str() if len(value) <= part.max_length:
                return value
            # Look at the length first: a list with a million items costs nothing.
            case ListOf(), list() if len(value) <= part.max_items:
                return [copy(part.item, item, (*path, str(i))) for i, item in enumerate(value)]
            case Record(), dict():
                return {
                    name: copy(inner, value.get(name), (*path, name))
                    for name, inner in part.fields.items()
                    if name in value or name not in part.optional
                }
        errors.append(".".join(path))
        return None

    return copy(shape, data, ()), errors
