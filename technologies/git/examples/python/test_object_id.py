"""Tests for the id of a Git object. The expected ids come from Git itself."""

import subprocess

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.object_id import TreeEntry, object_id, tree_content


@settings(max_examples=15, deadline=None)
@given(st.binary(max_size=200))
def test_blob_has_the_id_that_git_computes(content: bytes) -> None:
    result = subprocess.run(
        ["git", "hash-object", "--stdin"], input=content, cwd="/", check=True, capture_output=True
    )
    assert object_id("blob", content) == result.stdout.decode().strip()


def test_empty_tree_has_its_known_id() -> None:
    assert object_id("tree", tree_content([])) == "4b825dc642cb6eb9a060e54bf8d69288fbee4904"


def test_folder_is_sorted_as_if_it_ended_with_a_slash() -> None:
    blob = object_id("blob", b"")
    content = tree_content([TreeEntry("40000", "lib", blob), TreeEntry("100644", "lib.txt", blob)])
    assert content.index(b"lib.txt") < content.index(b"40000 lib\0")
