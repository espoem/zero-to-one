#!/bin/sh
# The search process. It follows the changes of the database and builds its own indexes.
set -eu
umask 077
printf only-for-tests > /tmp/password
cat > /tmp/search.yml <<'CONF'
syncSource:
  replicaSet:
    hostAndPort: 'search-db:27200'
    scramAuth:
      username: search
      passwordFile: /tmp/password
      authSource: admin
      tls: { enabled: false }
storage:
  dataPath: /tmp/search
server:
  grpc:
    address: '0.0.0.0:27028'
    tls: { mode: disabled }
healthCheck:
  address: '0.0.0.0:8080'
CONF
exec /mongot-community/mongot --config /tmp/search.yml --jvm-flags '-Xms256m -Xmx512m'
