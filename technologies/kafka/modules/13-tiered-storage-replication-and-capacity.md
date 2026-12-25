# Module 13 — Tiered storage, several data centres and capacity

A shop wants to keep every order event for seven years. The disks of three brokers would be full after a few weeks. The same shop also asks what happens if the whole data centre burns down. Both questions are about size: more time and more distance than one small cluster can cover.

**After this module you can:**

- keep years of records without years of broker disks;
- place replicas so that the loss of one zone stops nothing;
- choose between one wide cluster and two clusters with a mirror;
- move a consumer group to another cluster and say which records it will read twice;
- calculate how many brokers a load needs, and which resource runs out first;
- add a broker and take one away without an outage.

**You need:** [Module 02](02-storage-segments-indexes-retention-and-compaction.md) for segments, [Module 05](05-replication-in-sync-replicas-and-kraft.md) for replicas in sync and [Module 12](12-operations.md) for lag and restarts. MirrorMaker runs on Kafka Connect from [Module 09](09-kafka-connect-and-change-data-capture.md).

---

## 1. Try it

The example starts two small clusters, `west` and `east`, and a mirror between them. West also has tiered storage.

Kafka has no plug-in for a real remote store. For the example we use one from Kafka's own tests, which writes to a directory. Download it once and check the file:

```bash
cd examples/large-clusters/plugins
curl -fLO https://repo1.maven.org/maven2/org/apache/kafka/kafka-storage/4.4.0/kafka-storage-4.4.0-test-fixtures.jar
echo "ab62d0acf3ca64ba5cce7941c21c338d0399954b2c66c25efbf24a57241ff991  kafka-storage-4.4.0-test-fixtures.jar" | shasum -a 256 -c
cd ../../..
```

On Linux the last tool is called `sha256sum -c`.

The three programs need about 2.3 GB of memory. Stop the other examples first.

```bash
docker compose -f docker-compose.large.yml up -d --wait
npm run test:large
docker compose -f docker-compose.large.yml down -v
```

---

## 2. Tiered storage

Most consumers read the newest records. Old records are read rarely, for a new analysis or after an error. Still, without tiered storage every record lies on expensive broker disks, once for each replica.

**Tiered storage** moves old segments to a remote store such as Amazon S3. The broker keeps only the newest part on its own disk:

```mermaid
flowchart LR
    P["Producer"] --> A["Active segment<br>local disk"]
    A -->|"closed"| L["Closed segment<br>local disk"]
    L -->|"the leader copies it"| B["Local and remote"]
    B -->|"local.retention.ms has passed"| R["Remote only"]
    R -->|"retention.ms has passed"| D["Deleted"]
```

Consumers notice nothing except a longer wait. They ask the broker as before, and the broker fetches old records from the remote store.

### Switching it on

For the broker you need a plug-in for your store, called `RemoteStorageManager`. Kafka does not include one for production; choose one from your cloud provider or an open-source project. The broker also keeps a list of the remote segments in an internal topic, `__remote_log_metadata`, and must know under which of its own listeners it reaches this topic. Our example uses the test plug-in and a listener named `INTERNAL`; the whole file is [west.properties](../examples/large-clusters/west.properties):

```properties
remote.log.storage.system.enable=true
remote.log.metadata.manager.listener.name=INTERNAL
remote.log.storage.manager.class.name=org.apache.kafka.server.log.remote.storage.LocalTieredStorage
remote.log.storage.manager.class.path=/mnt/settings/plugins/kafka-storage-4.4.0-test-fixtures.jar
```

Then switch it on for each topic:

| Setting of the topic | Meaning | Default |
| --- | --- | --- |
| `remote.storage.enable` | This topic uses the remote store | `false` |
| `local.retention.ms`, `local.retention.bytes` | How much stays on the broker | `-2`: the same as the whole retention |
| `retention.ms`, `retention.bytes` | How long the record exists at all | as in [Module 02, § 5](02-storage-segments-indexes-retention-and-compaction.md#5-retention-deleting-old-segments) |
| `remote.copy.lag.ms` | Wait this long before copying (since 4.4) | `0`: copy at once |

If you set neither of the two local limits, everything is copied, but the local copy stays for the whole retention time. You then pay for both.

### When may the local copy go?

Time alone does not decide. The broker deletes a local segment only when the remote copy is complete:

<!-- algorithm: TIER-OLDEST-SEGMENTS lib=../examples/lib/13-tiered-log.ts#TieredLog -->

```text
TIER-OLDEST-SEGMENTS(partition)
1   next ← the oldest closed segment without a complete remote copy
2   if next exists, is not being copied, and all its records lie before the last stable offset then
3       copy next with its indexes; then mark the copy as complete
4   oldest ← the oldest segment on the local disk
5   if oldest is past the local retention and its copy is complete then
6       delete oldest from the local disk
7   // invariant: every record within the whole retention is in a local or a complete remote segment
```

**Optimizations:** whole segments are copied, so a remote store with a price for each request gets few large requests; the price is that the newest records are never remote. Copying in the background keeps producers fast, but a slow store lets the local disk grow.

The [implementation](../examples/lib/13-tiered-log.ts) (ports: [Python](../examples/python/lib/tiered_log.py), [Scala](../examples/scala/lib/TieredLog.scala)) has a [model](../examples/tla/13-tiered-log.tla.ts) that tries every order of these steps.

Line 2 has a consequence. The last stable offset stops at the oldest open transaction ([Module 06](06-transactions-and-exactly-once-processing.md)). Normally Kafka aborts a forgotten transaction after a minute, and the copying goes on. But a **hanging transaction**, whose end marker never reached the partition, stops the copying for good, and the disks fill.

### What to know before you use it

- Compacted topics are not supported. The broker refuses the combination.
- A consumer that reads old data is slower, and each read costs money at the provider.
- Moving partitions between brokers becomes much faster, because only the local part must be copied.
- To switch it off for a topic you must choose: keep the remote part as read-only (`remote.log.copy.disable=true`) or delete it (`remote.storage.enable=false` with `remote.log.delete.on.disable=true`).
- Watch the lag of the copying: `kafka.server:type=BrokerTopicMetrics,name=RemoteCopyLagBytes`. If it grows, the store is too slow or not reachable.
- Remote segments are part of your data. Give the bucket the same protection as the brokers, and set no deletion rule in the bucket itself.

---

## 3. Zones: one cluster in several buildings

Cloud providers divide a region into **availability zones**: separate buildings a few kilometres apart, with a network delay of about one millisecond. One Kafka cluster can stretch over them. Kafka's word for any place that can fail as a whole is **rack**; it can be a cabinet or a zone. Tell each broker where it stands:

```properties
broker.rack=zone-a
```

Kafka then spreads the replicas of each partition over as many zones as possible.

<!-- algorithm: PLACE-REPLICAS lib=../examples/lib/13-replica-placement.ts#placeReplicas -->

```text
PLACE-REPLICAS(racks, partitions, factor)
1   for p ← 0 to partitions − 1
2       round ← p div number of racks
3       for step ← 0, 1, 2, … while partition p has fewer than factor replicas
4           // invariant: no broker holds two replicas of partition p
5           rack ← racks[(p + step) mod number of racks]
6           start at broker (round + step) mod size of rack
7           add the first broker from there on, in a circle, that has no replica of p, if any
```

The number of brokers must be at least `factor`; otherwise the loop would never end.

**Optimizations:** the place of every replica follows from the number of the partition, so nothing must be counted or stored; the price is that the rule ignores how full a broker is. The round in line 6 moves the start on after each pass over the racks. Without it the leaders would always fall on the same few brokers.

Kafka itself has no such round. It starts at random places, prefers running brokers, and mixes the order only after as many partitions as there are brokers. We tested its class: a topic with nine partitions on nine brokers in three zones gets its leaders on only **three** brokers. With many topics this evens out. For one large topic, look at the leaders after creating it.

The [implementation](../examples/lib/13-replica-placement.ts) (ports: [Python](../examples/python/lib/replica_placement.py), [Scala](../examples/scala/lib/ReplicaPlacement.scala)) also answers whether an assignment survives the loss of a zone.

**Three zones work, two do not.** With three replicas in three zones and `min.insync.replicas=2`, any zone may fail. With two zones one of them holds two replicas. If it fails, only one replica remains, and writes with `acks=all` stop. The controllers have the same problem: a majority of three needs two, and one of the two zones holds two of them.

**Make zones equally large.** Racks come first in the calculation. A zone with one broker gets as many replicas as a zone with four, so this broker carries four times the load of the others.

Kafka places only new replicas by `broker.rack`. Setting it later moves nothing. You must reassign the existing partitions ([section 6](#6-growing-and-shrinking)).

**Traffic between zones costs money** in many clouds. By default a consumer reads from the leader, which is in another zone in two of three cases. You can let it read from a replica nearby:

```properties
# broker
replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector
# consumer
client.rack=zone-a
```

The value of `client.rack` must be the same as `broker.rack`. If no replica in sync has it, the consumer reads from the leader. Writing and replication still cross the zones.

Such a consumer sees records slightly later, because a follower learns later that a record is committed.

---

## 4. Distant data centres: two clusters

Between Frankfurt and Dublin the delay is not one but about 25 milliseconds, and the line can break. In a single cluster every write with `acks=all` would wait for the distant replica. When the line breaks, at most one side keeps a majority of the controllers; the other stops.

So run one cluster in each region and copy records between them:

|  | One cluster over zones | Two clusters with a mirror |
| --- | --- | --- |
| Distance | A few kilometres, about 1 ms | Any |
| Copy | Before the producer gets its answer | Afterwards |
| Records lost with the place | None, with `acks=all` and a minimum that needs more than one zone | Those of the last seconds |
| Offsets | The same | Different |
| After a failure | Kafka elects new leaders by itself | You move the applications |
| Protects against a deleted topic or a wrong setting | No | Partly: the mirror does not delete topics, but it copies settings such as a shorter retention |

Two questions decide. How many seconds of records may you lose? This is the **recovery point**. How long may the service stand still? This is the **recovery time**. If the answer to the first is "none", you need zones, not a mirror.

### MirrorMaker

**MirrorMaker 2** is part of Kafka. It consists of connectors for Kafka Connect: one copies records, one translates the positions of groups, and one sends heartbeats.

```properties
clusters=west,east
west.bootstrap.servers=west:19092
east.bootstrap.servers=east:19092
west->east.enabled=true
west->east.topics=orders.*
west->east.sync.group.offsets.enabled=true
```

Start it with `connect-mirror-maker.sh mirror.properties`. With only one broker you must also lower the replication of the internal topics, as in our [mirror.properties](../examples/large-clusters/mirror.properties).

Three things surprise people:

- **The copy has another name.** `orders` from the west is called `west.orders` in the east. This prevents loops when both sides copy to each other. A consumer that must work in both places subscribes to the pattern `^(west\.)?orders$`.
- **New topics take up to ten minutes** to be found (`refresh.topics.interval.seconds=600`).
- **It must run near the target.** Reading over a slow line works better than writing over it.

Partitions stay the same: a record from partition 3 lands in partition 3. The order of a key is therefore kept.

### The position of a group

A record can have another offset in the copy. The mirror may start in the middle of a topic, transaction markers take up offsets, and a repeated write adds records. So a committed offset from the west means nothing in the east.

MirrorMaker writes down pairs of offsets from time to time: this record is 100 here and 90 there. From these pairs it translates:

<!-- algorithm: TRANSLATE-OFFSET lib=../examples/lib/13-offset-translation.ts#translateOffset -->

```text
TRANSLATE-OFFSET(syncs, committed)
1   sync ← the pair with the largest sync.source ≤ committed
2   if there is none then return unknown
3   if committed = sync.source then return sync.target
4   // invariant: every copied record at or after committed has a target offset ≥ sync.target + 1
5   return sync.target + 1
```

Line 5 goes back to just after the last pair instead of guessing. Between two pairs nobody knows how many records are missing. A position too far ahead would lose records; a position too far back only repeats some.

**Optimizations:** a pair is stored for the first record, after a gap, and otherwise only when the copy has moved by `offset.lag.max` records (100 by default). This keeps the list small; the price is more repeated records after a move. MirrorMaker also keeps at most 64 pairs for each partition, dense near the end and sparse further back. A group with a large lag therefore goes back further.

The code is in [13-offset-translation.ts](../examples/lib/13-offset-translation.ts) (ports: [Python](../examples/python/lib/offset_translation.py), [Scala](../examples/scala/lib/OffsetTranslation.scala)). Our live test shows how strong the effect is. The topic has 30 records, and the group has committed offset 20:

```text
offset 20 in the west became 1 in the east
```

There was only one pair, for offset 0. After a move this group would read 19 records again. Consumers must be able to live with repetition ([Module 04, § 3](04-consumers-groups-offsets-and-rebalancing.md#3-make-repetition-harmless)).

`sync.group.offsets.enabled` is off by default. Without it the translated positions exist only in the topic `west.checkpoints.internal`, and a consumer in the east starts where `auto.offset.reset` says. MirrorMaker writes positions only for groups that have no active member in the east. It translates once a minute (`emit.checkpoints.interval.seconds=60`) and writes the result into the group once a minute (`sync.group.offsets.interval.seconds=60`). After a sudden failure the position is therefore up to two minutes old, in addition to the distance to the last pair. With 1,000 records a second that is up to 120,000 repeated records.

### Moving and moving back

A plan for the move, written before the accident:

1. Decide who gives the order. A move because of a short network fault does more harm than the fault.
2. If you can still reach the west, stop its producers. Let the consumers finish, then stop them too.
3. Wait until the mirror has copied the rest and two more minutes for the positions of the groups. If the west is lost, note the time of the last copied record.
4. Start the consumers in the east and let them read `west.orders` to the end. Then start the producers, which write to `orders`. In the other order, new events of a customer could be processed before old ones.
5. Check that the groups move and nothing is stuck ([Module 12, § 6](12-operations.md#6-lag)).

**The way back is harder.** The west has records that never arrived in the east, and the east has new ones. Usually you build the west anew from the east and compare the difference by hand. Practise the move twice a year, including the way back. A plan that was never tried fails.

A mirror is not a backup. If a program writes wrong records, the mirror copies them faithfully.

---

## 5. How many brokers?

Four resources can run out. The network and the speed of the disks must stand the peak. The space on the disks fills with the average speed:

| Resource | Formula | Example: peak 50 MB/s, average 20 MB/s, 3 replicas, 3 reading groups, 7 days |
| --- | --- | --- |
| Network in | peak × replicas | 150 MB/s |
| Network out | peak × (replicas − 1 + reading groups) | 250 MB/s |
| Disk writes | peak × replicas | 150 MB/s |
| Disk space | average × time × replicas | 36,288 GB |

Use the size after compression. With tiered storage the leader also sends each record once to the remote store.

Divide by what one broker can do, but use only about 60 % of it. The rest is for unexpected peaks, for copying after a failure and for consumers that catch up. Take the resource that needs the most brokers. Then add one broker, so that one can fail, and never go below the number of replicas.

For brokers with a network of 1,000 MB/s, disks of 500 MB/s and 4,000 GB, the [calculation](../examples/lib/13-capacity.ts) (ports: [Python](../examples/python/lib/capacity.py), [Scala](../examples/scala/lib/Capacity.scala)) says:

| Plan                               | Local disks | Remote store | Limit          | Brokers |
| ---------------------------------- | ----------: | -----------: | -------------- | ------: |
| Seven days on local disks          |   36,288 GB |            — | disk space     |      17 |
| Six hours local, seven days remote |    1,296 GB |    12,096 GB | three replicas |       3 |

The remote store holds everything, also the last six hours, but Kafka writes only one copy; the store itself protects it. The traffic alone would fit on three brokers. The retention time makes the cluster large. So first ask how long the records are really needed, then about tiered storage, and only then about more brokers.

**How many partitions?** Measure how much one consumer can process and divide the expected peak by it. A peak of 50 MB/s and 5 MB/s for each consumer need at least ten partitions. A topic that carries most of the load also needs at least as many partitions as there are brokers, or some of them have nothing to do. Plan for growth, because adding partitions later moves keys to other partitions ([Module 03, § 2](03-producers-partitioning-batching-and-idempotence.md#2-choosing-a-partition)). But do not take a thousand to be safe: each partition costs open files, memory and time when a broker fails.

### Hardware

- **Java:** brokers run on Java 17, 21 and 25; the documentation recommends 25. Clients also run on Java 11.
- **Memory:** a small Java heap (the documentation shows 6 GB) and as much free memory as possible for the operating system. The system keeps the newest records in memory, and consumers without lag never touch the disk. The documentation suggests free memory for at least 30 seconds of writing.
- **Disks:** several disks as separate `log.dirs`, without RAID, use the whole space; if one fails, only its partitions are lost on this broker. The exception is the disk with the cluster metadata, normally the first one: without it the broker stops. Use XFS or ext4 with `noatime`.
- **Limits of the system:** at least 100,000 open files. The Linux setting `vm.max_map_count` limits how many files a program may map into memory. Kafka maps two index files for each segment, so the limit must be higher than twice the number of segments; the usual 65,530 is too low for a broker with many partitions, and it then crashes with `Map failed`.
- **Do not force writes to disk** with `log.flush.interval.messages`. Kafka relies on several replicas instead. The price: if all replicas lose power at the same moment, the last records can be lost. Zones with separate power protect against this.

---

## 6. Growing and shrinking

A new broker is empty and stays empty. Kafka gives it replicas of new topics and new partitions only. You must move existing partitions yourself. List the topics in `topics.json`:

```json
{ "version": 1, "topics": [{ "topic": "orders" }] }
```

```bash
kafka-reassign-partitions.sh --bootstrap-server … --topics-to-move-json-file topics.json --broker-list 1,2,3,4 --generate
kafka-reassign-partitions.sh --bootstrap-server … --reassignment-json-file plan.json --execute --throttle 50000000
kafka-reassign-partitions.sh --bootstrap-server … --reassignment-json-file plan.json --verify
```

`--generate` only proposes a plan. It prints two JSON lines with headings. Save the first, the current state, because it is your way back. Copy the second into `plan.json`. The proposal does not try to move little. Tools such as Cruise Control make better plans for large clusters.

**The throttle is important in both directions.** It is given in bytes per second for each broker, here 50 MB/s. Without it, copying takes the whole network and consumers suffer. If it is lower than the traffic of new records, the copy never catches up. After the move `--verify` removes the throttle. If you forget it, the limit stays and slows normal replication after the next failure.

**Taking a broker away** (the order matters):

1. Close it for new replicas: `kafka-configs.sh --bootstrap-server … --alter --entity-type brokers --entity-name 4 --add-config 'cordoned.log.dirs=*'`.
2. Move all its partitions to others, also those of internal topics such as `__consumer_offsets`. `kafka-log-dirs.sh --bootstrap-server … --describe --broker-list 4` lists them. `--generate` with a broker list without 4 makes a plan, but it also moves other partitions; to move only what is necessary, write the plan yourself.
3. Stop the broker.
4. Remove it from the metadata: `kafka-cluster.sh unregister --bootstrap-server … --id 4`.

The [live test](../examples/integration/13-decommission.cluster.ts) goes through these four steps on three brokers. If you skip step 4, the cluster keeps the entry of a broker that will never come back, and `FencedBrokerCount` stays above 0.

---

## 7. Then vs now

|  | Before | Now |
| --- | --- | --- |
| Long retention | Larger disks, or a connector that writes files to S3 which Kafka cannot read back | Tiered storage: early access in 3.6, ready for production since 3.9 |
| Copy to remote storage | As soon as a segment is closed | Can be delayed with `remote.copy.lag.ms`, since 4.4 |
| Mirroring | MirrorMaker 1, a consumer and a producer without positions of groups | MirrorMaker 2 since 2.4; version 1 was removed in 4.0 |
| Taking a broker away | Hope that nobody creates a topic during the move | `cordoned.log.dirs` keeps new replicas away |
| Reading in the same zone | Always from the leader | From a near replica, since 2.4 |

**Pitfall:** a script for MirrorMaker 1 kept the topic names. After a change to MirrorMaker 2 the copies get the prefix, and consumers that still read the old name see no new records and no error. Either change the subscriptions first, or set `replication.policy.class=org.apache.kafka.connect.mirror.IdentityReplicationPolicy`, which keeps the names. With that policy never copy in both directions, because records would go round in circles.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Tiered storage that saved nothing**

- **Naive assumption / failure mode:** A team sets `remote.storage.enable=true` for its largest topic and expects the disks to become empty.
- **Mechanism and observable signal:** `local.retention.ms` is still `-2`, the same as the whole retention; the bucket grows, the local disks stay full, and the bill rises.
- **Production practice and trade-off:** Set `local.retention.ms` to the longest interruption that a consumer must survive without slow reads, for example one day. A shorter time saves more disk, but more consumers read from the slow store after an outage.

**Case 2: Two data centres and a cluster that stops**

- **Naive assumption / failure mode:** A company with two buildings stretches one cluster over both and puts two controllers in the first and one in the second.
- **Mechanism and observable signal:** The first building loses power. One controller of three remains, there is no majority and no leader election; partitions whose leader was in the first building stay offline, although half of the brokers run.
- **Production practice and trade-off:** Put the third controller into a third place, even a small one, and use four replicas, two in each building. With `min.insync.replicas=3` every confirmed record is in both buildings, but writes stop when one is lost; with 2 they continue, but a record can be confirmed by one building alone and be lost with it.

**Case 3: The move that paid invoices twice**

- **Naive assumption / failure mode:** After a failure the invoicing service starts in the second region. The team trusts `sync.group.offsets.enabled` to continue at the exact record.
- **Mechanism and observable signal:** The position goes back to just after the last known pair of offsets; the pair lies up to 100 records back, or more for a group with lag, and the translated position is up to two minutes old. So the service processes thousands of records again.
- **Production practice and trade-off:** Store the ID of each processed event with the result and skip known ones. A lower `offset.lag.max` and shorter intervals shorten the repeated part, but they write more and never make the move exact.

---

## Expert and Niche Boundary Cases

- **A hanging transaction fills the disk — Trigger:** the end marker of a transaction never reached a partition with tiered storage. **Observable signal:** the copying lag grows for one partition, while the remote store works. **Blast radius:** the local disk of all brokers with this partition. **Decision/containment rule:** find it with `kafka-transactions.sh find-hanging` and abort it; alert on the copying lag. Proof: [`../examples/13-large-clusters.test.ts`](../examples/13-large-clusters.test.ts) › `"an open transaction keeps a segment on the local disk"` — the copy does not start while the last stable offset lies inside the segment.
- **The small zone carries the most — Trigger:** three zones with 4, 4 and 1 broker. **Observable signal:** one broker has a full disk and a busy network, the others are idle. **Blast radius:** every partition, because all have a replica there. **Decision/containment rule:** grow in steps of one broker for each zone. Proof: [`../examples/13-large-clusters.test.ts`](../examples/13-large-clusters.test.ts) › `"a small zone gets as many replicas as a large one"` — 40 replicas on the single broker, 10 on each broker of a large zone.
- **Many readers turn the calculation round — Trigger:** twenty groups read a topic with a short retention. **Observable signal:** the disks are nearly empty, but the outgoing network is full and all consumers slow down together. **Blast radius:** all clients of the brokers. **Decision/containment rule:** count reading groups in the plan; add brokers or give analyses their own mirrored cluster. Reading in the own zone lowers the bill, not the traffic. Proof: [`../examples/13-large-clusters.test.ts`](../examples/13-large-clusters.test.ts) › `"many readers make the network the limit"` — `limitedBy` is `network out`.
- **A move never ends — Trigger:** a reassignment with a throttle below the traffic of the moved partitions. **Observable signal:** `kafka-reassign-partitions.sh --verify` reports progress for days, and the lag of the new replica grows. **Blast radius:** the moved partitions stay with too many replicas, and disks hold both copies. **Decision/containment rule:** run `--execute` again with `--additional` and a higher throttle; compare the throttle with the write traffic before the start. Proof: non-executable — it needs steady traffic over hours.

---

## Continuity

- **Previous module:** [Module 12: Operations](12-operations.md)
- **Next module:** [Module 14: Testing, event-driven patterns and version history](14-testing-event-driven-patterns-and-version-history.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 13 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 07](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#1-replication-architectures-single-leader-multi-leader-and-leaderless) owns the general theory of replication, and [system-design · Module 11](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#6-multi-az-vs-multi-region-architecture-and-rporto-engineering) owns recovery goals. This module adds only what Kafka and MirrorMaker do.

Sources: Kafka 4.4 documentation on [tiered storage](https://kafka.apache.org/44/operations/tiered-storage/), [geo-replication](https://kafka.apache.org/44/operations/geo-replication-cross-cluster-data-mirroring/), [data centres](https://kafka.apache.org/44/operations/datacenters/), [hardware](https://kafka.apache.org/44/operations/hardware-and-os/) and [basic operations](https://kafka.apache.org/44/operations/basic-kafka-operations/), the 4.4.0 source of `RemoteLogManager`, `OffsetSyncStore` and `StripedReplicaPlacer`, and our own runs with two 4.4.0 clusters.

---

## Interview Drill

<details><summary>1. What does tiered storage change for a consumer?</summary>

Nothing in its code. It asks the broker as before. Old records come from the remote store through the broker, so reading them takes longer. Reading the newest records is as fast as before. See [§ 2](#2-tiered-storage).
</details>

<details><summary>2. You enabled tiered storage, and the local disk is still full. Why?</summary>

Perhaps `local.retention.ms` was not set and equals the whole retention. Perhaps the copying does not progress, because the store is slow or a hanging transaction holds the last stable offset. The active segment always stays local too. A local segment goes only after its copy is complete. See [§ 2](#2-tiered-storage).
</details>

<details><summary>3. Why are two zones not enough?</summary>

With three replicas, one zone holds two of them, and its loss leaves one. That is below a minimum of two. The controllers also need a majority, and one of the two zones holds it. A third full zone solves both. A small third place with only a controller solves the majority; you then need four replicas. See [§ 3](#3-zones-one-cluster-in-several-buildings).
</details>

<details><summary>4. When one stretched cluster, and when two clusters with a mirror?</summary>

One cluster if the places are near, about a millisecond apart, and there are three of them. With `acks=all`, three replicas and a minimum of two, no confirmed record is lost when one fails. Two clusters for distant regions; you accept losing the last seconds and moving the applications. See [§ 4](#4-distant-data-centres-two-clusters).
</details>

<details><summary>5. Why can you not use a committed offset from one cluster in its mirror?</summary>

The same record can have another offset there, because of a later start, transaction markers and repeated writes. MirrorMaker translates with known pairs and goes back to the last safe one, so the group repeats records but skips none. See [§ 4](#4-distant-data-centres-two-clusters).
</details>

<details><summary>6. How do you estimate the number of brokers?</summary>

Calculate network in, network out and disk writes at the peak, and disk space from the average, including replicas and reading groups. Divide each by about 60 % of what one broker offers, take the largest result, and add one broker for a failure. Use at least as many brokers as replicas. With several zones, round up so that all zones are equal and the rest can carry the load when one is lost. Usually disk space decides. See [§ 5](#5-how-many-brokers).
</details>

<details><summary>7. You added a broker, but the load did not change. What is missing?</summary>

Kafka does not move existing partitions by itself. Make a plan with `kafka-reassign-partitions.sh`, run it with a throttle, and check it with `--verify`, which also removes the throttle. See [§ 6](#6-growing-and-shrinking).
</details>

<details><summary>8. Is a mirrored cluster a backup?</summary>

No. Wrong records are copied as well, usually within seconds. It protects against the loss of a place. Against errors of programs you need a long retention, from which you can process again, or copies in another system. See [§ 4](#4-distant-data-centres-two-clusters).
</details>

<details><summary>9. Why does Kafka not force each record to disk?</summary>

Safety comes from several replicas on different machines, and waiting for the disk each time would be slow. The rest of the risk is a loss of power on all replicas at once, so they belong in places with separate power. See [§ 5](#5-how-many-brokers).
</details>
