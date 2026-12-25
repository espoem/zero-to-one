#!/bin/sh
# Two shards with one member each, and a router. The first shard also holds the configuration.
# Real systems give each shard three members on three machines.
# Resharding normally takes at least five minutes on purpose. The parameter turns this off for tests.
set -eu

start() {
  mkdir -p "/data/$2"
  mongod "$1" --replSet "$3" --port "$2" --dbpath "/data/$2" --bind_ip_all \
    --wiredTigerCacheSizeGB 0.25 \
    --setParameter reshardingMinimumOperationDurationMillis=0 --fork --logpath "/data/$2.log" > /dev/null
  mongosh --quiet --port "$2" --eval "
    rs.initiate({ _id: '$3', $4 members: [{ _id: 0, host: '127.0.0.1:$2' }] });
    while (!db.hello().isWritablePrimary) sleep(100);"
}
start --configsvr 27101 shard0 'configsvr: true,'
start --shardsvr 27102 shard1 ''
mongos --configdb shard0/127.0.0.1:27101 --port 27100 --bind_ip_all --fork --logpath /data/mongos.log > /dev/null
mongosh --quiet --port 27100 --eval '
  db.adminCommand({ transitionFromDedicatedConfigServer: 1 });
  sh.addShard("shard1/127.0.0.1:27102");'
touch /data/ready
exec tail -F /data/mongos.log > /dev/null
