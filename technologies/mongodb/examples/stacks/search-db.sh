#!/bin/sh
# One member of a replica set that sends search queries to the container `search`.
set -eu
mkdir -p /data/db
mongod --replSet rs0 --port 27200 --dbpath /data/db --bind_ip_all --wiredTigerCacheSizeGB 0.25 \
  --setParameter mongotHost=search:27028 \
  --setParameter searchIndexManagementHostAndPort=search:27028 \
  --setParameter skipAuthenticationToSearchIndexManagementServer=false \
  --setParameter useGrpcForSearch=true \
  --setParameter searchTLSMode=disabled \
  --fork --logpath /data/mongod.log > /dev/null
mongosh --quiet --port 27200 --eval '
  rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "search-db:27200" }] });
  while (!db.hello().isWritablePrimary) sleep(100);
  db.getSiblingDB("admin").createUser({
    user: "search", pwd: "only-for-tests", roles: ["searchCoordinator"],
  });'
touch /data/ready
exec tail -F /data/mongod.log > /dev/null
