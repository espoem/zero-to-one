#!/bin/sh
# Runs once, when the primary creates its data directory.
set -e
psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -c "CREATE ROLE replicator REPLICATION LOGIN PASSWORD 'replicator'"
echo 'host replication replicator all scram-sha-256' >> "$PGDATA/pg_hba.conf"
