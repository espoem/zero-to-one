# Module 12 — Operations

A cluster that works today must also work next month. Traffic grows, one team sends too much, a disk fills, and a new version comes out three times a year. Operating Kafka means noticing such things early and changing a running cluster without an outage.

**After this module you can:**

- find out where the value of a setting comes from, and change it without a restart;
- keep passwords and machine-specific values out of the settings file;
- stop one client from slowing down all others;
- choose the few metrics that deserve an alert, and say what to do first for each;
- tell a harmless lag from a dangerous one;
- restart and upgrade a cluster while clients write;
- go from a symptom to its cause in fixed steps.

**You need:** [Module 04](04-consumers-groups-offsets-and-rebalancing.md) for lag and [Module 05](05-replication-in-sync-replicas-and-kraft.md) for replicas in sync.

---

## 1. Try it

The example starts one broker in an unusual state: the program is version 4.4, but the cluster still behaves like 4.3. This is the middle of an upgrade, and section 7 finishes it.

```bash
docker compose -f docker-compose.operations.yml up -d --wait
npm run test:operations
```

Every command in this module needs the address of a broker, which we leave out to keep the text short. A whole command looks like this:

```bash
docker exec -e KAFKA_HEAP_OPTS=-Xmx128m zto-kafka-operations \
  /opt/kafka/bin/kafka-configs.sh --bootstrap-server localhost:9097 \
  --describe --all --entity-type brokers --entity-name 1
```

For `kafka-features.sh` and `kafka-metadata-quorum.sh` the address must stand before the word `describe` or `upgrade`.

The tests have already finished the upgrade and changed some settings. For a fresh start, or when you are done, remove everything with `docker compose -f docker-compose.operations.yml down -v`.

---

## 2. Settings and where they come from

A broker setting can have a value in four places. The first one in this list wins:

| Place | Name in the output | Changed with | Restart needed |
| --- | --- | --- | :-: |
| This broker, dynamic | `DYNAMIC_BROKER_CONFIG` | `kafka-configs.sh --alter --entity-type brokers --entity-name 1` | no |
| All brokers, dynamic | `DYNAMIC_DEFAULT_BROKER_CONFIG` | `kafka-configs.sh --alter --entity-type brokers --entity-default` | no |
| File of the broker | `STATIC_BROKER_CONFIG` | `server.properties` | yes |
| Built into Kafka | `DEFAULT_CONFIG` | — | — |

Settings of a topic have one more place above these: the topic itself. Dynamic values live in the metadata log, so they survive a restart, and they beat the file.

Ask the broker instead of reading the file:

```console
$ kafka-configs.sh --alter --entity-type brokers --entity-default --add-config log.cleaner.threads=2
$ kafka-configs.sh --alter --entity-type brokers --entity-name 1 --add-config log.cleaner.threads=3
$ kafka-configs.sh --describe --all --entity-type brokers --entity-name 1 | grep log.cleaner.threads
  log.cleaner.threads=3 sensitive=false synonyms={DYNAMIC_BROKER_CONFIG:log.cleaner.threads=3,
    DYNAMIC_DEFAULT_BROKER_CONFIG:log.cleaner.threads=2, DEFAULT_CONFIG:log.cleaner.threads=1}
```

The list `synonyms` shows every place that has a value, in order of strength. If you delete the first value with `--delete-config log.cleaner.threads`, the second one holds.

Not every setting can change while the broker runs. The [configuration reference](https://kafka.apache.org/44/configuration/broker-configs/) gives an update mode for each:

| Update mode | Meaning | Examples |
| --- | --- | --- |
| `read-only` | Only in the file, with a restart | `num.partitions`, `log.dirs`, `quota.window.num` |
| `per-broker` | Dynamic, only for a named broker, not with `--entity-default` | `ssl.keystore.location`, `listeners` |
| `cluster-wide` | Dynamic, meant to be the same everywhere; a value for one broker is for trials | `num.io.threads`, `log.retention.ms`, `message.max.bytes` |

The broker refuses the wrong kind: `Cannot update these configs dynamically: [num.partitions]`.

**From a program** you do the same with the Admin API. Use `incrementalAlterConfigs`, which changes only the settings you name. The older `alterConfigs` replaces the whole set: every dynamic setting that you do not send disappears. The Java client no longer has it since 4.0. An empty broker name means all brokers. `@platformatic/kafka` 2.24 cannot send an empty name; use `kafka-configs.sh` with `--entity-default` for that.

**Keep changes in Git.** A dynamic change made at night by hand is invisible in your files. Store the wanted settings in a repository, apply them with a script, and compare them regularly with `--describe`.

---

## 3. Values from outside the file

Passwords should not stand in `server.properties`, and some values differ on each machine. A **configuration provider** fetches a value when the program starts:

```properties
config.providers=env,file
config.providers.env.class=org.apache.kafka.common.config.provider.EnvVarConfigProvider
config.providers.env.param.allowlist.pattern=^ZTO_.*
config.providers.file.class=org.apache.kafka.common.config.provider.FileConfigProvider
config.providers.file.param.allowed.paths=/mnt/settings
num.network.threads=${env:ZTO_NETWORK_THREADS}
log.retention.hours=${file:/mnt/settings/shared.properties:retention.hours}
```

The first line gives each provider a short name. The word before the colon in a placeholder is this name. `DirectoryConfigProvider` would need its own entry, for example `dir`.

| Provider | Placeholder | Reads | Limit it with |
| --- | --- | --- | --- |
| `EnvVarConfigProvider` | `${env:NAME}` | an environment variable | `allowlist.pattern` |
| `FileConfigProvider` | `${file:/path/file:key}` | one key of a properties file | `allowed.paths` |
| `DirectoryConfigProvider` | `${dir:/path:file}` | a whole file, as Kubernetes mounts secrets | `allowed.paths` |

Always set the limit. Without it, whoever may write a configuration can read every file or every environment variable of the process. This matters most in Kafka Connect, where users send configurations over HTTP.

The same placeholders work in Java clients, in Kafka Streams and in Connect. Other clients, such as `librdkafka`, do not know them; use the means of your language there.

**The providers of the file do not work in a dynamic change.** For a value that you set with `kafka-configs.sh` the broker uses only providers that are themselves set dynamically. Our live test sends `num.io.threads=${env:ZTO_NETWORK_THREADS}`, and the broker refuses it, because the text is not a number. For a password as a dynamic setting remember [Module 11, § 7](11-security.md#7-secrets-in-settings): it lies readable in the metadata log.

---

## 4. Quotas: one client must not stop the others

A program with an error reads the same topic from the start again and again. It uses the network of the broker, and all other clients become slow. A **quota** limits a client before that happens.

By default there are no quotas. There are three kinds that you will use:

| Quota | Unit | Protects |
| --- | --- | --- |
| `producer_byte_rate`, `consumer_byte_rate` | bytes per second | network and disk |
| `request_percentage` | percent of the time of one thread | processor time; helps against many small requests |
| `connection_creation_rate` for an IP address | new connections per second | against programs that connect again and again |

The whole broker has `(num.io.threads + num.network.threads) × 100` percent, so (8 + 3) × 100 = 1,100 with the defaults. A quota of 200 means the time of two threads.

```bash
kafka-configs.sh --alter --entity-type users --entity-name reports --add-config consumer_byte_rate=10485760
kafka-configs.sh --alter --entity-type clients --entity-default --add-config request_percentage=200
kafka-configs.sh --alter --entity-type ips --entity-name 192.0.2.7 --add-config connection_creation_rate=5
```

**A quota holds on each broker separately.** A limit of 10 MB/s in a cluster of six brokers allows up to 60 MB/s in total. In return the brokers do not have to agree with each other. **All connections that a rule puts together share it:** with the first command above, all programs of the user `reports` have 10 MB/s together on each broker, whatever their client IDs.

### Which quota applies

You can set a quota for a user, for a client ID, or for both. The user comes from the login ([Module 11](11-security.md#1-the-three-checks)). The client writes its own client ID, so it can write any name. Use quotas for users if you want protection; quotas for client IDs only help honest teams.

In the pseudocode `default` stands for the rule made with `--entity-default`. It gives each name its own limit. The sign `–` means that the rule does not mention this part, so all its values share one limit. To combine both parts, name both: `--entity-type users --entity-name anna --entity-type clients --entity-default`.

<!-- algorithm: FIND-QUOTA lib=../examples/lib/12-quota-lookup.ts#quotaFor -->

```text
FIND-QUOTA(rules, user, client)
1   levels ← (user, client), (user, default), (user, –),
2             (default, client), (default, default), (default, –),
3             (–, client), (–, default)
4   for each level in levels
5       // invariant: no rule matches a level before this one
6       if rules has a rule for exactly this level then return that rule
7   return no limit
```

For each kind of quota only one rule holds. Rules are not added together, and the smallest does not win. A generous quota for `anna` therefore switches off a strict quota for the client ID `report` when Anna runs it.

**Optimizations:** the broker keeps the rules in a hash table, so a level costs one lookup instead of a pass over all rules; the price is some memory for each rule. It also remembers which kinds of quota exist and skips the other levels.

### What happens above the limit

This is the course for byte rates and `request_percentage`. The broker counts in samples of one second. `quota.window.num=11` sets how long they count; one more sample can be kept in memory. If the average is above the quota, it computes how long the client must be silent to bring the average back. For `request_percentage` the delay is never longer than one sample, one second with the defaults. It answers at once and tells the client the delay. Then it stops reading from this connection until the delay has passed.

<!-- algorithm: THROTTLE-DELAY lib=../examples/lib/12-quota-meter.ts#QuotaMeter -->

```text
THROTTLE-DELAY(samples, quota, bytes, now)
1   if there is no sample or the newest is at least one second old then start a new sample
2   add bytes to the newest sample
3   remove samples without a request in the last 11 seconds
4   window ← time since the start of the oldest sample, plus the whole seconds missing to 10
5   rate ← sum of all samples / window
6   if rate ≤ quota then return 0
7   // invariant: after a silence of the returned length, rate over the longer window = quota
8   return (rate − quota) / quota × window
```

**Optimizations:** samples need constant memory for each client instead of a list of requests; the price is accuracy, because a whole sample disappears at once. Counting at least ten seconds allows a client to start with a short burst.

The [implementation](../examples/lib/12-quota-meter.ts) (ports: [Python](../examples/python/lib/quota_meter.py), [Scala](../examples/scala/lib/QuotaMeter.scala); lookup: [TypeScript](../examples/lib/12-quota-lookup.ts), [Python](../examples/python/lib/quota_lookup.py), [Scala](../examples/scala/lib/QuotaLookup.scala)) gives the same delays as the classes of Kafka 4.4 for random requests. The Scala tests compare them.

This is how it looks for the client. The producer has a quota of 10,000 bytes per second and sends as fast as it can:

```console
WARN [Producer clientId=slow] Connection to node 1 is throttled for 9193 ms until timestamp …
300 records sent, 12.565971 records/sec (0.01 MB/sec), 8909.71 ms avg latency, 22843.00 ms max latency
producer-metrics:produce-throttle-time-max:{client-id=slow}    : 9193.000
```

There is no error, only waiting. If the wait is longer than `delivery.timeout.ms` (two minutes), sending fails with a timeout, and nothing in that error mentions a quota. So look at the throttle time whenever a client is slow without a reason.

**How to choose the numbers.** Measure for two weeks first. Set a default for everyone at several times the normal traffic, so that it stops only accidents. Give the known large users their own, higher values. The sum of all quotas may exceed what the broker can do, because not everyone sends at once.

---

## 5. What to watch

Brokers, controllers and Java clients publish their metrics through JMX, the management interface of Java. It is closed for remote access by default. Our example opens it without a password, only inside the container. In production most teams run an exporter inside the broker process, which offers the metrics to Prometheus over HTTP, and never open JMX to the network.

### Alerts for the cluster

A broker publishes thousands of values. Wake somebody only for these. Every full name in this section exists in a running 4.4 server; the live test checks it. Names that start with `kafka.controller` come from controllers, the others from brokers. Our example is both at once; with separate controllers you must collect from both.

| Metric | Healthy | Meaning, and what to do first |
| --- | --- | --- |
| `kafka.controller:type=KafkaController,name=ActiveControllerCount` | 1 in the sum over all controllers | 0: nobody can change metadata. Check the controllers and the network between them |
| `kafka.controller:type=KafkaController,name=OfflinePartitionsCount` | 0 | Partitions without a leader; they are down. Find the brokers that hold their replicas and start them |
| `kafka.server:type=ReplicaManager,name=UnderMinIsrPartitionCount` | 0 | Writes with `acks=all` fail now. Find the missing broker |
| `kafka.server:type=ReplicaManager,name=UnderReplicatedPartitions` | 0 | One more failure can stop writes. Expected during a restart; alert if it lasts |
| `kafka.log:type=LogManager,name=OfflineLogDirectoryCount` | 0 | A disk failed or is full. Free space or replace it |
| `kafka.controller:type=ControllerStats,name=UncleanLeaderElectionsPerSec` | does not rise | Records may be lost. Find out which topics allow this |
| `kafka.controller:type=KafkaController,name=FencedBrokerCount` | 0 | A registered broker is not in service. Read its log |
| `kafka.controller:type=KafkaController,name=MetadataErrorCount` | does not rise | A controller could not process metadata. The value counts since the start. Stop all changes and read the log |

Add two alerts from outside Kafka: free space on the disks, and the end dates of the certificates. A full disk takes all its partitions offline, and if it is the only one, the broker stops.

### Is the broker busy?

The two idle values go from 0 to 1, although their names say percent.

| Metric | Watch for |
| --- | --- |
| `kafka.server:type=KafkaRequestHandlerPool,name=RequestHandlerAvgIdlePercent` | below 0.3: the threads that do the work have little reserve |
| `kafka.network:type=SocketServer,name=NetworkProcessorAvgIdlePercent` | below 0.3: the network threads have little reserve, often because of TLS |
| `kafka.network:type=RequestChannel,name=RequestQueueSize` | grows: requests arrive faster than they are done |

If a request is slow, its parts tell you where. `kafka.network:type=RequestMetrics,name=TotalTimeMs` has values for each kind of request, for example `request=Produce` or `request=FetchConsumer`. The average is the sum of the averages of these parts; percentiles do not add up:

```mermaid
flowchart LR
    Q["RequestQueueTimeMs<br>waits for a free thread"] --> L["LocalTimeMs<br>work on the leader, disk"]
    L --> R["RemoteTimeMs<br>waits for followers or new records"]
    R --> P["ResponseQueueTimeMs<br>waits for a network thread"]
    P --> S["ResponseSendTimeMs<br>sends the answer"]
```

| Largest part | Likely cause |
| --- | --- |
| Request queue | Too few or blocked I/O threads; often the disk is the real cause |
| Local | Slow disk, or old data that is no longer in memory |
| Remote, for produce requests | A slow follower, with `acks=all` |
| Remote, for fetch requests | Usually nothing wrong: the broker waits for new records, up to `fetch.max.wait.ms` |
| Response queue | Too few network threads |
| Response send | Slow network or a slow client |

### Metrics of your application

The broker cannot see whether your program does its work. These values come from the Java client, and they disappear when the program dies. You find them under `kafka.producer` and `kafka.consumer`:

| Client | Metric | What it tells |
| --- | --- | --- |
| Producer | `record-error-rate` | Records that were given up. This is data loss if the program ignores the error |
| Producer | `record-retry-rate` | Something is unstable, but nothing is lost yet |
| Producer | `buffer-available-bytes`, `bufferpool-wait-time-ns-total` | The program writes faster than Kafka accepts. The free memory falls first; when the waiting time grows, `send()` already blocks |
| Producer | `request-latency-avg`, `record-queue-time-avg` | Whether time goes to the broker or to waiting in the client |
| Producer | `produce-throttle-time-max` | A quota slows the client down |
| Consumer | `fetch-throttle-time-max` | The same for reading |
| Consumer | `records-lag-max` | Distance between the reading position and the end of the log |
| Consumer | `poll-idle-ratio-avg` | Near 0: all time goes to your own code. Near 1: the consumer waits for records |
| Consumer | `last-poll-seconds-ago` | Grows: your code is stuck in one batch |
| Consumer | `rebalance-rate-per-hour`, `failed-rebalance-rate-per-hour` | An unstable group |

Other clients have other names. `librdkafka` calls your function with a JSON document regularly, if you set `statistics.interval.ms`; for a client without metrics measure send time and errors in your own code.

---

## 6. Lag

[Module 04, § 8](04-consumers-groups-offsets-and-rebalancing.md#8-lag-and-moving-a-group) shows how to read the lag. In operations the question is when to act.

**Measure it from outside.** `records-lag-max` comes from the consumer itself. A dead consumer reports nothing, and a graph without a line looks calm. It also counts from the reading position and not from the last commit. A separate program that asks the broker for committed offsets and log ends sees both cases.

**Do not alert on a number of records.** For one topic 50,000 records are a second, for another a week. Two other questions work for every topic.

_Does the group move?_ Compare the measurements of the last minutes for each partition. The first row that fits is the answer:

| What you see | State | Do |
| --- | --- | --- |
| Lag reached 0 at least once | ok | nothing |
| The committed offset does not move, although records wait | stuck | read the log of the consumer; often one record cannot be processed |
| Lag grows with each measurement | behind | add consumers, up to the number of partitions, or make the work faster |
| Anything else, for example a lag that goes up and down | ok | nothing |

_How old is the oldest waiting record?_ This is the lag as time, and a promise such as "invoices go out within five minutes" is about time. The first waiting record was written when the log ended exactly at the committed offset. So write down three numbers every few seconds: the time `at`, the committed offset and the end of the log. Then find the two neighbours between which the log passed the committed offset, and assume that it grew evenly between them:

<!-- algorithm: LAG-IN-TIME lib=../examples/lib/12-lag.ts#lagInTime -->

```text
LAG-IN-TIME(samples)
1   last ← the newest sample; if there is none then return unknown
2   if last.committed ≥ last.end then return 0
3   for each pair (older, newer) of neighbours in samples, from the newest
4       // invariant: every sample after newer has an end above last.committed
5       if older.end ≤ last.committed < newer.end then
6           share ← (last.committed − older.end) / (newer.end − older.end)
7           return last.at − (older.at + share × (newer.at − older.at))
8   return unknown
```

**Optimizations:** the search starts at the newest pair, so it is short when the lag is small. Samples of offsets cost a few numbers for each partition. Reading the timestamp of the waiting record itself would be exact, but it costs a fetch for each partition and trusts the clock of the producer.

The code is in [12-lag.ts](../examples/lib/12-lag.ts) (ports: [Python](../examples/python/lib/lag.py), [Scala](../examples/scala/lib/Lag.scala)).

**The lag has a hard limit:** the retention time. When the oldest waiting record is older than that, the broker may delete it unread. A limit by size (`retention.bytes`) can do so earlier. Alert at a third of the retention time at the latest.

**How long does it take to catch up?** Divide the lag by the difference between the two speeds. A group reads 1,500 records per second, 1,000 arrive, and 1,800,000 wait: 1,800,000 / 500 = 3,600 seconds, one hour. With 1,050 records per second it would be ten hours. Plan reserve in the speed of consumers.

---

## 7. Restarts and upgrades

### One broker at a time

A broker that receives a normal stop signal hands its leaderships to others and writes its logs to disk. After the start it must copy what it missed. Only then is it in sync again.

The common mistake is to go on as soon as the process runs. It runs, but its copy is old, and the next stop takes away the second replica. Wait until `UnderReplicatedPartitions` is 0 on all brokers and `OfflinePartitionsCount` is 0 on the controller.

<!-- algorithm: NEXT-BROKER lib=../examples/lib/12-rolling-restart.ts#RollingRestart -->

```text
NEXT-BROKER(brokers, partitions)
1   for each broker that was not restarted yet
2       if every partition with a replica on broker has all replicas in sync and more than its minimum then
3           // invariant: after the stop, every partition still has its minimum in sync
4           return broker
5   return none; wait, or finish if all are done
```

**Optimizations:** brokers without common partitions may stop together, which shortens the restart of a large cluster. The price is less reserve: a crash during the restart then hits more partitions. The rule asks for all replicas, although the minimum would be enough for writing, so that one crash during the restart does no harm. Restart one at a time if you are not in a hurry.

The [implementation](../examples/lib/12-rolling-restart.ts) (ports: [Python](../examples/python/lib/rolling_restart.py), [Scala](../examples/scala/lib/RollingRestart.scala)) is checked with a [model](../examples/tla/12-rolling-restart.tla.ts) that tries every order of steps.

A partition whose minimum equals its number of replicas blocks this for ever. No broker with such a partition can stop without refusing writes. Find such topics before the maintenance day with `kafka-topics.sh --describe --at-min-isr-partitions`.

After the round some brokers lead few partitions. Kafka moves the leadership back by itself within about five minutes (`auto.leader.rebalance.enable`). `kafka-leader-election.sh --election-type preferred --all-topic-partitions` does it at once.

**Separate controllers** follow the same rule: one at a time, and before the next one `kafka-metadata-quorum.sh describe --replication` must show no lag. Three controllers work with two, but not with one.

### An upgrade has two halves

First you replace the program, then you switch on the new behaviour.

```mermaid
flowchart LR
    A["4.3 program<br>4.3 features"] -->|"restart all servers one by one"| B["4.4 program<br>4.3 features"]
    B -->|"kafka-features.sh upgrade"| C["4.4 program<br>4.4 features"]
    B -->|"put the old program back"| A
```

All brokers and all controllers must run the new program before the second half. Between the halves you can still return. Stay there for some days and watch the metrics. The second half has no way back:

```console
$ kafka-features.sh describe
Feature: metadata.version   SupportedMinVersion: 3.3-IV3   SupportedMaxVersion: 4.4-IV2   FinalizedVersionLevel: 4.3-IV0   …
$ kafka-features.sh upgrade --release-version 4.4
metadata.version was upgraded to 33.
share.version was upgraded to 2.
kraft.version was upgraded to 1.
…
$ kafka-features.sh downgrade --release-version 4.3
Could not downgrade metadata.version to 30. … Refusing to perform the requested downgrade because it might
delete metadata information.
```

The numbers 33 and 30 are the internal levels of `4.4-IV2` and `4.3-IV0`. A downgrade is possible only if no version in between changed the format of the metadata, and 4.4 did. The option `--unsafe` does not help: `Unsafe metadata downgrade is not supported in this version.`

One command switches on all features of the release. In our example it also changed `share.version`, which brings the dead-letter queue for share groups, and `kraft.version`, which allows adding and removing controllers in a running cluster. Look first with `--dry-run`.

Until you finalize, new functions are missing although the program is new. A rule for an address range such as `192.168.0.0/24` ([Module 11, § 5](11-security.md#5-what-may-you-do)) gives `UNSUPPORTED_VERSION` before that.

**Before the upgrade** read the page [Upgrading](https://kafka.apache.org/44/getting-started/upgrade/) for every version on the way. Check three things:

- The way: 4.4 accepts clusters from 3.3 in KRaft mode. An older cluster, or one with ZooKeeper, first goes to 3.9 and there to KRaft.
- The clients: brokers since 4.0 refuse clients older than 2.1.
- The settings: compare yours with the notes of the release. The broker log warns at the start about names that it does not know.

Clients and brokers from 2.1 on work with each other in both directions; new functions need both. So clients and brokers need not be upgraded on the same day.

---

## 8. From symptom to cause

Go from the outside to the inside. Change one thing at a time, and write down what you saw.

```mermaid
flowchart TD
    S["Something is wrong"] --> A{"Any alert from section 5?"}
    A -->|"yes"| B["Repair the cluster first"]
    A -->|"no"| C{"All clients or one?"}
    C -->|"all"| D["Broker load and the parts of the request time"]
    C -->|"one"| E{"Is it throttled?"}
    E -->|"yes"| F["Quota: section 4"]
    E -->|"no"| G["Log, settings and metrics of the client"]
```

| Symptom | First command or metric | Frequent causes |
| --- | --- | --- |
| Producer: `NOT_ENOUGH_REPLICAS` | `kafka-topics.sh --describe --under-min-isr-partitions` | Too few replicas are in sync: several brokers are down, or one is down and the minimum equals the number of replicas |
| Producer: timeout after two minutes | throttle time, then broker load | Quota, overloaded broker, wrong advertised address |
| Producer: `MESSAGE_TOO_LARGE` or `RecordTooLargeException` | `max.message.bytes` of the topic, `max.request.size` of the client | Limits that do not match |
| Consumer gets nothing | `kafka-consumer-groups.sh --describe --group …` | More consumers than partitions, position at the end, an open transaction ([Module 06](06-transactions-and-exactly-once-processing.md)) |
| Group rebalances again and again | client log, `rebalance-rate-per-hour` | Work takes longer than `max.poll.interval.ms` ([Module 04, § 6](04-consumers-groups-offsets-and-rebalancing.md#6-staying-in-the-group)) |
| ISR shrinks and grows | `kafka.server:type=ReplicaManager,name=IsrShrinksPerSec` | Slow disk, long pauses of the Java garbage collection, network |
| Disk fills | `kafka-log-dirs.sh --describe` | One topic without a limit by size, retention longer than planned ([Module 02, § 5](02-storage-segments-indexes-retention-and-compaction.md#5-retention-deleting-old-segments)) |
| Changes to topics hang | `kafka-metadata-quorum.sh describe --status` | No controller leader |
| Connection works, then fails with another address | advertised listeners in the output of `kafka-cluster.sh api-versions` | [Module 01, § 4](01-event-log-first-cluster-and-tools.md#4-start-a-cluster) |

Do not restart brokers as the first step. A restart deletes the traces and takes away a replica while the cluster is already weak.

You can raise the detail of the log of a running broker, and lower it again afterwards:

```bash
kafka-configs.sh --alter --entity-type broker-loggers --entity-name 1 --add-config kafka.request.logger=DEBUG
```

---

## 9. Then vs now

|  | Before | Now |
| --- | --- | --- |
| Finishing an upgrade | `inter.broker.protocol.version` in the file and a second round of restarts (ZooKeeper clusters, up to 3.9) | `kafka-features.sh upgrade`, without a restart |
| Changing settings by program | `alterConfigs` replaces all dynamic values | `incrementalAlterConfigs`, since 2.3 |
| Broker ID | `broker.id` | `node.id`; the old name is deprecated since 4.4 and goes away in 5.0 |
| Versions that a broker speaks | `kafka-broker-api-versions.sh` | `kafka-cluster.sh api-versions`; the old tool is deprecated since 4.4 |
| Metrics about groups | `kafka.coordinator.group:type=GroupMetadataManager,name=NumGroups` | `kafka.server:type=group-coordinator-metrics`; the old names are deprecated since 4.4 |
| Requests of the controller to brokers | Metrics under `ControllerChannelManager` | Brokers fetch the metadata themselves in KRaft, so these metrics do not exist, although the 4.4 page on monitoring still lists them |

**Pitfall:** a dashboard from the ZooKeeper time shows no error for a metric that no longer exists. It shows an empty graph, and the alert on it never fires. After an upgrade check that every alert still receives data.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The quota that was six times too high**

- **Naive assumption / failure mode:** The network team allows a reporting tool 60 MB/s, and the operator sets `consumer_byte_rate` to 60 MB/s on a cluster with six brokers.
- **Mechanism and observable signal:** Each broker counts for itself, so the tool reads up to 360 MB/s; its throttle time stays 0 while the link between the data centres is full.
- **Production practice and trade-off:** Divide the wanted total by the number of brokers that lead its partitions, here 10 MB/s each. If the partitions are spread unevenly, the tool gets less than 60 MB/s in total.

**Case 2: The script that did not wait**

- **Naive assumption / failure mode:** An upgrade script restarts six brokers and waits after each one until its port answers.
- **Mechanism and observable signal:** The port opens before the broker has copied the records it missed; the next stop leaves partitions with one replica in sync, and producers with `acks=all` get `NOT_ENOUGH_REPLICAS` for minutes.
- **Production practice and trade-off:** Wait until no partition is under-replicated in the whole cluster, and stop with an alarm if this takes too long. A round then takes hours instead of minutes on brokers with much traffic.

**Case 3: No lag, because nobody was there**

- **Naive assumption / failure mode:** The alert uses `records-lag-max` from the consumers of the invoicing service and fires above 10,000.
- **Mechanism and observable signal:** All instances crash at the start after a release; the metric has no value at all, the alert stays silent, and the committed offset does not move for a weekend.
- **Production practice and trade-off:** Measure offsets from outside the consumers, alert on a group that is stuck and on the age of the oldest waiting record, and treat missing data as an alarm. This needs one more program that must be watched itself.

---

## Expert and Niche Boundary Cases

- **Waiting as told is not enough — Trigger:** a client with a quota sends single requests that are larger than ten seconds of its quota. **Observable signal:** the average traffic stays well above the quota, although every delay was served. **Blast radius:** plans that count on the quota as an exact limit. **Decision/containment rule:** treat quotas as protection, not as billing, and keep single requests small compared with ten seconds of the quota (`max.request.size`, `fetch.max.bytes`). Proof: [`../examples/12-operations.test.ts`](../examples/12-operations.test.ts) › `"with large requests a client stays above its quota although it waits"` — with a quota of 1,000 the average stays above 1,300 bytes per second.
- **A generous rule switches off a strict one — Trigger:** a strict quota for a client ID, and later a higher quota for one user. **Observable signal:** the client ID is no longer held to its strict limit when this user runs it. **Blast radius:** all client IDs that this user starts. **Decision/containment rule:** decide for one kind of quota, preferably users, and use the pair of both only for exceptions. Proof: [`../examples/12-operations.test.ts`](../examples/12-operations.test.ts) › `"the most exact quota wins, and a user beats a client ID"` — the rule for `anna` wins against the smaller one for `report`.
- **A small lag hides a dead partition — Trigger:** one record that cannot be processed, in a partition with little traffic. **Observable signal:** the total lag is tiny beside the other partitions, but one committed offset never changes. **Blast radius:** all keys of this partition, until retention deletes their records unread. **Decision/containment rule:** judge every partition by its movement and give bad records a way out ([Module 04](04-consumers-groups-offsets-and-rebalancing.md)). Proof: [`../examples/12-operations.test.ts`](../examples/12-operations.test.ts) › `"a small lag that does not move is worse than a large one that shrinks"` — a lag of 3 counts as `stuck`, one of 32,000 as `ok`.
- **One topic stops the maintenance — Trigger:** a topic with two replicas and `min.insync.replicas=2`. **Observable signal:** nothing until the first restart, then `NOT_ENOUGH_REPLICAS` for this topic. **Blast radius:** its producers with `acks=all`, at every restart of either broker. **Decision/containment rule:** refuse such topics when they are created; before maintenance list the partitions at their minimum. Proof: [`../examples/12-operations.test.ts`](../examples/12-operations.test.ts) › `"a partition without a spare replica blocks the restart"` — broker 2 holds such a partition and may not stop, broker 1 holds none and may.

---

## Continuity

- **Previous module:** [Module 11: Security](11-security.md)
- **Next module:** [Module 13: Tiered storage, several data centres and capacity](13-tiered-storage-replication-and-capacity.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 12 of the ordered route.
- **Cross-track ownership:** pending owning-module gap: the repository has no track yet that owns monitoring systems such as Prometheus. This module covers only what Kafka itself publishes.

Sources: Kafka 4.4 documentation on [quotas](https://kafka.apache.org/44/design/design/#quotas), [monitoring](https://kafka.apache.org/44/operations/monitoring/), [broker settings](https://kafka.apache.org/44/configuration/broker-configs/), [configuration providers](https://kafka.apache.org/44/configuration/configuration-providers/), [basic operations](https://kafka.apache.org/44/operations/basic-kafka-operations/) and [upgrading](https://kafka.apache.org/44/getting-started/upgrade/), the source code of the 4.4.0 quota manager, and our own measurements on a 4.4.0 broker.

---

## Interview Drill

<details><summary>1. A setting has one value in server.properties, but the broker behaves differently. Why?</summary>

A dynamic value beats the file, first the one for this broker, then the one for all brokers. `kafka-configs.sh --describe --all` for this broker shows all values with their source. For a setting of a topic, look at the topic too. Perhaps the file was also changed without a restart. See [§ 2](#2-settings-and-where-they-come-from).
</details>

<details><summary>2. How do you keep a password out of the settings file?</summary>

With a configuration provider that reads it from a file, a directory or the environment at the start. Limit the provider to the necessary paths or names. Do not set the password as a dynamic value, because it would lie in the metadata log. See [§ 3](#3-values-from-outside-the-file).
</details>

<details><summary>3. What does a client notice when it exceeds its quota?</summary>

No error. The broker answers, names the delay in the answer, and stops reading from the connection for this time. Latency rises, the throttle time metric is above zero, and after a long time the producer may report a timeout. See [§ 4](#4-quotas-one-client-must-not-stop-the-others).
</details>

<details><summary>4. A user quota of 10 MB/s and a client quota of 1 MB/s both match. Which one holds?</summary>

The user quota, 10 MB/s. A rule for a user stands above every rule for a client ID alone, and only one rule applies. See [§ 4](#4-quotas-one-client-must-not-stop-the-others).
</details>

<details><summary>5. Which Kafka metrics would wake you at night?</summary>

Partitions without a leader, partitions below their minimum of replicas in sync, no active controller, a failed disk and an unclean election. Under-replicated partitions if they last. In addition disk space and, for important groups, the age of the oldest waiting record. See [§ 5](#5-what-to-watch).
</details>

<details><summary>6. Produce requests became slow. How do you find out where the time goes?</summary>

Split the total time of the request into its parts: queue, local work, waiting for followers, response. A long remote part with `acks=all` points to a slow follower, a long local part to the disk, a long queue to busy threads. In the client compare the request latency with the time in its own buffer. See [§ 5](#5-what-to-watch).
</details>

<details><summary>7. The lag is 50,000. Is that bad?</summary>

The number alone does not say. Ask whether the committed offset moves, whether the lag grows, and how old the oldest waiting record is compared with the promise to the users and with the retention time. See [§ 6](#6-lag).
</details>

<details><summary>8. How do you restart a cluster without an outage?</summary>

One broker at a time, with a normal stop, and controllers in the same way. Go on only when no partition is under-replicated or offline. Before that, find partitions that already stand at their minimum and give them one more replica. At the end let the leaderships move back. See [§ 7](#7-restarts-and-upgrades).
</details>

<details><summary>9. All brokers run the new version. Is the upgrade finished?</summary>

No. The controllers need the new version too, and then the features must be finalized with `kafka-features.sh upgrade`. Until then you can return to the old program. After that there is no way back if the metadata format changed, as in 4.4. So wait some days in between. See [§ 7](#7-restarts-and-upgrades).
</details>

<details><summary>10. One consumer group is slow and all others are fine. What do you check, in which order?</summary>

First the alerts of the cluster, to exclude it. Then the throttle time of the client. Then whether the group is stuck or only slow, and in which partitions. Then the share of time in its own code, the rebalances and its log. See [§ 8](#8-from-symptom-to-cause).
</details>
