# Valkey Cheatsheet

Valkey 9.2. The commands work in `valkey-cli`; a version in brackets says since when.

## Look around

| Task                       | Command                                                             |
| -------------------------- | ------------------------------------------------------------------- |
| Version                    | `INFO server`, field `valkey_version`                               |
| List keys without blocking | `SCAN 0 MATCH user:* COUNT 100`, repeat with the cursor             |
| Type, time to live         | `TYPE key`, `TTL key`                                               |
| Settings                   | `CONFIG GET maxmemory*`; description: `CONFIG INFO maxmemory` (9.2) |
| Help for a command         | `COMMAND DOCS set`                                                  |
| Slow commands              | `COMMANDLOG GET 10 SLOW` (8.1)                                      |
| Large replies              | `COMMANDLOG GET 10 LARGE-REPLY` (8.1)                               |
| Switch to RESP3            | `HELLO 3`                                                           |

## Types

| Type | Commands | Limit of the packed form |
| --- | --- | --- |
| String | `SET k v EX 60 NX`, `SET k v IFEQ old` (8.1), `INCRBY`, `MSETEX` (9.1) | — |
| Hash | `HSET`, `HGET`, `HINCRBY`, `HGETDEL` (9.1) | 512 fields, 64 bytes |
| List | `LPUSH`, `RPOP`, `BLPOP`, `LMOVE` | about 8 KB |
| Set | `SADD`, `SISMEMBER`, `SINTERCARD … LIMIT` | 128 members, 64 bytes; 512 whole numbers |
| Sorted set | `ZADD`, `ZRANGE … REV`, `ZRANGE … BYSCORE`, `ZRANK` | 128 members, 64 bytes |
| Path hash (9.2) | `PHSET`, `PHGET`, `PHPREFIXES … COUNT 1`, `PHPATHSCAN` | — |
| HyperLogLog | `PFADD`, `PFCOUNT`, `PFMERGE` | — |
| Bitmap | `SETBIT`, `BITCOUNT`, `BITOP` | — |
| Geo index | `GEOADD`, `GEOSEARCH` | as sorted set |

Form of a value: `OBJECT ENCODING key`. Size: `MEMORY USAGE key`.

## Expiry and memory

| Task                          | Command or setting                                               |
| ----------------------------- | ---------------------------------------------------------------- |
| Expire a key                  | `SET k v EX 60`, `EXPIRE k 60 GT`, `PERSIST k`                   |
| Change a value, keep its time | `SET k v KEEPTTL`                                                |
| Expire one field (9.0)        | `HSETEX k EX 60 FIELDS 1 f v`, `HEXPIRE k 60 FIELDS 1 f`, `HTTL` |
| Time left                     | `TTL k`: −1 no expiry time, −2 no key                            |
| Limit the memory              | `maxmemory 6gb`, 60–75 % of the machine                          |
| Cache only                    | `maxmemory-policy allkeys-lru` or `allkeys-lfu`                  |
| Locks, queues, counters       | `maxmemory-policy noeviction`                                    |
| Large keys                    | `valkey-cli --bigkeys`, `--memkeys`                              |
| Fragmentation                 | `used_memory_rss` − `used_memory`; `CONFIG SET activedefrag yes` |
| Limit the clients             | `maxmemory-clients 5%`                                           |

## Caching

| Task | Command |
| --- | --- |
| Take a lease | `SET k lease:ID NX PX 5000` |
| Store only with the lease (8.1) | `SET k value IFEQ lease:ID EX 60` |
| Give the lease back (9.0) | `DELIFEQ k lease:ID` |
| After a change in the database | commit, then `DEL k` |
| Messages about changed keys | `CLIENT TRACKING ON`, or `ON BCAST PREFIX user:` |
| Hot keys (9.2) | `CONFIG SET hotkeys-top-k 10`, `HOTKEYS GET` |
| Hit ratio | `keyspace_hits` / (`keyspace_hits` + `keyspace_misses`) in `INFO stats` |

## Transactions, scripts, functions

| Task | Command |
| --- | --- |
| Several writes together | `MULTI`, commands, `EXEC` |
| Only if a key did not change | `WATCH k`, read, `MULTI`, …, `EXEC` (null: repeat) |
| Only if a value is still the same (9.2) | `EXEC IFEQ k value`, also `IFNE`, `NX`, `XX` |
| Script | `EVAL "…" 1 key arg`, `EVALSHA`, `EVAL_RO` |
| Load a library | `cat lib.lua \| valkey-cli -x FUNCTION LOAD REPLACE` |
| Call a function | `FCALL name 1 key arg`, `FCALL_RO` for `no-writes` |
| Stop a long script | `SCRIPT KILL`, `FUNCTION KILL`, only before its first write |

## Messages

| Task | Command |
| --- | --- |
| Hint to all listeners | `PUBLISH channel text`, `SPUBLISH` in a cluster |
| Take from a list, keep a copy | `BLMOVE jobs working RIGHT LEFT 5` |
| Create a group | `XGROUP CREATE s g $ MKSTREAM` |
| Add | `XADD s * field value` |
| Read new entries | `XREADGROUP GROUP g me COUNT 10 BLOCK 5000 STREAMS s >` |
| Take over old ones | `XAUTOCLAIM s g me 60000 0-0 COUNT 10` |
| Confirm, delete when all groups are done (9.2) | `XACKDEL s g ACKED IDS 1 id` |
| Waiting and in work | `XINFO GROUPS s`: `lag`, `pending` |
| Attempts per entry | `XPENDING s g - + 10` |

## Locks, limits, idempotency

| Task | Command |
| --- | --- |
| Take a lock | `SET lock me NX PX 30000` |
| Extend it | `SET lock me IFEQ me PX 30000` (8.1) |
| Release it | `DELIFEQ lock me` (9.0) |
| 100 requests per minute | `INCREX limit:ada EX 60 ENX UBOUND 100` (9.2), refused if the second number is 0 |
| Claim an idempotency key or read its answer | `SET k in-work NX GET PX 30000` |
| Store the answer | `SET k answer IFEQ in-work EX 86400` |

## JSON, Bloom filters, search (bundle)

| Task | Command |
| --- | --- |
| Write a document, change one place | `JSON.SET k $ '{…}'`, `JSON.NUMINCRBY k $.stock -1` |
| Read several places | `JSON.GET k $.a $.b` |
| Filter for 20,000 items with 1 % errors | `BF.RESERVE f 0.01 20000`, `BF.ADD`, `BF.EXISTS` |
| Create an index | `FT.CREATE i ON JSON PREFIX 1 p: SCHEMA $.name AS name TEXT …` |
| Is it complete? | `FT.INFO i`: `backfill_in_progress` 0 |
| Words, tags, numbers | `FT.SEARCH i 'rain @category:{shoes} @price:[0 70]'` |
| Five nearest vectors | `FT.SEARCH i '*=>[KNN 5 @v $q]' PARAMS 2 q <bytes> DIALECT 2` |
| Words and vectors | `FT.HYBRID i SEARCH "rain" VSIM @v $q PARAMS 2 q <bytes>` |

## Persistence

| Task | Command or setting |
| --- | --- |
| Snapshot now | `BGSAVE`, then compare `LASTSAVE` |
| Pure cache | `save ""`, `appendonly no` |
| Turn on the log on a running server | `CONFIG SET appendonly yes`, wait, `CONFIG REWRITE` |
| Shorten the log | `BGREWRITEAOF` |
| Is this write on the disk? | `WAITAOF 1 0 1000`: `[1, 0]` |
| Snapshot without `fork()` (9.2) | `forkless-infrastructure-enabled yes`, `forkless-policy prefer-forkless` |
| State | `INFO persistence`: `rdb_last_bgsave_status`, `aof_last_write_status` |

## Replication and Sentinel

| Task                             | Command or setting                                   |
| -------------------------------- | ---------------------------------------------------- |
| Copy from a server, stop copying | `REPLICAOF host port`, `REPLICAOF NO ONE`            |
| Has a replica got my write?      | `WAIT 1 100`                                         |
| Refuse writes without a replica  | `min-replicas-to-write 1`, `min-replicas-max-lag 10` |
| State and lag                    | `INFO replication`, `sync_full` in `INFO stats`      |
| Address of the primary           | `SENTINEL GET-PRIMARY-ADDR-BY-NAME shop`             |
| Are there enough Sentinels?      | `SENTINEL CKQUORUM shop`                             |
| Planned switch (9.0)             | `SENTINEL FAILOVER shop COORDINATED`                 |

## Cluster

| Task                           | Command                                                |
| ------------------------------ | ------------------------------------------------------ |
| Slot of a key                  | `CLUSTER KEYSLOT key`                                  |
| Keep keys together             | Same part in braces: `{user:42}:cart`                  |
| Follow `MOVED` in the terminal | `valkey-cli -c`                                        |
| Check and overview             | `valkey-cli --cluster check host:port`, `CLUSTER INFO` |
| Move slots (9.0)               | `CLUSTER MIGRATESLOTS SLOTSRANGE 0 99 NODE id`         |
| Read all keys (9.1)            | `CLUSTERSCAN 0`, then with the returned cursor         |
| Busiest slots                  | `CLUSTER SLOT-STATS ORDERBY CPU-USEC LIMIT 5`          |

## Operations and security

| Task | Command |
| --- | --- |
| New role and user | `ACL SETROLE reader ~app:* +@read`, `ACL SETUSER shop on >password role=reader` |
| Test a right | `ACL DRYRUN shop GET app:1` |
| Refused commands | `ACL LOG` |
| Keep users after a restart | `ACL SAVE` with `aclfile`, otherwise `CONFIG REWRITE` |
| Slow commands, large replies | `COMMANDLOG GET 10 slow`, `COMMANDLOG GET 10 large-reply` |
| Breaks of the server | `CONFIG SET latency-monitor-threshold 100`, `LATENCY LATEST` |
| Hot keys (9.2) | `CONFIG SET hotkeys-top-k 10`, `HOTKEYS GET` |
| Real version | `INFO server`, field `valkey_version` |
