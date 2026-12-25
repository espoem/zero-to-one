"""Checks documents against the part of `$jsonSchema` that most collections need."""

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field, replace
from datetime import datetime

from lib.bson_format import INT32, Document, ObjectId, Value


@dataclass(frozen=True)
class Schema:
    """The rules for one value."""

    bson_type: tuple[str, ...] = ()
    enum: Sequence[Value] | None = None
    minimum: float | None = None
    required: Sequence[str] = ()
    properties: Mapping[str, Schema] = field(default_factory=dict)
    additional_properties: bool = True
    items: Schema | None = None
    max_items: int | None = None

    def closed(self) -> Schema:
        """The same rules, but unknown fields are forbidden."""
        return replace(self, additional_properties=False)


def _type_of(value: Value) -> str:
    match value:
        case None:
            return "null"
        case bool():
            return "bool"
        case int():
            return "int" if value in INT32 else "long"
        case float():
            return "double"
        case str():
            return "string"
        case datetime():
            return "date"
        case ObjectId():
            return "objectId"
        case list():
            return "array"
        case dict():
            return "object"


def check(value: Value, schema: Schema, path: str = "") -> list[str]:
    """Returns one message for each rule that the value breaks. An empty list means valid."""
    kind = _type_of(value)
    is_number = kind in ("int", "long", "double")
    allowed = schema.bson_type
    if allowed and kind not in allowed and not (is_number and "number" in allowed):
        return [f"{path or 'document'}: {kind} is not {' or '.join(allowed)}"]
    errors: list[str] = []
    if schema.enum is not None and value not in schema.enum:
        errors.append(f"{path}: not in the list")
    if schema.minimum is not None and isinstance(value, int | float) and value < schema.minimum:
        errors.append(f"{path}: below {schema.minimum}")
    if isinstance(value, list):
        if schema.max_items is not None and len(value) > schema.max_items:
            errors.append(f"{path}: more than {schema.max_items} items")
        if schema.items is not None:
            for i, item in enumerate(value):
                errors += check(item, schema.items, f"{path}.{i}")
    elif isinstance(value, dict):
        errors += _check_fields(value, schema, f"{path}." if path else "")
    return errors


def _check_fields(document: Document, schema: Schema, prefix: str) -> list[str]:
    errors = [f"{prefix}{name}: missing" for name in schema.required if name not in document]
    for name, value in document.items():
        # invariant: errors contains every broken rule of the fields before this one
        if name in schema.properties:
            errors += check(value, schema.properties[name], prefix + name)
        elif not schema.additional_properties:
            errors.append(f"{prefix}{name}: unknown field")
    return errors
