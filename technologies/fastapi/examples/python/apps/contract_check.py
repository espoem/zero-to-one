"""Compares two OpenAPI documents and lists the changes that break clients.

    python -m apps.contract_check old.json new.json

It knows flat models with required fields, types and lists of allowed values.
"""

import json
import sys
from pathlib import Path
from typing import Any

from lib.contract import Field, Shape, problems


def shape(api: dict[str, Any], content: dict[str, Any]) -> Shape:
    """The fields of a JSON body. An empty shape means that there is none."""
    schema = content.get("content", {}).get("application/json", {}).get("schema", {})
    if "$ref" in schema:
        schema = api["components"]["schemas"][schema["$ref"].rpartition("/")[2]]
    required = schema.get("required", [])
    return {
        name: Field(name in required, frozenset(map(str, values(definition))))
        for name, definition in schema.get("properties", {}).items()
    }


def values(definition: dict[str, Any]) -> list[Any]:
    if "anyOf" in definition:
        return [value for option in definition["anyOf"] for value in values(option)]
    if "const" in definition:
        return [definition["const"]]
    if "enum" in definition:
        return list(definition["enum"])
    return [definition.get("$ref") or definition.get("type", "any")]


def compare(old: dict[str, Any], new: dict[str, Any]) -> list[str]:
    found = []
    for path, operations in old["paths"].items():
        for method, before in operations.items():
            name = f"{method.upper()} {path}"
            after = new["paths"].get(path, {}).get(method)
            if after is None:
                found.append(f"{name}: is gone")
                continue
            requests = [
                shape(api, op.get("requestBody", {})) for api, op in ((old, before), (new, after))
            ]
            found += [f"{name}: in the request, {text}" for text in problems(*requests)]
            for status, answer in before["responses"].items():
                if status.startswith("2"):
                    sent = shape(new, after["responses"].get(status, {}))
                    found += [
                        f"{name}: in the answer, {text}"
                        for text in problems(sent, shape(old, answer))
                    ]
    return found


if __name__ == "__main__":
    breaks = compare(*(json.loads(Path(name).read_text()) for name in sys.argv[1:3]))
    print("\n".join(breaks) or "No change breaks a client")
    sys.exit(bool(breaks))
