"""Binary tagged-field schema evolution codec (architecture/data-systems Module 10)."""

from __future__ import annotations

import struct
from dataclasses import dataclass, field
from typing import Any, Literal

_MISSING: Any = object()

FieldType = Literal["int", "string"]


@dataclass(frozen=True)
class FieldDefinition:
    tag: int
    name: str
    type: FieldType
    required: bool
    default_value: Any = _MISSING


@dataclass
class Schema:
    version: int
    fields: list[FieldDefinition] = field(default_factory=list)


class BinarySchemaSerializer:
    """Tag-framed record encoder/decoder supporting backward and forward compatibility."""

    @staticmethod
    def encode_record(data: dict[str, Any], schema: Schema) -> bytes:
        chunks: list[bytes] = []

        for field_def in schema.fields:
            if field_def.name in data:
                value = data[field_def.name]
                if field_def.type == "int":
                    type_code = 1
                    payload = struct.pack("<i", int(value))
                else:
                    type_code = 2
                    payload = str(value).encode("utf-8")
                if len(payload) > 0xFFFF:
                    raise ValueError(
                        f"Serialization failed: field {field_def.name} payload exceeds 65535 bytes"
                    )
                header = bytes((field_def.tag & 0xFF, type_code)) + struct.pack("<H", len(payload))
                chunks.append(header)
                chunks.append(payload)
            elif field_def.required and field_def.default_value is _MISSING:
                raise ValueError(f"Serialization failed: missing required field {field_def.name}")

        return b"".join(chunks)

    @staticmethod
    def decode_record(data: bytes, reader_schema: Schema) -> dict[str, Any]:
        parsed_fields: dict[int, Any] = {}
        offset = 0

        while offset < len(data):
            if offset + 4 > len(data):
                raise ValueError("Deserialization failed: truncated field header")
            tag = data[offset]
            type_code = data[offset + 1]
            length = int(struct.unpack_from("<H", data, offset + 2)[0])
            offset += 4
            if offset + length > len(data):
                raise ValueError("Deserialization failed: truncated field payload")
            payload = data[offset : offset + length]
            offset += length

            if type_code == 1:
                if len(payload) < 4:
                    raise ValueError("Deserialization failed: truncated int payload")
                value: Any = int(struct.unpack_from("<i", payload, 0)[0])
            else:
                value = payload.decode("utf-8", errors="replace")
            parsed_fields[tag] = value

        result: dict[str, Any] = {}
        for field_def in reader_schema.fields:
            if field_def.tag in parsed_fields:
                result[field_def.name] = parsed_fields[field_def.tag]
            elif field_def.default_value is not _MISSING:
                result[field_def.name] = field_def.default_value
            elif field_def.required:
                raise ValueError(
                    f"Deserialization failed: missing required field "
                    f"{field_def.name} (tag {field_def.tag})"
                )
        return result
