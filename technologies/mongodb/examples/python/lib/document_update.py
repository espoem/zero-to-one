"""Applies the update operators of MongoDB to one document."""

from collections.abc import Mapping
from copy import deepcopy
from itertools import pairwise

from lib.bson_format import Document, Value
from lib.value_order import compare_values

type Update = Mapping[str, Mapping[str, Value]]


def _check_conflicts(paths: list[str]) -> None:
    """Two operators must not touch the same path, and none may touch a part of another's path."""
    for shorter, longer in pairwise(sorted(f"{path}." for path in paths)):
        if longer.startswith(shorter):
            raise ValueError(f"Updating the path '{longer[:-1]}' would create a conflict")


def _child(container: Document | list[Value], name: str) -> Value:
    if isinstance(container, list):
        return container[int(name)]
    return container.get(name)


def _walk(root: Document, path: str) -> tuple[Document | list[Value], str]:
    """Finds the container of the last part of a path. Missing documents on the way are created."""
    *parts, name = path.split(".")
    at: Document | list[Value] = root
    for part in parts:
        # invariant: `at` is the value under the parts that have been read so far
        if isinstance(at, dict) and part not in at:
            at[part] = {}
        following = _child(at, part)
        if not isinstance(following, dict | list):
            raise ValueError(f"Cannot create field '{name}' in element {{{part}: {following}}}")
        at = following
    return at, name


def _put(container: Document | list[Value], name: str, value: Value) -> None:
    if isinstance(container, list):
        container[int(name)] = value
    else:
        container[name] = value


def _list_at(root: Document, path: str) -> list[Value]:
    container, name = _walk(root, path)
    if isinstance(container, dict) and name not in container:
        container[name] = []
    found = _child(container, name)
    if not isinstance(found, list):
        raise ValueError(f"The field '{name}' must be an array")
    return found


def _remove(root: Document, path: str) -> None:
    *parts, name = path.split(".")
    at: Value = root
    for part in parts:
        if not isinstance(at, dict):
            return
        at = at.get(part)
    if isinstance(at, dict):
        at.pop(name, None)


def apply_update(document: Document, update: Update) -> Document:
    """Applies an update to a copy. If one part fails, the caller still has the old document."""
    _check_conflicts([path for part in update.values() for path in part])
    copy = deepcopy(document)
    for path, value in update.get("$set", {}).items():
        _put(*_walk(copy, path), deepcopy(value))
    for path, amount in update.get("$inc", {}).items():
        container, name = _walk(copy, path)
        old = _child(container, name) or 0
        if not isinstance(old, int | float) or not isinstance(amount, int | float):
            raise ValueError(f"Cannot apply $inc to '{name}'")
        _put(container, name, old + amount)
    for path, value in update.get("$push", {}).items():
        _list_at(copy, path).append(deepcopy(value))
    for path, value in update.get("$addToSet", {}).items():
        items = _list_at(copy, path)
        if all(compare_values(item, value) != 0 for item in items):
            items.append(deepcopy(value))
    for path in update.get("$unset", {}):
        _remove(copy, path)
    return copy
