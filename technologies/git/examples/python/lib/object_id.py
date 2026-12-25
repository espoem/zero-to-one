"""The id of a Git object (OBJECT_ID)."""

import hashlib
from collections.abc import Iterable
from typing import Literal, NamedTuple

ObjectType = Literal["blob", "tree", "commit", "tag"]
HashName = Literal["sha1", "sha256"]


class TreeEntry(NamedTuple):
    mode: str
    name: str
    id: str


def object_id(kind: ObjectType, content: bytes, hash_name: HashName = "sha1") -> str:
    """Hash the type, the length in bytes, a zero byte and the content."""
    return hashlib.new(hash_name, f"{kind} {len(content)}\0".encode() + content).hexdigest()


def tree_content(entries: Iterable[TreeEntry]) -> bytes:
    """Return the content of a tree. A folder is sorted as if its name ended with a slash."""

    def key(entry: TreeEntry) -> bytes:
        return (entry.name + ("/" if entry.mode == "40000" else "")).encode()

    return b"".join(
        f"{entry.mode} {entry.name}\0".encode() + bytes.fromhex(entry.id)
        for entry in sorted(entries, key=key)
    )
