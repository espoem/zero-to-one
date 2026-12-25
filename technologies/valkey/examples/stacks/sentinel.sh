#!/bin/sh
# One primary, two replicas and three Sentinels in one container. Real systems use one machine
# for each. Here all of them share the address 127.0.0.1, so that a client outside the container
# can use the addresses that Sentinel gives.
set -eu
cd /data

for port in 7101 7102 7103; do
  cat > "$port.conf" <<CONF
port $port
dir /data
dbfilename $port.rdb
pidfile /data/$port.pid
logfile /data/$port.log
daemonize yes
save ""
repl-diskless-sync-delay 0
CONF
  [ "$port" = 7101 ] || echo 'replicaof 127.0.0.1 7101' >> "$port.conf"
  valkey-server "$port.conf"
done

for port in 26379 26380 26381; do
  cat > "$port.conf" <<CONF
port $port
dir /data
daemonize yes
logfile /data/$port.log
sentinel monitor shop 127.0.0.1 7101 2
sentinel down-after-milliseconds shop 1000
sentinel failover-timeout shop 5000
CONF
  valkey-sentinel "$port.conf"
done

exec tail -F /data/26379.log
