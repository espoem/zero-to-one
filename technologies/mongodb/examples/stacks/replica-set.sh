#!/bin/sh
# Three members of a replica set in one container. Real systems use one machine for each.
# Here all of them share the address 127.0.0.1, so that a client outside the container can use the
# addresses that the set gives. The test commands let the tests break a connection on purpose; never
# turn them on in production.
set -eu

for port in 27017 27018 27019; do
  mkdir -p "/data/$port"
  mongod --replSet rs0 --port "$port" --dbpath "/data/$port" --bind_ip_all \
    --wiredTigerCacheSizeGB 0.25 \
    --setParameter enableTestCommands=1 \
    --fork --logpath "/data/$port.log" --pidfilepath "/data/$port.pid" > /dev/null
done

mongosh --quiet --eval '
  rs.initiate({
    _id: "rs0",
    members: [27017, 27018, 27019].map((port, _id) => ({
      _id, host: `127.0.0.1:${port}`, priority: port === 27017 ? 2 : 1,
    })),
    settings: { heartbeatIntervalMillis: 500, electionTimeoutMillis: 2000 },
  });
  while (!db.hello().isWritablePrimary) sleep(100);'
touch /data/ready
exec tail -F /data/27017.log > /dev/null
