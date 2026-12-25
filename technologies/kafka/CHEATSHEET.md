# Apache Kafka Cheatsheet

Kafka 4.4. The tools are in `/opt/kafka/bin` in the official image. Every command also needs `--bootstrap-server host:port`.

## Commands

| Task | Command |
| --- | --- |
| Create a topic | `kafka-topics.sh --create --topic orders --partitions 6 --replication-factor 3` |
| Describe a topic | `kafka-topics.sh --describe --topic orders` |
| Add partitions (moves keys) | `kafka-topics.sh --alter --topic orders --partitions 12` |
| Write records with keys | `kafka-console-producer.sh --topic orders --reader-property parse.key=true --reader-property key.separator=:` |
| Read from the start | `kafka-console-consumer.sh --topic orders --from-beginning --formatter-property print.key=true` |
| Show lag | `kafka-consumer-groups.sh --describe --group billing` |
| Show all settings of a topic | `kafka-configs.sh --describe --entity-type topics --entity-name orders --all` |
| Change a setting | `kafka-configs.sh --alter --entity-type topics --entity-name orders --add-config retention.ms=3600000` |
| Read a log file (no bootstrap server) | `kafka-dump-log.sh --files 00000000000000000000.log --print-data-log` |

## Storage defaults

| Topic setting | Default | Remember |
| --- | --- | --- |
| `segment.bytes` | 1 GiB | At least 1 MiB since 4.0 |
| `segment.ms` | 7 days | Checked when a record arrives |
| `retention.ms` | 7 days | Counts from the newest record in the segment |
| `retention.bytes` | unlimited | For each partition |
| `cleanup.policy` | `delete` | `compact` needs a key in every record |
| `delete.retention.ms` | 1 day | Longest safe delay for a consumer of a compacted topic |
| `min.cleanable.dirty.ratio` | 0.5 | Lower means cleaner log and more disk work |
| `max.message.bytes` | about 1 MiB | For a batch, after compression |

## Producer defaults by client

| Behaviour | Java | librdkafka | `@platformatic/kafka` |
| --- | --- | --- | --- |
| Confirmation | `acks=all` | `acks=all` | `acks: 1` |
| Idempotence | on | off | off |
| Waiting time | 5 ms | 5 ms | 0 |
| Partition for a key | murmur2 | CRC-32 | murmur2, unsigned |
| Setting for Java-compatible keys | — | `partitioner=murmur2_random` | `compatibilityPartitioner` |

## Consumer defaults (Java)

| Setting                | Default   | Remember                                |
| ---------------------- | --------- | --------------------------------------- |
| `enable.auto.commit`   | `true`    | Covers different records in each client |
| `auto.offset.reset`    | `latest`  | A new group skips existing records      |
| `group.protocol`       | `classic` | `consumer` turns on KIP-848             |
| `session.timeout.ms`   | 45 s      | Dead process or network                 |
| `max.poll.interval.ms` | 5 min     | Slow or stuck code                      |
| `max.poll.records`     | 500       | Does not change network traffic         |

Move a stopped group: `kafka-consumer-groups.sh --group billing --topic orders --reset-offsets --to-earliest --dry-run`, then `--execute`.

## Replication defaults

| Setting | Default | Use for data you cannot lose |
| --- | --- | --- |
| `default.replication.factor` | 1 | 3 |
| `min.insync.replicas` | 1 | 2 |
| `unclean.leader.election.enable` | `false` | `false` |
| `broker.session.timeout.ms` | 9 s | Time without a leader after a crash is at least this long |
| `replica.lag.time.max.ms` | 30 s | A slow follower leaves the ISR after this time |

Find problems: `kafka-topics.sh --describe --under-replicated-partitions` and `kafka-metadata-quorum.sh describe --status`.

## Transactions

| Setting | Default | Remember |
| --- | --- | --- |
| `transactional.id` | none | Stable for each instance, unique among live ones |
| `transaction.timeout.ms` | 60 s; `@platformatic/kafka` 5 s (`timeout`) | An abandoned transaction blocks readers this long |
| `isolation.level` | Java `read_uncommitted`; librdkafka and `@platformatic/kafka` `read_committed` | Set it in every consumer |

Find an open transaction: `kafka-transactions.sh --bootstrap-server localhost:9092 list`.

## Share groups (settings of the group, not of the client)

| Setting                             | Default  | Remember                                   |
| ----------------------------------- | -------- | ------------------------------------------ |
| `share.auto.offset.reset`           | `latest` | Set it before the first start              |
| `share.record.lock.duration.ms`     | 30 s     | Renew before it ends                       |
| `share.delivery.count.limit`        | 5        | Then the record is archived                |
| `errors.deadletterqueue.topic.name` | none     | Without it, failed records vanish silently |

Look at a group: `kafka-share-groups.sh --bootstrap-server localhost:9092 --describe --group converters`.

## Schemas

| Rule                 | Compared with  | Update first |
| -------------------- | -------------- | ------------ |
| `BACKWARD` (default) | latest version | consumers    |
| `FORWARD`            | latest version | producers    |
| `FULL`               | latest version | any order    |
| `…_TRANSITIVE`       | all versions   | as above     |

Message: byte 0 is `0`, bytes 1–4 are the schema ID, then the data. Set `auto.register.schemas=false` in production.

## Kafka Connect

| Task | Request to `:8083` |
| --- | --- |
| Create or update | `PUT /connectors/<name>/config` |
| State of connector and tasks | `GET /connectors/<name>/status` |
| Restart failed tasks | `POST /connectors/<name>/restart?includeTasks=true&onlyFailed=true` |
| Replay a connector | `PUT …/stop`, `DELETE …/offsets`, `PUT …/resume` |

Log held back by each slot in PostgreSQL:

```sql
SELECT slot_name, active, pg_size_pretty(pg_wal_lsn_diff(pg_current_wal_lsn(), restart_lsn))
FROM pg_replication_slots;
```

## Kafka Streams

| Setting | Default | Remember |
| --- | --- | --- |
| `processing.guarantee` | `at_least_once` | A crash can count records twice; use `exactly_once_v2` for sums |
| `commit.interval.ms` | 30 s, or 100 ms with exactly once | Results become visible for `read_committed` after the commit |
| `num.standby.replicas` | 0 | With `group.protocol=streams` it is the group setting `streams.num.standby.replicas` |
| `state.dir` | Temporary directory | Set a permanent one |
| `windowstore.changelog.additional.retention.ms` | 1 day | Raise it before you process old data again |
| `ensure.explicit.internal.resource.naming` | `false` | Switch it on; works only if the builder gets the configuration through `TopologyConfig` |
| `group.protocol` | `classic` | `streams` is ready for production since 4.2 |

A window is closed when stream time ≥ end + grace period. Stream time moves only with new records.

## Security

| Setting | Default | Note |
| --- | --- | --- |
| `authorizer.class.name` | none | Without it every user may do everything |
| `super.users` | none | Separated by semicolons |
| `allow.everyone.if.no.acl.found` | `false` | `true` applies only to resources without any rule |
| `ssl.client.auth` | `none` | Use `required`, not `requested` |
| `connections.max.reauth.ms` | 0 | 0 means that an open connection never logs in again |
| `ssl.endpoint.identification.algorithm` | `https` | Do not empty it |

| Task | Command |
| --- | --- |
| Create a user | `kafka-configs.sh --alter --entity-type users --entity-name anna --add-config 'SCRAM-SHA-512=[password=…]'` |
| Allow a producer | `kafka-acls.sh --add --allow-principal User:orders --operation Write --topic orders` |
| Allow a consumer | `kafka-acls.sh --add --allow-principal User:orders --operation Read --topic orders --group billing` |
| Show the rules of a topic | `kafka-acls.sh --list --topic orders --resource-pattern-type match` |

A Deny always wins. Producer: `Write` topic. Consumer: `Read` topic and `Read` group. Transactions: also `Write` transactional ID.

## Operations

| Task | Command (add `--bootstrap-server`) |
| --- | --- |
| Show a setting and its source | `kafka-configs.sh --describe --all --entity-type brokers --entity-name 1` |
| Change it on all brokers | `kafka-configs.sh --alter --entity-type brokers --entity-default --add-config log.cleaner.threads=2` |
| Limit a user, on each broker | `kafka-configs.sh --alter --entity-type users --entity-name reports --add-config consumer_byte_rate=10485760` |
| May the next broker stop? | `kafka-topics.sh --describe --under-replicated-partitions` prints nothing |
| Partitions that block a restart | `kafka-topics.sh --describe --at-min-isr-partitions` |
| Finish an upgrade | `kafka-features.sh upgrade --release-version 4.4 --dry-run`, then without `--dry-run` |

Order of values: this broker, all brokers, file, default. Order of quotas: a rule with a user beats every rule with only a client ID.

## Size and distance

| Task | Setting or command |
| --- | --- |
| Keep old segments remotely | topic: `remote.storage.enable=true` and `local.retention.ms=86400000` |
| Spread replicas over zones | broker: `broker.rack=zone-a` |
| Read from a near replica | broker: `replica.selector.class=…RackAwareReplicaSelector`, consumer: `client.rack=zone-a` |
| Copy to another cluster | `connect-mirror-maker.sh mirror.properties`, near the target |
| Move partitions | `kafka-reassign-partitions.sh --execute --throttle …`, then `--verify` |

Disk space = average × time × replicas. Network out = peak × (replicas − 1 + reading groups). Use 60 % and add one broker.

## Testing and measuring

| Task | How |
| --- | --- |
| Test without a broker | `MockProducer`, `MockConsumer("earliest")`, `TopologyTestDriver` |
| Prove that a record is missing | Read to the end offset; do not sleep |
| Find the highest speed | `kafka-producer-perf-test.sh --throughput -1` |
| Measure delays | The same tool with `--throughput` set to the expected speed |

## Rules to remember

- A retry topic lets later events of a key overtake. Let them wait, or use versions.
- A consumer that builds a view must not also cause effects outside.
- Tiered storage frees no disk without `local.retention.ms`.
- After a move to a mirror a group repeats records; it does not continue exactly.

- Judge a group by movement and by the age of the oldest waiting record, not by the number of records.
- Between the new program and the new features you can go back; after `upgrade` you usually cannot.

- Remove the access rules before the user; open connections check only the rules.
- End every prefix in a rule with a dot, such as `payments.`.

- A connector can be `RUNNING` while its task has failed. Monitor the tasks.
- Deleting a connector does not delete its replication slot.

- Give every new field and every enum a default.

- Share groups give no order. Use them for independent jobs only.

- Exactly once ends at the border of the cluster.
- After an abort, go back to the committed offset; the consumer does not do it by itself.

- `acks=all` waits for all replicas in sync, not for the minimum.
- Keep `min.insync.replicas` one below the replication factor.

- Order holds inside one partition only.
- Lag is the log end offset minus the committed offset.
- `min.insync.replicas` cannot exceed the number of replicas; the broker lowers it silently.
- Idempotence covers retries of one producer session, not a restarted program.
- After a send timeout the result is unknown.
- Process first, then commit, and make repetition harmless.
- With parallel work, commit only up to the first unfinished record.
