"""The order of values in MongoDB, across all types."""

import math
from datetime import datetime

from lib.bson_format import Document, ObjectId, Value


def _sign(value: int) -> int:
    return (value > 0) - (value < 0)


def type_rank(value: Value) -> int:
    """The place of a type in the order of MongoDB. All numbers share one place."""
    match value:
        case None:
            return 1
        case bool():
            return 8
        case int() | float():
            return 2
        case str():
            return 3
        case dict():
            return 4
        case list():
            return 5
        case ObjectId():
            return 7
        case datetime():
            return 9


def _compare_numbers(a: int | float, b: int | float) -> int:
    # NaN is equal to itself and lower than every other number.
    if math.isnan(a) or math.isnan(b):
        return math.isnan(b) - math.isnan(a)
    return (a > b) - (a < b)


def _compare_lists(a: list[Value], b: list[Value]) -> int:
    for left, right in zip(a, b, strict=False):
        # invariant: all earlier items of both lists are equal
        if order := compare_values(left, right):
            return order
    return _sign(len(a) - len(b))


def _compare_documents(a: Document, b: Document) -> int:
    for (a_name, a_value), (b_name, b_value) in zip(a.items(), b.items(), strict=False):
        # invariant: all earlier fields of both documents are equal, in the same order
        order = (
            _sign(type_rank(a_value) - type_rank(b_value))
            or (a_name.encode() > b_name.encode()) - (a_name.encode() < b_name.encode())
            or compare_values(a_value, b_value)
        )
        if order:
            return order
    return _sign(len(a) - len(b))


def compare_values(a: Value, b: Value) -> int:
    """Returns -1, 0 or 1. Values of different types are ordered by their type."""
    match a, b:
        case _ if by_type := _sign(type_rank(a) - type_rank(b)):
            return by_type
        case (int() | float(), int() | float()):
            return _compare_numbers(a, b)
        case str(), str():
            return (a.encode() > b.encode()) - (a.encode() < b.encode())
        case datetime(), datetime():
            return (a > b) - (a < b)
        case ObjectId(), ObjectId():
            return (a.hex > b.hex) - (a.hex < b.hex)
        case list(), list():
            return _compare_lists(a, b)
        case dict(), dict():
            return _compare_documents(a, b)
        case _:
            return 0


def is_less_than(value: Value, bound: Value) -> bool:
    """The query `{ field: { $lt: bound } }`: only values of the type of the bound can match."""
    if isinstance(value, list) and not isinstance(bound, list):
        return any(is_less_than(item, bound) for item in value)
    return type_rank(value) == type_rank(bound) and compare_values(value, bound) < 0
