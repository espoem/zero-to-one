"""Reads and writes documents in the binary format BSON."""

import re
import struct
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

INT32 = range(-(2**31), 2**31)
EPOCH = datetime(1970, 1, 1, tzinfo=UTC)
MILLISECOND = timedelta(milliseconds=1)


@dataclass(frozen=True)
class ObjectId:
    """An ObjectId: 12 bytes, written as 24 hexadecimal digits."""

    hex: str

    def __post_init__(self) -> None:
        if not re.fullmatch(r"[0-9a-f]{24}", self.hex):
            raise ValueError("an ObjectId has 24 hexadecimal digits")

    @property
    def created_at(self) -> datetime:
        """The first four bytes are the creation time in seconds."""
        return EPOCH + timedelta(seconds=int(self.hex[:8], 16))


type Value = None | bool | int | float | str | datetime | ObjectId | list[Value] | dict[str, Value]
type Document = dict[str, Value]


def _encode_value(value: Value) -> tuple[int, bytes]:
    """Returns the type number of a value, and its bytes."""
    match value:
        case None:
            return 0x0A, b""
        case bool():
            return 0x08, bytes([value])
        case int():
            if value in INT32:
                return 0x10, struct.pack("<i", value)
            return 0x12, struct.pack("<q", value)
        case float():
            return 0x01, struct.pack("<d", value)
        case str():
            text = value.encode()
            return 0x02, struct.pack("<i", len(text) + 1) + text + b"\0"
        case datetime():
            return 0x09, struct.pack("<q", (value - EPOCH) // MILLISECOND)
        case ObjectId():
            return 0x07, bytes.fromhex(value.hex)
        case list():
            return 0x04, encode_document({str(i): item for i, item in enumerate(value)})
        case dict():
            return 0x03, encode_document(value)


def encode_document(document: Document) -> bytes:
    """Writes a document as BSON."""
    body = b""
    for name, value in document.items():
        if "\0" in name:
            raise ValueError("a field name cannot contain a null character")
        kind, data = _encode_value(value)
        # invariant: body holds the complete elements of all earlier fields, in their order
        body += bytes([kind]) + name.encode() + b"\0" + data
    return struct.pack("<i", 4 + len(body) + 1) + body + b"\0"


def decode_document(data: bytes) -> Document:
    """Reads one BSON document."""
    if struct.unpack_from("<i", data)[0] != len(data) or data[-1] != 0:
        raise ValueError("the length does not fit the document")
    document: Document = {}
    at = 4
    while at < len(data) - 1:
        name_end = data.index(0, at + 1)
        value, size = _decode_value(data[at], data, name_end + 1)
        document[data[at + 1 : name_end].decode()] = value
        at = name_end + 1 + size
    return document


def _decode_value(kind: int, data: bytes, at: int) -> tuple[Value, int]:
    def number(layout: str) -> int:
        return int(struct.unpack_from(layout, data, at)[0])

    match kind:
        case 0x01:
            return float(struct.unpack_from("<d", data, at)[0]), 8
        case 0x02:
            length = number("<i")
            return data[at + 4 : at + 4 + length - 1].decode(), 4 + length
        case 0x03:
            size = number("<i")
            return decode_document(data[at : at + size]), size
        case 0x04:
            size = number("<i")
            return list(decode_document(data[at : at + size]).values()), size
        case 0x07:
            return ObjectId(data[at : at + 12].hex()), 12
        case 0x08:
            return data[at] == 1, 1
        case 0x09:
            return EPOCH + number("<q") * MILLISECOND, 8
        case 0x0A:
            return None, 0
        case 0x10:
            return number("<i"), 4
        case 0x12:
            return number("<q"), 8
        case _:
            raise ValueError(f"type {kind} is not supported here")
