#!/bin/sh
# Three members of a replica set in one container. Real systems use one machine for each.
set -eu
for port in 27400 27401 27402; do
  mkdir -p "/data/$port"
  mongod --replSet shop --port "$port" --dbpath "/data/$port" --bind_ip_all \
    --wiredTigerCacheSizeGB 0.25 \
    --setParameter mongotHost=127.0.0.1:27028 \
    --setParameter searchIndexManagementHostAndPort=127.0.0.1:27028 \
    --setParameter skipAuthenticationToSearchIndexManagementServer=false \
    --setParameter useGrpcForSearch=true \
    --setParameter searchTLSMode=disabled \
    --fork --logpath "/data/$port.log" --pidfilepath "/data/$port.pid" > /dev/null
done
mongosh --quiet --port 27400 --eval '
  rs.initiate({
    _id: "shop",
    // The first member is preferred, because the next line waits until it is the primary.
    members: [27400, 27401, 27402].map((port, _id) => ({
      _id, host: `127.0.0.1:${port}`, priority: port === 27400 ? 2 : 1,
    })),
    settings: { heartbeatIntervalMillis: 500, electionTimeoutMillis: 2000 },
  });
  while (!db.hello().isWritablePrimary) sleep(100);
  db.getSiblingDB("admin").createUser({
    user: "search", pwd: "only-for-the-demo", roles: ["searchCoordinator"],
  });'
touch /data/ready
exec tail -F /data/27400.log > /dev/null
