import struct
from dataclasses import dataclass
from typing import Literal

# The part of Avro that this module needs. Arrays, maps, bytes and references are left out.
type PrimitiveSchema = Literal["null", "boolean", "int", "long", "double", "string"]
type Value = None | bool | int | float | str | dict[str, "Value"]


class _NoDefault:
    def __repr__(self) -> str:
        return "NO_DEFAULT"


_NO_DEFAULT = _NoDefault()


@dataclass(frozen=True)
class Field:
    name: str
    type: "Schema"
    # Used by a reader when the writer did not know the field.
    default: Value | _NoDefault = _NO_DEFAULT

    @property
    def has_default(self) -> bool:
        return self.default is not _NO_DEFAULT


@dataclass(frozen=True)
class RecordSchema:
    name: str
    fields: tuple[Field, ...]


@dataclass(frozen=True)
class EnumSchema:
    name: str
    symbols: tuple[str, ...]
    # Used by a reader when it does not know the symbol.
    default: str | None = None


type Schema = PrimitiveSchema | tuple["Schema", ...] | RecordSchema | EnumSchema

_WIDER: dict[str, tuple[str, ...]] = {
    "int": ("long", "double"),
    "long": ("double",),
}


def _encode_varint(value: int) -> bytes:
    # Signed variable-length integer: ZigZag, then seven bits per byte.
    rest = (value << 1) ^ (value >> 63)
    out = bytearray()
    while rest > 0x7F:
        out.append((rest & 0x7F) | 0x80)
        rest >>= 7
    out.append(rest)
    return bytes(out)


class _Reader:
    """Reads values from left to right."""

    def __init__(self, data: bytes) -> None:
        self.data = data
        self.position = 0

    def varint(self) -> int:
        result = 0
        shift = 0
        while True:
            byte = self.bytes(1)[0]
            result |= (byte & 0x7F) << shift
            if byte < 0x80:
                return (result >> 1) ^ -(result & 1)
            shift += 7

    def bytes(self, length: int) -> bytes:
        if length < 0 or self.position + length > len(self.data):
            raise ValueError("the data ends too early")
        start = self.position
        self.position += length
        return self.data[start : self.position]


def can_read(reader: Schema, writer: Schema) -> bool:
    """Can a program with schema `reader` read everything that was written with schema `writer`?"""
    if isinstance(writer, tuple):
        return all(can_read(reader, branch) for branch in writer)
    if isinstance(reader, tuple):
        return any(can_read(branch, writer) for branch in reader)
    if isinstance(reader, str) or isinstance(writer, str):
        return reader == writer or (
            isinstance(reader, str) and isinstance(writer, str) and reader in _WIDER.get(writer, ())
        )
    if reader.name != writer.name:
        return False
    if isinstance(reader, EnumSchema):
        return isinstance(writer, EnumSchema) and (
            reader.default is not None or all(symbol in reader.symbols for symbol in writer.symbols)
        )
    return isinstance(writer, RecordSchema) and all(
        can_read(field.type, written.type)
        if (
            written := next(
                (candidate for candidate in writer.fields if candidate.name == field.name),
                None,
            )
        )
        is not None
        else field.has_default
        for field in reader.fields
    )


def encode(schema: Schema, value: Value) -> bytes:
    """Writes only values. Names and types are not in the bytes."""
    if isinstance(schema, tuple):
        for branch, candidate in enumerate(schema):
            if _matches(candidate, value):
                return _encode_varint(branch) + encode(candidate, value)
        raise TypeError("the value fits no branch of the union")
    if not _matches(schema, value):
        raise TypeError(f"not a valid {_describe(schema)}")
    if isinstance(schema, EnumSchema):
        assert isinstance(value, str)
        return _encode_varint(schema.symbols.index(value))
    if isinstance(schema, RecordSchema):
        assert isinstance(value, dict)
        return b"".join(encode(field.type, value[field.name]) for field in schema.fields)
    if schema == "null":
        return b""
    if schema == "boolean":
        assert isinstance(value, bool)
        return bytes([1 if value else 0])
    if schema == "int" or schema == "long":
        assert isinstance(value, int) and not isinstance(value, bool)
        return _encode_varint(value)
    if schema == "double":
        assert isinstance(value, int | float) and not isinstance(value, bool)
        return struct.pack("<d", float(value))
    assert isinstance(value, str)
    text = value.encode()
    return _encode_varint(len(text)) + text


def decode(data: bytes, writer: Schema, reader: Schema | None = None) -> Value:
    """Reads bytes written with `writer` and returns the value in the shape of `reader`."""
    if reader is None:
        reader = writer
    if not can_read(reader, writer):
        raise TypeError("the reader schema cannot read this data")
    source = _Reader(data)
    value = _resolve(source, writer, reader)
    if source.position != len(data):
        raise ValueError("bytes are left over")
    return value


def _resolve(source: _Reader, writer: Schema, reader: Schema) -> Value:
    if isinstance(writer, tuple):
        branch = source.varint()
        if not 0 <= branch < len(writer):
            raise ValueError(f"union branch {branch} is out of range")
        return _resolve(source, writer[branch], reader)
    if isinstance(reader, tuple):
        wanted_branch = next(
            (candidate for candidate in reader if can_read(candidate, writer)), None
        )
        if wanted_branch is None:
            raise TypeError("the schemas do not match")
        return _resolve(source, writer, wanted_branch)
    if isinstance(writer, EnumSchema) and isinstance(reader, EnumSchema):
        index = source.varint()
        if not 0 <= index < len(writer.symbols):
            raise ValueError(f"enum symbol {index} is out of range")
        symbol = writer.symbols[index]
        if symbol in reader.symbols:
            return symbol
        if reader.default is None:
            raise TypeError("the schemas do not match")
        return reader.default
    if isinstance(writer, RecordSchema) and isinstance(reader, RecordSchema):
        return _resolve_record(source, writer, reader)
    if writer == "null":
        return None
    if writer == "boolean":
        return source.bytes(1)[0] == 1
    if writer == "int" or writer == "long":
        number = source.varint()
        return float(number) if reader == "double" else number
    if writer == "double":
        return float(struct.unpack("<d", source.bytes(8))[0])
    if writer == "string":
        return source.bytes(source.varint()).decode()
    raise TypeError("the schemas do not match")


def _resolve_record(source: _Reader, writer: RecordSchema, reader: RecordSchema) -> Value:
    found: dict[str, Value] = {}
    for written in writer.fields:
        wanted = next((field for field in reader.fields if field.name == written.name), None)
        # An unknown field must be read as well, because the next one starts behind it.
        value = _resolve(source, written.type, wanted.type if wanted is not None else written.type)
        if wanted is not None:
            found[wanted.name] = value
    result: dict[str, Value] = {}
    for field in reader.fields:
        if field.name in found:
            result[field.name] = found[field.name]
            continue
        default = field.default
        if isinstance(default, _NoDefault):
            raise TypeError("the schemas do not match")
        result[field.name] = default
    return result


def _matches(schema: Schema, value: Value) -> bool:
    if isinstance(schema, tuple):
        return any(_matches(branch, value) for branch in schema)
    if isinstance(schema, EnumSchema):
        return isinstance(value, str) and value in schema.symbols
    if isinstance(schema, RecordSchema):
        return isinstance(value, dict) and all(
            field.name in value and _matches(field.type, value[field.name])
            for field in schema.fields
        )
    if schema == "null":
        return value is None
    if schema == "boolean":
        return isinstance(value, bool)
    if schema == "int":
        return (
            isinstance(value, int)
            and not isinstance(value, bool)
            and -(2**31) <= value <= 2**31 - 1
        )
    if schema == "long":
        return (
            isinstance(value, int)
            and not isinstance(value, bool)
            and -(2**63) <= value <= 2**63 - 1
        )
    if schema == "double":
        return isinstance(value, int | float) and not isinstance(value, bool)
    return isinstance(value, str)


def _describe(schema: Schema) -> str:
    if isinstance(schema, RecordSchema):
        return f"record {schema.name}"
    if isinstance(schema, EnumSchema):
        return f"enum {schema.name}"
    return str(schema)
