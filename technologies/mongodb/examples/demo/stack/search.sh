#!/bin/sh
# The search process. It shares the network of the database container.
set -eu
umask 077
printf only-for-the-demo > /tmp/password
cat > /tmp/search.yml <<'CONF'
syncSource:
  replicaSet:
    hostAndPort: ['127.0.0.1:27400', '127.0.0.1:27401', '127.0.0.1:27402']
    scramAuth:
      username: search
      passwordFile: /tmp/password
      authSource: admin
      tls: { enabled: false }
storage:
  dataPath: /tmp/search
server:
  grpc:
    address: '127.0.0.1:27028'
    tls: { mode: disabled }
healthCheck:
  address: '127.0.0.1:8080'
CONF
exec /mongot-community/mongot --config /tmp/search.yml --jvm-flags '-Xms256m -Xmx512m'
