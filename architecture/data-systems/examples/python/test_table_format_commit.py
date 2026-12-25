"""Tests for the optimistic commit of a table format (COMMIT_CHANGE)."""

from hypothesis import given
from hypothesis import strategies as st

from lib.table_format_commit import (
    FileChange,
    TableCatalog,
    TableVersion,
    apply_change,
    commit_change,
)


class RacingCatalog(TableCatalog):
    """Lets other writers commit between the read and the swap of the writer under test."""

    def __init__(self, *rivals: FileChange) -> None:
        super().__init__()
        self._rivals = list(rivals)

    def swap(self, expected_version: int, following: TableVersion) -> bool:
        if self._rivals:
            base = self.load()
            rival = apply_change(base, self._rivals.pop(0))
            assert rival is not None
            super().swap(base.version, rival)
        return super().swap(expected_version, following)


def append(*files: str) -> FileChange:
    return FileChange(add=files)


def test_reader_keeps_its_version_while_a_writer_commits() -> None:
    catalog = TableCatalog()
    commit_change(catalog, append("a"))
    seen = catalog.load()
    commit_change(catalog, FileChange(add=("b",), remove=("a",)))
    assert (seen.files, catalog.load().files) == (("a",), ("b",))


def test_rewrite_of_a_replaced_file_is_a_conflict() -> None:
    catalog = RacingCatalog(append("a"), FileChange(add=("a2",), remove=("a",)))
    assert commit_change(catalog, append("lost"), attempts=1) == "gave-up"
    assert catalog.load().files == ("a",)
    assert commit_change(catalog, FileChange(("compact",), ("a",))) == "conflict"
    assert catalog.load().files == ("a2",)


@given(st.integers(0, 6), st.integers(1, 8))
def test_acknowledged_append_stays_whatever_the_rivals_do(rivals: int, attempts: int) -> None:
    catalog = RacingCatalog(*(append(f"rival-{index}") for index in range(rivals)))
    result = commit_change(catalog, append("mine"), attempts)
    assert result == ("committed" if attempts > rivals else "gave-up")
    table = catalog.load()
    assert ("mine" in table.files) == (result == "committed")
    assert len(set(table.files)) == table.version
