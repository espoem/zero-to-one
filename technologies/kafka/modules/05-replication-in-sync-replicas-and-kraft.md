# Module 05 — Replication: In-Sync Replicas, Leader Election and KRaft

One broker is one disk and one process, and both fail. Kafka keeps each partition on several brokers. This module explains when a record is safe, who takes over after a crash, and who decides.

**After this module you can:**

- say at which moment a record counts as committed;
- choose the replication factor, `min.insync.replicas` and `acks` as one decision;
- predict which failures stop writes and which lose data;
- describe what the controllers do and how many you need;
- read the state of a cluster from its own tools.

**You need:** [Module 02](02-storage-segments-indexes-retention-and-compaction.md) for the log and [Module 03, § 4](03-producers-partitioning-batching-and-idempotence.md#4-acknowledgements-retries-and-idempotence) for `acks`.

---

## 1. Leader and followers

The **replication factor** is the number of brokers that hold a copy of a partition. One of them is the **leader**. Producers write to it. The others are **followers**. They fetch from the leader much like consumers do and append the same batches at the same offsets.

```mermaid
flowchart LR
    P["Producer"] -->|"write"| L["Broker 1: leader, end offset 5"]
    L -->|"copy"| F2["Broker 2: follower, end offset 5"]
    L -->|"copy"| F3["Broker 3: follower, end offset 4"]
    L -->|"offsets 0 to 3"| C["Consumer"]
```

Every partition has its own leader. In a healthy cluster each broker leads some partitions and follows others, so the load is shared.

Consumers normally read from the leader too. In a cluster across several data centres that can be slow and expensive. If the brokers set `broker.rack` and `replica.selector.class=org.apache.kafka.common.replica.RackAwareReplicaSelector`, a consumer with a matching `client.rack` reads from a nearby follower.

---

## 2. When a record is committed

The leader keeps a list of **in-sync replicas** (ISR). A follower belongs to it as long as it reaches the end of the leader's log at least once in `replica.lag.time.max.ms`, by default 30 seconds. The leader itself is always a member.

A record is **committed** when every in-sync replica has it. The offset after the last committed record is the **high watermark**. Consumers see only records below it. In the diagram above it is 4, because broker 3 does not have the record at offset 4 yet.

Two events move the high watermark: a follower catches up, or a slow follower leaves the ISR. The second one means that a broken follower delays writes for a limited time only.

If the ISR could shrink to the leader alone, "every in-sync replica has it" would mean one copy. `min.insync.replicas` sets the lower limit:

- a producer with `acks=all` gets the error `NOT_ENOUGH_REPLICAS`;
- the high watermark stops, whatever `acks` the producer uses.

The default is 1, which protects nothing. Choose the three settings together:

| Replicas | `min.insync.replicas` | `acks` | One broker down | Two brokers down |
| --: | --: | --- | --- | --- |
| 3 | 2 | `all` | writes continue | writes stop, nothing confirmed is lost |
| 3 | 3 | `all` | writes stop | writes stop |
| 3 | 1 | `all` | writes continue | writes continue on one copy; the next failure can lose data |
| 3 | 2 | `1` | writes continue | the leader accepts writes that consumers cannot see |
| 1 | 1 | `all` | the partition is offline or lost | — |

The first row is the usual choice. In the table, "broker down" means a broker with a replica of that partition.

`acks=all` waits for **all** current in-sync replicas, not for `min.insync.replicas` of them. With three replicas in sync it waits for three.

---

## 3. Choosing a new leader

Brokers send heartbeats to the controller. If none arrives for `broker.session.timeout.ms`, by default 9 seconds, the controller treats the broker as dead. It then picks a new leader for each partition that the broker led.

```mermaid
sequenceDiagram
    participant P as Producer
    participant B1 as Broker 1 (leader)
    participant K as Controller
    participant B2 as Broker 2
    P->>B1: write "a", acks=all
    B2->>B1: fetch
    B1-->>P: confirmed
    Note over B1: crash
    P--xB1: write "b" fails, client retries
    Note over K: no heartbeat for 9 s
    Note over K: record: broker 2 leads, epoch 1
    B2->>K: fetch metadata
    P->>B2: write "b"
    Note over B1: restart
    B1->>B2: fetch as a follower
```

Every in-sync replica has all committed records, so any of them is a safe choice. Kafka 4.1 and later add a second group on new clusters: **eligible leader replicas** (ELR). Once the ISR is smaller than `min.insync.replicas`, nothing more is committed. The replica whose exit caused this, and every replica that leaves after it, therefore still has every committed record. The controller remembers them.

<!-- algorithm: ELECT-LEADER lib=../examples/lib/05-replicated-partition.ts#ReplicatedPartition -->

```text
ELECT-LEADER(isr, elr, epoch)
1   candidates ← living members of isr
2   if candidates is empty then
3       candidates ← living members of elr
4   if candidates is empty then
5       return no leader, epoch
6   // invariant: every candidate has all records below the high watermark
7   return first(candidates), epoch + 1
```

**Optimizations:** the controller already knows the ISR and the ELR, so it does not have to compare logs, and it can elect leaders for thousands of partitions at once; the price is that each change of the ISR must be written to the cluster metadata. A majority vote would not wait for the slowest replica, but it needs five copies to keep the data through two failures where Kafka needs three.

The **leader epoch** is a number that grows with each election. Every batch carries it. When the old leader returns, it compares epochs with the new leader, cuts off the part of its log that differs, and copies the rest. That part was never confirmed to a producer with `acks=all`. With `acks=1` it was confirmed, and it is lost.

The new leader must also forget how far the followers had copied from the old one. The second algorithm shows why this matters:

<!-- algorithm: ADVANCE-HIGH-WATERMARK lib=../examples/lib/05-replicated-partition.ts#ReplicatedPartition -->

```text
ADVANCE-HIGH-WATERMARK(isr, fetched, logEnd, minIsr, highWatermark)
1   if size(isr) < minIsr then
2       return highWatermark
3   end ← logEnd
4   for each follower in isr do
5       // invariant: end ≤ the position of every follower seen so far
6       end ← min(end, fetched[follower], or 0 if it has not fetched from this leader)
7   return max(highWatermark, end)
```

**Optimizations:** the leader learns the position of a follower from its next fetch request, so replication needs no separate confirmation message; the price is that the high watermark lags by one fetch. The scan is linear in the number of replicas, which is usually three.

The first version of our model used the length of each follower's log instead of `fetched`. Two thousand random runs passed. The model checker found the error in six steps: replica 2 had copied `a` from the old leader, the new leader wrote `b` at the same offset, and the model counted replica 2 as a holder of `b`. `b` was confirmed and then lost.

The [implementation](../examples/lib/05-replicated-partition.ts) (ports: [Python](../examples/python/lib/replicated_partition.py), [Scala](../examples/scala/lib/ReplicatedPartition.scala)) has property tests and a [TLA-ts specification](../examples/tla/05-replicated-partition.tla.ts). It covers three replicas, two records, two crashes and one slow follower. It leaves out broken disks and network partitions. The model counts a copied record at once instead of with the next fetch.

### When no safe candidate is left

If the ISR and the ELR hold no living broker, there are two ways out:

- **Wait** until one of them returns. This is the default.
- **Accept a loss.** With `unclean.leader.election.enable=true`, or by hand with `kafka-leader-election.sh --election-type unclean` for one topic and partition, any living replica may lead. Committed records that it does not have are gone.

There is one exception to "wait". When both lists are empty, the controller may choose the last known leader once it is back.

### Replicas and disks

Kafka confirms a record when the replicas have it, not when it is on their disks. The operating system writes it out later. A crash of the process loses nothing. A power failure in the entire room can lose the newest records on all copies at once. Put the replicas in different racks or zones with `broker.rack`. A broker that returns after an unclean shutdown is removed from the ISR and the ELR, because its log may have lost its end.

---

## 4. The controllers and KRaft

Something must know which brokers live, who leads each partition and how each topic is configured. This is the **metadata** of the cluster. Since version 4.0 only **KRaft** manages it; earlier versions could use ZooKeeper.

The metadata is itself a log, the internal topic `__cluster_metadata` with one partition. A small group of **controllers** replicates it with the Raft algorithm. One of them is active and writes. The others follow and can take over. Brokers read the same log and keep a copy in memory.

```mermaid
flowchart TD
    subgraph Q["Controller quorum (Raft)"]
        C1["Controller 1: active"]
        C2["Controller 2"]
        C3["Controller 3"]
        C1 -->|"metadata records"| C2
        C1 -->|"metadata records"| C3
    end
    B["Brokers"] -->|"heartbeats, ISR changes"| C1
    C1 -->|"metadata records"| B
```

The two logs follow different rules:

|  | Data partitions | Metadata |
| --- | --- | --- |
| Committed when | all in-sync replicas have it and they are at least `min.insync.replicas` | a majority of controllers has it |
| Leader chosen by | the controller | a vote of the controllers |
| Copies that survive one failure | 2, but 3 if writes must continue with two copies | 3 |
| Copies that survive two failures | 3, but 4 if writes must continue with two copies | 5 |

Take three controllers, or five if two may fail at once. An even number adds cost and no safety: four controllers also survive only one failure.

`process.roles` decides what a server does: `broker`, `controller`, or both. The combined form suits development. The Kafka documentation advises against it for critical deployments, because you cannot restart or scale the controllers separately.

There are two ways to name the controllers:

- **static:** `controller.quorum.voters` lists all of them on every server;
- **dynamic** (`kraft.version` 1 or higher): `controller.quorum.bootstrap.servers` lists some addresses, and `kafka-metadata-quorum.sh` adds and removes controllers while the cluster runs.

Our example cluster uses the static form because it is shorter. Take the dynamic one for a new production cluster.

Each new server must format its storage once with `kafka-storage.sh format` and the ID of the cluster. Kafka does not do it by itself, because an empty disk that silently joins could hide a loss of metadata. The container image runs this step for you.

If a majority of controllers is down, running brokers still serve existing leaders. Nobody can elect a new leader, change the ISR or create a topic until the majority returns.

---

## 5. Try it: kill a leader

The second compose file starts three servers that are broker and controller at once. Together they use about 1 GiB of memory. Stop the single broker from Module 01 first.

```sh
docker compose -f docker-compose.cluster.yml up -d --wait
docker exec -it zto-kafka-1 bash
```

Inside the container:

```sh
cd /opt/kafka/bin
B="--bootstrap-server kafka-1:19092,kafka-2:19092"
./kafka-topics.sh $B --create --topic orders --partitions 3 --replication-factor 3 --config min.insync.replicas=2
./kafka-topics.sh $B --describe --topic orders
```

```text
Partition: 0  Leader: 2  Replicas: 2,3,1  Isr: 2,3,1  Elr:
Partition: 1  Leader: 3  Replicas: 3,1,2  Isr: 3,1,2  Elr:
Partition: 2  Leader: 1  Replicas: 1,2,3  Isr: 1,2,3  Elr:
```

In another terminal run `docker kill zto-kafka-3`. Wait 15 seconds and describe the topic again:

```text
Partition: 0  Leader: 2  Replicas: 2,3,1  Isr: 2,1  Elr:
Partition: 1  Leader: 1  Replicas: 3,1,2  Isr: 1,2  Elr:
Partition: 2  Leader: 1  Replicas: 1,2,3  Isr: 1,2  Elr:
```

Partition 1 has a new leader, and broker 1 now leads two partitions. The ELR is empty because the ISR still has two members. Start the broker with `docker start zto-kafka-3`. It catches up and returns to the ISR, but not at once to its leadership. The first broker in `Replicas` is the **preferred leader**. The controller looks every five minutes whether leadership is uneven and then moves it back. `./kafka-leader-election.sh $B --election-type preferred --all-topic-partitions` does it immediately.

[`05-failover.cluster.ts`](../examples/integration/05-failover.cluster.ts) runs the same failure as a test. Leave the container with `exit` and run on your machine:

```sh
npm run test:cluster
docker compose -f docker-compose.cluster.yml down -v
```

It writes to two topics, kills the leader and writes again. The topic with `min.insync.replicas=2` continues with a new leader. The one with 3 refuses the write with `acks=all`. With `acks=1` it accepts the write, but the end offset that consumers see does not move until the broker is back. At the end the test reads both topics and finds every confirmed record.

The client needs patience. Nobody can write to the partition until the controller has noticed the crash, which takes 9 seconds, and longer if the crashed broker was also the active controller. One early run of this test gave up after 10 seconds of retries. The Java producer retries for two minutes (`delivery.timeout.ms`). In `@platformatic/kafka` set `retries` and `retryDelay` (in milliseconds) so that they cover this time; the test uses 60 retries of 500 ms, which is 30 seconds.

---

## 6. Operating a replicated cluster

**Planned restarts** are cheaper than crashes. A broker that receives a normal stop signal hands over its leadership before it exits. Restart one broker at a time and wait until no partition is under-replicated.

**Watch these signs.** Every command also needs `--bootstrap-server` with the address of a broker:

| Sign | Meaning | Command |
| --- | --- | --- |
| Under-replicated partitions | The ISR is smaller than the replica list | `kafka-topics.sh --describe --under-replicated-partitions` |
| Under minimum ISR | Writes with `acks=all` fail now | `kafka-topics.sh --describe --under-min-isr-partitions` |
| Offline partitions | No leader | `kafka-topics.sh --describe --unavailable-partitions` |
| Controller lag | A controller or broker is behind on metadata | `kafka-metadata-quorum.sh describe --replication` |

An ISR that shrinks and grows all the time points to an overloaded broker, a slow disk or long garbage collection. A higher `replica.lag.time.max.ms` hides the sign and makes writes wait longer.

**Internal topics need replicas as well.** `__consumer_offsets` has three by default. The single-broker setup in Module 01 sets it to one. Do not copy that file to production. New topics take `default.replication.factor`, which is 1 unless you change it.

### Then vs now

|  | Before | Now |
| --- | --- | --- |
| Metadata | ZooKeeper, a second system to run (up to 3.9) | KRaft only, since 4.0 |
| Migration | — | Move from ZooKeeper to KRaft on 3.9 first, then upgrade to 4.x |
| Last replica leaves the ISR | Only that replica could safely lead | ELR also remembers replicas that left below the minimum (on by default for new clusters since 4.1) |
| Overriding `min.insync.replicas` on a single broker of the cluster | Possible | Not allowed with ELR; set it for the whole cluster or for a topic |

An upgraded cluster does not get ELR by itself. Check `eligible.leader.replicas.version` with `kafka-features.sh describe`.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Three replicas and still a loss**

- **Naive assumption / failure mode:** A team sets the replication factor to 3 and `acks=all`, and leaves `min.insync.replicas` at 1.
- **Mechanism and observable signal:** Two followers fall behind during a network problem and leave the ISR; the leader confirms writes alone, its disk fails, and confirmed payments are missing although no producer saw an error.
- **Production practice and trade-off:** Set `min.insync.replicas=2` for the cluster and alert on under-replicated partitions; writes then stop when two replicas are missing, which is the price of never confirming a single copy.

**Case 2: Maintenance that stops all writes**

- **Naive assumption / failure mode:** To be extra safe, `min.insync.replicas` equals the replication factor.
- **Mechanism and observable signal:** The first broker restart of a routine upgrade leaves two of three replicas in sync, and every producer with `acks=all` reports `NOT_ENOUGH_REPLICAS` until the broker is back.
- **Production practice and trade-off:** Keep the minimum one below the replication factor; if you need three copies at all times, pay for a fourth replica.

**Case 3: The unclean election that looked like a fix**

- **Naive assumption / failure mode:** A partition is offline at night, and the person on call enables unclean leader election to bring it back.
- **Mechanism and observable signal:** An old follower becomes leader, the end offset of the partition drops, and consumers whose committed offset is now out of range jump to the position of their reset policy.
- **Production practice and trade-off:** Try to start the brokers in the ISR and ELR first and write down the committed offsets of the consumer groups, so that you can measure the gap later; a longer outage is usually cheaper than an unknown gap, except for data such as metrics that you can afford to lose.

## Expert and Niche Boundary Cases

- **Records nobody can read — Trigger:** a producer uses `acks=1` while the ISR is below `min.insync.replicas`. **Observable signal:** sends succeed and the leader's log grows, but consumers get nothing. The tools report no lag, because they measure up to the high watermark, which does not move. **Blast radius:** if the leader is lost before another in-sync replica has copied them, these records are lost. If the leader is the only one left, that is all of them. **Decision/containment rule:** use `acks=all`, so that the producer learns about the problem. Proof: non-executable — it needs a real cluster; the failover test in [§ 5](#5-try-it-kill-a-leader) shows it.
- **A follower with the wrong record — Trigger:** the leader crashes after one follower has copied an unconfirmed record, and another follower becomes leader. **Observable signal:** two replicas hold different records at the same offset until the next fetch. **Blast radius:** a leader that trusted the length of the log would confirm a record that exists only once. **Decision/containment rule:** a new leader counts only what followers fetched from it. Proof: [`../examples/05-replication.test.ts`](../examples/05-replication.test.ts) › `"a new leader does not count records a follower copied from the old one"` — the high watermark stays at 0 until replica 2 has replaced its record.
- **The last brokers stop in turn — Trigger:** all replicas crash one after another and the first to return is the one that left first. **Observable signal:** the partition stays offline although a replica is running. **Blast radius:** an election of that replica would lose what the others confirmed after it left. **Decision/containment rule:** start the brokers listed in `Isr` and `Elr`. Proof: [`../examples/05-replication.test.ts`](../examples/05-replication.test.ts) › `"an eligible leader replica takes over when the in-sync set is empty"` — replica 2 is refused and replica 1 becomes leader.
- **Changing the minimum resets the ELR — Trigger:** someone changes `min.insync.replicas` while replicas are missing. **Observable signal:** the `Elr` column is empty after the change. **Blast radius:** if the ISR empties as well, only the last known leader can take over. **Decision/containment rule:** bring the replicas back first and change the setting afterwards. Proof: non-executable — the Kafka documentation of eligible leader replicas describes the reset; our tests do not change the setting while replicas are down.

## Continuity

- **Previous module:** [Module 04: Consumers: Groups, Offsets and Rebalancing](04-consumers-groups-offsets-and-rebalancing.md)
- **Next module:** [Module 06: Transactions and Exactly-Once Processing](06-transactions-and-exactly-once-processing.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 5 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 05](../../../architecture/distributed-systems/modules/05-replication-protocols-and-quorums.md#1-primary-backup-replication) owns the general theory of replication, and optional reading: [distributed-systems · Module 07](../../../architecture/distributed-systems/modules/07-raft-consensus-deep-dive.md#1-raft-roles-and-state-transition-machine) owns Raft.

---

## Interview Drill

<details><summary>1. When is a record committed?</summary>

When every in-sync replica has it and the ISR has at least `min.insync.replicas` members. Only then can consumers read it. See [§ 2](#2-when-a-record-is-committed).
</details>

<details><summary>2. Does `acks=all` with `min.insync.replicas=2` wait for two replicas?</summary>

No. It waits for all replicas that are in sync at that time. The minimum only decides when the write is refused. See [§ 2](#2-when-a-record-is-committed).
</details>

<details><summary>3. Which settings would you choose for payments, and what do they cost?</summary>

Replication factor 3, `min.insync.replicas=2`, `acks=all`, an idempotent producer, replicas in different zones and no unclean election. One broker may fail; writes pause for a few seconds until a new leader is elected. If two fail, writes stop. You pay for three copies and for the delay of the slowest replica in sync. See [§ 2](#2-when-a-record-is-committed).
</details>

<details><summary>4. What happens to unconfirmed records on a crashed leader?</summary>

It depends on the new leader. If it had already copied them, they stay and become committed, although the producer never got an answer; a retry without idempotence then writes a duplicate. If not, the old leader cuts them off when it returns as a follower and finds that the leader epochs differ. See [§ 3](#3-choosing-a-new-leader).
</details>

<details><summary>5. What are eligible leader replicas?</summary>

Replicas whose exit took the ISR below the minimum, or that left it after that. Nothing was committed after they left, so they still have every committed record and can lead safely. See [§ 3](#3-choosing-a-new-leader).
</details>

<details><summary>6. Why does Kafka use in-sync replicas for data and a majority for metadata?</summary>

With in-sync replicas, three copies keep the data through two failures; a majority would need five, which is expensive for large data. The controllers have no one above them that could keep the list of in-sync members, so they vote. Their log is small, and extra copies cost little. See [§ 4](#4-the-controllers-and-kraft).
</details>

<details><summary>7. All controllers are down. What still works?</summary>

Existing leaders keep serving reads and writes. Elections, ISR changes and topic changes wait. If a broker crashes in this state, the partitions it led have no leader. Partitions it followed stop confirming `acks=all` writes, because nobody can remove it from the ISR. See [§ 4](#4-the-controllers-and-kraft).
</details>

<details><summary>8. Producers report errors for ten seconds after a broker crash. Is that a defect?</summary>

No. The controller waits 9 seconds for heartbeats before it elects new leaders. The client should keep retrying longer than that. If your application cannot wait, buffer the work on its side. See [§ 5](#5-try-it-kill-a-leader).
</details>
