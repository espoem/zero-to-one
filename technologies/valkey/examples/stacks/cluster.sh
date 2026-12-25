#!/bin/sh
# Three primaries with one replica each in one container. Real systems use one machine for each.
# Here all of them share the address 127.0.0.1, so that a client outside the container can use the
# addresses that the cluster gives.
set -eu
cd /data

nodes=''
for port in 7201 7202 7203 7204 7205 7206; do
  cat > "$port.conf" <<CONF
port $port
dir /data
dbfilename $port.rdb
pidfile /data/$port.pid
logfile /data/$port.log
daemonize yes
save ""
repl-diskless-sync-delay 0
cluster-enabled yes
cluster-config-file $port.nodes
cluster-node-timeout 2000
cluster-databases 4
CONF
  valkey-server "$port.conf"
  nodes="$nodes 127.0.0.1:$port"
done

until valkey-cli -p 7206 ping > /dev/null 2>&1; do sleep 0.1; done
# shellcheck disable=SC2086
valkey-cli --cluster create $nodes --cluster-replicas 1 --cluster-yes
touch /data/ready
exec tail -F /data/7201.log
