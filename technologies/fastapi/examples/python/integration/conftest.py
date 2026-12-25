"""An empty database for each test file. Without a server, the tests are skipped."""

import os
from collections.abc import Iterator
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest
from alembic.config import Config

SERVER = os.environ.get("DATABASE_SERVER", "postgres:postgres@127.0.0.1:55434")


@pytest.fixture(scope="module")
def database() -> Iterator[str]:
    """The address of a new database, for SQLAlchemy."""
    name = f"test_{uuid4().hex}"
    try:
        admin = psycopg.connect(f"postgresql://{SERVER}/postgres", autocommit=True)
    except psycopg.OperationalError:
        pytest.skip("PostgreSQL is not running (see docker-compose.yml)")
    with admin:
        admin.execute(f"CREATE DATABASE {name}")
        try:
            yield f"postgresql+psycopg://{SERVER}/{name}"
        finally:
            admin.execute(f"DROP DATABASE {name} WITH (FORCE)")


def alembic_config(url: str) -> Config:
    config = Config(toml_file=Path(__file__).parent.parent / "pyproject.toml")
    config.attributes["url"] = url
    return config
