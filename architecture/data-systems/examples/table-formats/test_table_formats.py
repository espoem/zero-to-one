"""Two writers on real tables. Both formats commit optimistically and need no server here."""

from pathlib import Path

import pyarrow as pa
import pytest
from deltalake import DeltaTable, write_deltalake
from deltalake.exceptions import CommitFailedError
from pyiceberg.catalog.sql import SqlCatalog
from pyiceberg.exceptions import ValidationException


def rows(*pairs: tuple[int, str]) -> pa.Table:
    return pa.table({"id": [pair[0] for pair in pairs], "city": [pair[1] for pair in pairs]})


@pytest.fixture
def catalog(tmp_path: Path) -> SqlCatalog:
    catalog = SqlCatalog(
        "local", uri=f"sqlite:///{tmp_path}/catalog.db", warehouse=f"file://{tmp_path}/warehouse"
    )
    catalog.create_namespace("shop")
    table = catalog.create_table("shop.orders", schema=rows((1, "Brno")).schema)
    table.append(rows((1, "Brno"), (2, "Praha")))
    return catalog


def ids(catalog: SqlCatalog) -> list[int]:
    return sorted(catalog.load_table("shop.orders").scan().to_arrow()["id"].to_pylist())


def test_iceberg_repeats_an_append_that_lost_the_swap(catalog: SqlCatalog) -> None:
    first, second = catalog.load_table("shop.orders"), catalog.load_table("shop.orders")
    first.append(rows((3, "Plzen")))
    second.append(rows((4, "Zlin")))
    assert ids(catalog) == [1, 2, 3, 4]


def test_iceberg_refuses_an_overwrite_of_a_row_that_was_deleted(catalog: SqlCatalog) -> None:
    first, second = catalog.load_table("shop.orders"), catalog.load_table("shop.orders")
    first.delete("id = 1")
    with pytest.raises(ValidationException):
        second.overwrite(rows((1, "Ostrava")), overwrite_filter="id = 1")
    assert ids(catalog) == [2]


def test_iceberg_reads_an_old_snapshot_and_renames_without_a_rewrite(catalog: SqlCatalog) -> None:
    table = catalog.load_table("shop.orders")
    files = {task.file.file_path for task in table.scan().plan_files()}
    old = table.metadata.current_snapshot_id
    with table.update_schema() as update:
        update.rename_column("city", "town")
    table = catalog.load_table("shop.orders")
    assert {task.file.file_path for task in table.scan().plan_files()} == files
    assert table.scan().to_arrow()["town"].to_pylist() == ["Brno", "Praha"]
    assert [field.field_id for field in table.schema().fields] == [1, 2]
    table.delete("id = 1")
    assert table.scan(snapshot_id=old).to_arrow().num_rows == 2


def test_delta_refuses_an_update_of_a_row_that_was_deleted(tmp_path: Path) -> None:
    path = str(tmp_path / "orders")
    write_deltalake(path, rows((1, "Brno"), (2, "Praha")))
    first, second = DeltaTable(path), DeltaTable(path)
    first.delete("id = 1")
    with pytest.raises(CommitFailedError, match="concurrent"):
        second.update(predicate="id = 1", updates={"city": "'Ostrava'"})
    log = sorted(file.name for file in (tmp_path / "orders" / "_delta_log").glob("*.json"))
    assert log == [f"{version:020}.json" for version in (0, 1)]
