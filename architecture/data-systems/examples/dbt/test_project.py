"""Runs the dbt project in a temporary copy. The first run downloads the DuckDB driver of dbt."""

import os
import shutil
import subprocess
from pathlib import Path

import duckdb
import pytest

HERE = Path(__file__).parent
pytestmark = pytest.mark.skipif(shutil.which("dbt") is None, reason="dbt is not installed")


class Project:
    def __init__(self, root: Path) -> None:
        self.root = root
        for name in ("models", "seeds", "snapshots"):
            shutil.copytree(HERE / name, root / name)
        for name in ("dbt_project.yml", "profiles.yml"):
            shutil.copy(HERE / name, root / name)

    def build(self, *options: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            ["dbt", "build", "--profiles-dir", ".", *options],
            cwd=self.root,
            env={**os.environ, "DO_NOT_TRACK": "1"},
            capture_output=True,
            text=True,
            timeout=120,
        )

    def build_ok(self, *options: str) -> None:
        result = self.build(*options)
        assert result.returncode == 0, result.stdout + result.stderr

    def add(self, seed: str, *lines: str) -> None:
        with (self.root / "seeds" / seed).open("a") as file:
            file.writelines(f"{line}\n" for line in lines)

    def replace(self, path: str, old: str, new: str) -> None:
        file = self.root / path
        text = file.read_text()
        assert old in text
        file.write_text(text.replace(old, new))

    def query(self, sql: str) -> list[tuple[object, ...]]:
        with duckdb.connect(str(self.root / "shop.duckdb"), read_only=True) as connection:
            return connection.execute(sql).fetchall()


@pytest.fixture
def project(tmp_path: Path) -> Project:
    return Project(tmp_path)


REVENUE = "select city, revenue from revenue_by_city order by city"


def test_an_old_order_keeps_the_city_of_its_day_after_the_customer_moves(project: Project) -> None:
    project.build_ok()
    project.replace("seeds/raw_customers.csv", "1,Brno,2026-01-01", "1,Plzen,2026-01-08")
    project.add("raw_orders.csv", "3,1,2026-01-08,30")
    project.build_ok()
    assert project.query(REVENUE) == [("Brno", 100), ("Plzen", 30), ("Praha", 50)]


def test_an_order_later_than_the_window_is_missed_until_a_full_refresh(project: Project) -> None:
    project.add("raw_orders.csv", "3,1,2026-01-20,1")
    project.build_ok()
    project.add("raw_orders.csv", "4,1,2026-01-18,2", "5,1,2026-01-10,4")
    project.build_ok()
    orders = "select order_id from fct_orders order by order_id"
    assert project.query(orders) == [(1,), (2,), (3,), (4,)]
    project.build_ok("--full-refresh")
    assert project.query(orders) == [(1,), (2,), (3,), (4,), (5,)]


def test_a_full_refresh_keeps_the_history_of_a_snapshot(project: Project) -> None:
    project.build_ok()
    project.replace("seeds/raw_customers.csv", "1,Brno,2026-01-01", "1,Plzen,2026-01-08")
    project.build_ok("--full-refresh")
    cities = "select city from customers_history where id = 1 order by dbt_valid_from"
    assert project.query(cities) == [("Brno",), ("Plzen",)]


def test_a_change_of_type_breaks_the_contract_and_keeps_the_old_table(project: Project) -> None:
    project.build_ok()
    project.replace("models/revenue_by_city.sql", "as integer)", "as varchar)")
    result = project.build()
    assert result.returncode != 0
    assert "contract" in (result.stdout + result.stderr).lower()
    assert project.query(REVENUE) == [("Brno", 100), ("Praha", 50)]


def test_the_unit_test_finds_a_join_that_ignores_the_history(project: Project) -> None:
    project.replace(
        "models/revenue_by_city.sql", "orders.ordered_on >= customers.dbt_valid_from", "true"
    )
    result = project.build("--select", "+revenue_by_city")
    assert result.returncode != 0
    assert "an_order_counts_for_the_city_of_that_day" in result.stdout + result.stderr
