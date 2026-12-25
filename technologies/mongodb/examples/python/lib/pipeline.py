"""Runs an aggregation pipeline on documents in memory."""

from collections.abc import Iterable, Iterator, Mapping
from dataclasses import dataclass
from functools import cmp_to_key, reduce
from itertools import islice

from lib.bson_format import Document, Value
from lib.value_order import compare_values


@dataclass(frozen=True)
class Match:
    """Lets documents pass whose fields have these values."""

    fields: Mapping[str, Value]


@dataclass(frozen=True)
class Set:
    """Sets fields to a number or to the value of another field, written `$name`."""

    fields: Mapping[str, str | int]


@dataclass(frozen=True)
class Unwind:
    """Gives one document for each item of an array."""

    name: str


@dataclass(frozen=True)
class Sort:
    """Sorts by fields, 1 upwards and -1 downwards."""

    fields: Mapping[str, int]


@dataclass(frozen=True)
class Limit:
    """Lets only the first documents pass."""

    count: int


type Stage = Match | Set | Unwind | Sort | Limit


def _matches(document: Document, stage: Match) -> bool:
    return not any(
        compare_values(document.get(name), value) for name, value in stage.fields.items()
    )


def _set(document: Document, stage: Set) -> Document:
    added = {
        name: document.get(value[1:]) if isinstance(value, str) else value
        for name, value in stage.fields.items()
    }
    return {**document, **added}


def _unwind(document: Document, name: str) -> Iterator[Document]:
    """A missing field or an empty array gives no document."""
    value = document.get(name)
    if value is None:
        return
    for item in value if isinstance(value, list) else [value]:
        yield {**document, name: item}


def _sort(documents: Iterable[Document], stage: Sort) -> list[Document]:
    def compare(a: Document, b: Document) -> int:
        orders = (
            compare_values(a.get(name), b.get(name)) * direction
            for name, direction in stage.fields.items()
        )
        return next(filter(None, orders), 0)

    return sorted(documents, key=cmp_to_key(compare))


def _run_stage(documents: Iterable[Document], stage: Stage) -> Iterable[Document]:
    match stage:
        case Match():
            return (document for document in documents if _matches(document, stage))
        case Set():
            return (_set(document, stage) for document in documents)
        case Unwind(name):
            return (item for document in documents for item in _unwind(document, name))
        case Sort():
            return _sort(documents, stage)
        case Limit(count):
            return islice(documents, count)


def run(documents: Iterable[Document], pipeline: Iterable[Stage]) -> list[Document]:
    """Each stage takes documents one at a time. Only a sort waits for all."""
    # invariant: each stage sees exactly the documents that all earlier stages let through
    return list(reduce(_run_stage, pipeline, documents))


def _can_pass(match: Match, stage: Stage) -> bool:
    """True if the filter gives the same answer before and after the stage."""
    match stage:
        case Sort():
            return True
        case Set(fields):
            return fields.keys().isdisjoint(match.fields)
        case Unwind(name):
            return name not in match.fields
        case Match() | Limit():
            return False


def optimize(pipeline: Iterable[Stage]) -> list[Stage]:
    """Moves each filter as far to the front as possible."""
    result: list[Stage] = []
    for stage in pipeline:
        at = len(result)
        # invariant: result gives the same documents as the stages read so far
        while isinstance(stage, Match) and at > 0 and _can_pass(stage, result[at - 1]):
            at -= 1
        result.insert(at, stage)
    return result
