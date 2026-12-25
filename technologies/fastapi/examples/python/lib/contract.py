"""Compares two versions of a message. Does a new version break the clients?"""

from collections.abc import Mapping
from typing import NamedTuple


class Field(NamedTuple):
    """A field of a message: is it always there, and which values can it have?"""

    required: bool
    values: frozenset[str]


type Shape = Mapping[str, Field]


def problems(writer: Shape, reader: Shape) -> list[str]:
    """What can go wrong if one side writes the first shape and the other side reads the second?

    For a request, the old client writes. For an answer, the new service writes.
    """
    found = []
    for name, wanted in reader.items():
        sent = writer.get(name)
        if wanted.required and not (sent and sent.required):
            found.append(f"{name} can be missing")
        if sent:
            found += [f"{name} can be {value}" for value in sorted(sent.values - wanted.values)]
    return found
