"""Runs the migrations. The address comes from the calling program or from DATABASE_URL."""

import os
import time

from alembic import context
from sqlalchemy import create_engine, pool, text

from apps.jobs import Job

LOCK = 7_261_004  # any fixed number, the same in all processes

url = context.config.attributes.get("url") or os.environ["DATABASE_URL"]
engine = create_engine(url, poolclass=pool.NullPool)
with engine.connect() as connection:
    # Only one process migrates. The others wait and then find nothing to do.
    # They ask again and again: a waiting `pg_advisory_lock` and `CREATE INDEX CONCURRENTLY`
    # would wait for each other.
    while not connection.scalar(text("SELECT pg_try_advisory_lock(:lock)"), {"lock": LOCK}):
        connection.rollback()
        time.sleep(0.2)
    # A migration that waits for a table must not stop everybody behind it.
    connection.execute(text("SET lock_timeout = '2s'"))
    connection.commit()

    context.configure(
        connection=connection, target_metadata=Job.metadata, transaction_per_migration=True
    )
    with context.begin_transaction():
        context.run_migrations()
engine.dispose()
