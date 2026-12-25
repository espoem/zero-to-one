from typing import Literal

from lib.avro_codec import Schema, can_read

type Compatibility = Literal[
    "NONE",
    "BACKWARD",
    "BACKWARD_TRANSITIVE",
    "FORWARD",
    "FORWARD_TRANSITIVE",
    "FULL",
    "FULL_TRANSITIVE",
]


class SchemaRegistry:
    """Stores the versions of each subject and refuses a version that breaks the chosen rule."""

    def __init__(self, compatibility: Compatibility = "BACKWARD") -> None:
        self._schemas: list[Schema] = []
        self._subjects: dict[str, list[int]] = {}
        self._compatibility = compatibility

    def register(self, subject: str, schema: Schema) -> int:
        """Returns the ID of the schema. The same schema has the same ID in every subject."""
        known = self._schemas.index(schema) + 1 if schema in self._schemas else 0
        versions = self._subjects.get(subject, [])
        if known in versions:
            return known
        if not self._accepts(schema, versions):
            raise ValueError("incompatible schema")
        if known:
            schema_id = known
        else:
            self._schemas.append(schema)
            schema_id = len(self._schemas)
        self._subjects[subject] = [*versions, schema_id]
        return schema_id

    def by_id(self, id: int) -> Schema:
        if not 1 <= id <= len(self._schemas):
            raise ValueError(f"unknown schema ID {id}")
        return self._schemas[id - 1]

    def versions(self, subject: str) -> list[Schema]:
        return [self.by_id(schema_id) for schema_id in self._subjects.get(subject, [])]

    def _accepts(self, schema: Schema, versions: list[int]) -> bool:
        parts = self._compatibility.split("_")
        mode = parts[0]
        compared = versions if len(parts) > 1 else versions[-1:]
        for schema_id in compared:
            other = self.by_id(schema_id)
            if mode in ("BACKWARD", "FULL") and not can_read(schema, other):
                return False
            if mode in ("FORWARD", "FULL") and not can_read(other, schema):
                return False
        return True


_PREFIX_BYTES = 5


def frame(schema_id: int, payload: bytes) -> bytes:
    """Puts the magic byte 0 and the schema ID in front of the payload."""
    return b"\x00" + schema_id.to_bytes(4, "big", signed=True) + payload


def unframe(message: bytes) -> tuple[int, bytes]:
    if len(message) < _PREFIX_BYTES or message[0] != 0:
        raise ValueError("the message has no schema ID")
    return int.from_bytes(message[1:_PREFIX_BYTES], "big", signed=True), message[_PREFIX_BYTES:]
