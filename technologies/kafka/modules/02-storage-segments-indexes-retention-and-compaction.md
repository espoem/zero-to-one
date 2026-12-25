# Module 02 — Storage: Segments, Indexes, Retention and Compaction

A partition is a directory of files on a broker's disk. This module opens those files. It explains why sequential writes are fast, how the broker finds an offset, and when records disappear.

**After this module you can:**

- name the files of a partition and read them with `kafka-dump-log.sh`;
- decode a record batch byte by byte;
- predict when retention or compaction really removes a record;
- choose a cleanup policy for a topic.

**You need:** [Module 01](01-event-log-first-cluster-and-tools.md).

---

## 1. What is on disk

Partition 0 of the topic `orders` from Module 01 is the directory `orders-0`:

```console
$ ls -l /var/lib/kafka/data/orders-0
10485760  00000000000000000000.index
     126  00000000000000000000.log
10485756  00000000000000000000.timeindex
       8  leader-epoch-checkpoint
      43  partition.metadata
```

A log is divided into **segments**. Each segment has a `.log` file with the records and two index files. The file name is the **base offset**, the offset of the first record the segment may contain, padded to 20 digits. The newest segment is the **active segment**. Kafka appends only to that one.

The other two files belong to the partition, not to a segment. `leader-epoch-checkpoint` records at which offset each leader took over, which replicas need after a failure (Module 05). `partition.metadata` holds the ID of the topic.

```mermaid
flowchart LR
    S1["Segment 0<br/>offsets 0 to 999<br/>closed"] --> S2["Segment 1000<br/>offsets 1000 to 1999<br/>closed"] --> S3["Segment 2000<br/>offsets 2000 and later<br/>active"]
    W["New records"] --> S3
```

The two index files look large because Kafka reserves their full size (`segment.index.bytes`, 10 MiB) for the active segment and cuts them to their real size when the segment closes. They are sparse files, so they use little actual disk space.

A segment closes and a new one begins (the segment **rolls**) when the first of these happens:

- the file would exceed `segment.bytes`, by default 1 GiB;
- the segment is older than `segment.ms`, by default 7 days;
- an index file is full.

Kafka checks these limits when a new record arrives, so a topic without new records does not roll its active segment by age. Remember the word _active_: compaction never touches that segment, and most "why is the old value still there?" questions end here.

---

## 2. The record batch

Producers send records in batches, and the broker writes each batch to disk almost unchanged. Consumers receive the same bytes. The current format has the version number (`magic`) 2. All numbers in the header are big-endian and, except for the CRC, signed.

| Bytes | Field                  | Meaning                                                      |
| ----: | ---------------------- | ------------------------------------------------------------ |
|   0–7 | `baseOffset`           | Offset of the first record; set by the broker                |
|  8–11 | `batchLength`          | Length of everything after this field                        |
| 12–15 | `partitionLeaderEpoch` | Which leader wrote the batch; set by the broker              |
|    16 | `magic`                | 2                                                            |
| 17–20 | `crc`                  | CRC-32C of all bytes from `attributes` to the end            |
| 21–22 | `attributes`           | Compression, timestamp type, transactional and control flags |
| 23–26 | `lastOffsetDelta`      | Offset of the last record minus `baseOffset`                 |
| 27–34 | `baseTimestamp`        | Timestamp of the first record                                |
| 35–42 | `maxTimestamp`         | Largest timestamp in the batch                               |
| 43–50 | `producerId`           | Identifies an idempotent producer, otherwise −1              |
| 51–52 | `producerEpoch`        | Version of that producer ID                                  |
| 53–56 | `baseSequence`         | Sequence number of the first record                          |
| 57–60 | `recordsCount`         | Number of records                                            |

The records follow. Each stores its timestamp and offset as a difference from the batch header, in a variable-length encoding. The encoding is a _varint_: seven bits per byte, and a set highest bit means that another byte follows. Before that, _ZigZag_ maps 0, −1, 1, −2 to 0, 1, 2, 3, so small negative numbers stay short as well. A small record therefore costs only a few bytes beyond its key and value. In order, a record holds: length, attributes (unused), timestamp difference, offset difference, key length, key, value length, value, number of headers, headers. A length of −1 means `null`.

Three design decisions are worth noticing:

- **The broker can assign offsets without touching the records.** It writes `baseOffset` into the header, and every record offset follows from it. That field and the leader epoch lie outside the CRC, so the checksum stays valid.
- **Compression covers all records of a batch together.** Similar records compress well in a group. A batch of one record gains almost nothing.
- **The producer fields allow the broker to detect retries.** [Module 03, § 4](03-producers-partitioning-batching-and-idempotence.md#4-acknowledgements-retries-and-idempotence) uses them.

You can check a real file:

```console
$ kafka-dump-log.sh --files /var/lib/kafka/data/orders-0/00000000000000000000.log --print-data-log
baseOffset: 0 lastOffset: 2 count: 3 baseSequence: 0 lastSequence: 2 producerId: 0 producerEpoch: 0 … position: 0 size: 126 magic: 2
| offset: 0 keySize: 7 valueSize: 7 sequence: 0 headerKeys: [] key: order-2 payload: created
| offset: 1 keySize: 7 valueSize: 7 sequence: 1 headerKeys: [] key: order-3 payload: created
| offset: 2 keySize: 7 valueSize: 9 sequence: 2 headerKeys: [] key: order-2 payload: cancelled
```

The header takes 61 of the 126 bytes. The three records with 44 bytes of keys and values take the other 65.

This track also has its own decoder, [`decodeRecordBatch`](../examples/lib/02-record-batch.ts). A [live test](../examples/integration/02-storage.test.ts) runs it on a segment file that a real broker wrote. Reading that code is the quickest way to understand the format.

---

## 3. Why writing to disk is fast enough

**Appends are sequential.** The broker always writes to the end of a file. Disks and SSDs handle that far better than scattered small writes.

**The page cache does the caching.** Kafka writes to the file system and leaves the data in the operating system's page cache. Consumers that keep up read recent data from memory, without a disk read. This is why a broker needs a modest Java heap and plenty of free memory.

**Data can go from the page cache to the network directly.** Consumers get the same bytes that are on disk, so the broker can use the `sendfile` system call and avoid copying them through its own memory. With TLS the broker must encrypt the data first, so this shortcut does not apply.

By default Kafka does **not** force each write to the disk. `log.flush.interval.messages` is practically infinite, and the operating system decides when to write. After a power failure, a single broker can lose records it had already confirmed. Kafka's answer is replication: a record that three brokers in separate failure zones have received survives the crash of one of them. Module 05 explains the exact rule.

After an unclean shutdown the broker scans the end of the log, checks every CRC and cuts the file at the first damaged batch.

---

## 4. Finding an offset: the sparse index

A consumer asks for offset 1 742. Where in the file is it? An index entry for each record would be large. Kafka instead writes one entry for about every 4 096 bytes of data (`index.interval.bytes`). An entry holds an offset and a byte position.

The broker works in three steps:

1. It selects the segment with the largest base offset that is not above the target.
2. It searches the index for the last entry that is not above the target.
3. It reads the log file from that position until it reaches the target.

<!-- algorithm: SPARSE-INDEX-LOOKUP lib=../examples/lib/02-sparse-index.ts#sparseIndexLookup -->

```text
SPARSE-INDEX-LOOKUP(entries, baseOffset, target)
1   low ← 1; high ← length(entries) + 1
2   while low < high do
3       // invariant: entries before low have offset ≤ target; entries from high on have offset > target
4       middle ← ⌊(low + high) / 2⌋
5       if entries[middle].offset ≤ target then low ← middle + 1
6       else high ← middle
7   if low = 1 then return (baseOffset, position 0)
8   return entries[low − 1]
```

Entries are counted from 1 here and from 0 in the code. With $n$ entries the search needs $O(\log n)$ steps, followed by a scan of about one index interval.

**Optimizations:** the index is sparse, which keeps it small enough to stay in memory; the price is a short scan after each lookup. Kafka maps the index file into memory, so the operating system loads only the pages it needs. The real broker first searches the newest entries, because most consumers read near the end; this avoids loading cold pages and costs one extra comparison for old offsets.

The implementation is [`sparseIndexLookup`](../examples/lib/02-sparse-index.ts); a property test compares it with a linear search. Ports: [Python](../examples/python/lib/sparse_index.py) and [Scala](../examples/scala/lib/SparseIndex.scala).

The `.timeindex` file maps timestamps to offsets in a similar way. It answers "what is the first offset with a timestamp of 14:00 or later?", which you need when you reset a consumer to a point in time.

---

## 5. Retention: deleting old segments

With `cleanup.policy=delete`, the default, Kafka removes whole segments. It never removes single records from a segment. The oldest segment is deleted when:

- its **largest** timestamp is older than `retention.ms` (default 7 days); or
- the partition would still hold at least `retention.bytes` (default unlimited) without that segment.

This includes the active segment. When its newest record is too old, the broker starts an empty segment and deletes the full one. A topic that receives no more records therefore becomes empty after the retention time.

This has practical consequences:

- **Data lives longer than the setting says.** The first record in a segment waits until the last one is old enough. With `segment.ms` and `retention.ms` both at 7 days, a record in a topic with little but steady traffic can stay for about two weeks. If a law gives you a deadline, plan for segment age plus retention.
- **Every new record postpones the deletion of its segment.** A [live test](../examples/integration/02-storage.test.ts) with a retention of one second shows it: while records keep arriving, nothing is deleted; after the last one, everything goes.
- **One wrong timestamp keeps a segment alive.** Producers set the timestamp by default (`message.timestamp.type=CreateTime`). Since 4.0 a broker refuses timestamps more than one hour in the future, which prevents the worst case.
- **`retention.bytes` applies to each partition.** A topic with 12 partitions and 10 GiB may use 120 GiB, times the replication factor.
- **Deletion has two steps.** The files are first renamed to `.deleted` and removed after `file.delete.delay.ms`, one minute by default.

Consumers do not influence any of this. A group that falls behind loses data without a warning from the broker.

> [!NOTE]
> Since 4.0 the smallest allowed `segment.bytes` is 1 MiB. Older tutorials use a few hundred bytes to make segments roll quickly; Kafka 4.4 answers `Value must be at least 1048576`. Use a short `segment.ms` in experiments.

---

## 6. Compaction: keeping the latest value of each key

Some topics describe state, not events: the current address of customer 7, the current price of product 12. For them only the last record of each key matters. `cleanup.policy=compact` keeps at least the newest record of every key and removes older ones in the background.

```mermaid
flowchart LR
    subgraph Before["Before cleaning"]
        A0["0 a=1"] --> A1["1 a=2"] --> A2["2 a=3"] --> A3["3 b=1"] --> A4["4 c=1<br/>active segment"]
    end
    subgraph After["After cleaning"]
        B2["2 a=3"] --> B3["3 b=1"] --> B4["4 c=1<br/>active segment"]
    end
    Before ==> After
```

Records keep their offsets and their order, so the log gets gaps. A consumer that asks for offset 0 simply receives offset 2. Code that expects `offset + 1` for the next record is wrong on a compacted topic.

**Deleting a key.** A record with a key and a `null` value is a **tombstone**. It says that the key no longer exists. The tombstone itself is removed later, but not before `delete.retention.ms` (one day by default) has passed since the cleaner first kept it. Consumers need that time to see the deletion.

<!-- algorithm: COMPACT-LOG lib=../examples/lib/02-compaction.ts#compactLog -->

```text
COMPACT-LOG(records, activeBase, now, deleteRetention)
1   latest ← empty map
2   for each record r with r.offset < activeBase, in offset order do
3       // invariant: latest[k] is the highest offset of key k read so far
4       latest[r.key] ← r.offset
5   kept ← empty list
6   for each record r in offset order do
7       // invariant: kept is in offset order and replays to the same final state as the prefix read so far, except for keys whose newer record is still ahead
8       if r.offset ≥ activeBase then append r to kept
9       else if latest[r.key] ≠ r.offset then skip r
10     else if r.value ≠ NULL then append r to kept
11     else if r has no delete horizon then
12         r.horizon ← now + deleteRetention; append r to kept
13     else if now < r.horizon then append r to kept
14  return kept
```

Both passes are linear in the number of records.

**Optimizations:** the real cleaner stores a 16-byte hash of each key instead of the key, so an entry takes 24 bytes together with its offset; the default buffer of 128 MiB is shared by the cleaner threads and limits how many different keys one pass can handle. The cleaner picks the partition with the largest share of uncleaned data first, which gives the most space for each byte read, but a quiet partition may wait. It copies segments in groups and replaces them one by one, so it needs extra disk space for about one segment, not for the entire log.

The implementation is [`compactLog`](../examples/lib/02-compaction.ts), with ports in [Python](../examples/python/lib/compaction.py) and [Scala](../examples/scala/lib/Compaction.scala). A [live test](../examples/integration/02-storage.test.ts) shows the same result on a real broker.

**When does it run?** The cleaner looks at a partition when the uncleaned part reaches `min.cleanable.dirty.ratio`, by default half of the log. It never cleans the active segment. Therefore:

- duplicates of a key are normal; compaction promises the last value, not a single value;
- a small topic may never be compacted, because its data stays in the active segment. `max.compaction.lag.ms` also limits the age of that segment, but a segment rolls only when a new record arrives, so a topic without traffic keeps its old values;
- every record needs a key; the broker refuses records without one.

---

## 7. Choosing a cleanup policy

| The topic holds | Policy | Settings to decide |
| --- | --- | --- |
| Events: orders placed, clicks, logs | `delete` | `retention.ms`, `retention.bytes` |
| Current state per key: prices, settings, table changes | `compact` | `max.compaction.lag.ms`, `delete.retention.ms` |
| State that also expires, such as sessions | `compact,delete` | both groups |

With `compact,delete` a key that nobody updates disappears after the retention time, even though it was the latest value. That is right for sessions and wrong for a customer table.

A compacted topic lets a new consumer rebuild the entire current state by reading from offset 0. Consumers need the tombstones for that: a consumer that takes longer than `delete.retention.ms` to read the topic can see a value, miss its deletion and keep a deleted customer in its copy.

**Personal data.** To delete one customer from a compacted topic, write a tombstone, limit `max.compaction.lag.ms` and make sure that the partition keeps receiving records. In a `delete` topic you cannot remove a single record. Teams keep the retention short, store only a reference to the personal data, or encrypt each customer's data with a key they can destroy.

---

## 8. Then vs now

| Topic | Then | Now (4.4) | Consequence |
| --- | --- | --- | --- |
| Record format | Versions 0 and 1; one header per record | Version 2 with batch headers; it is the only format written since 4.0 | Settings such as `log.message.format.version` are gone |
| Smallest `segment.bytes` | 14 bytes | 1 MiB (since 4.0) | Test configurations with tiny segments fail |
| Timestamps in the future | Accepted | Refused when more than 1 hour ahead (since 4.0) | Fix producer clocks before the upgrade |
| Old data | Only on broker disks | Can move to object storage with tiered storage | See Module 13 |

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: One hour of retention, one week of data**

- **Naive assumption / failure mode:** A team sets `retention.ms` to one hour on a small topic and tells the auditors that data older than an hour is gone.
- **Mechanism and observable signal:** A few records arrive every hour, so the newest record of the open segment is never old enough, and the segment stays open for up to seven days because it never reaches 1 GiB; `kafka-dump-log.sh` still prints records from last week.
- **Production practice and trade-off:** Set `segment.ms` together with `retention.ms` and state the sum of both, plus a few minutes for the check interval and the delayed file deletion, as the real limit; shorter segments mean more files and more open file handles.

**Case 2: A deleted customer returns**

- **Naive assumption / failure mode:** A service updates its copy of the customer table from a compacted topic once a week, without clearing the copy first, and trusts that the topic always tells the entire story.
- **Mechanism and observable signal:** The service had copied the customer earlier; the tombstone was written and cleaned between two runs, so the next run never sees the deletion and the table holds more keys than the topic.
- **Production practice and trade-off:** Keep consumers running so that their delay stays below `delete.retention.ms`, or build the table from empty on every run; a longer tombstone retention costs disk space and slows full reads.

## Expert and Niche Boundary Cases

- **Tombstone at its horizon — Trigger:** the cleaner runs again after `delete.retention.ms` has passed since the pass that first kept a tombstone. **Observable signal:** the key disappears from the log entirely. **Blast radius:** any consumer that has not yet read that offset never learns about the deletion. **Decision/containment rule:** alert when a state consumer's delay passes half of `delete.retention.ms`. Proof: [`../examples/02-storage.test.ts`](../examples/02-storage.test.ts) › `"a tombstone survives until its delete horizon and then disappears"` — the record exists one millisecond before the horizon and is gone at the horizon.
- **Leader epoch changes without a new checksum — Trigger:** a broker writes the leader epoch into a batch that a producer already protected with a CRC. **Observable signal:** `kafka-dump-log.sh` reports a valid CRC with any leader epoch. **Blast radius:** a tool that computes the CRC over the entire batch reports every batch as corrupt. **Decision/containment rule:** compute CRC-32C from the `attributes` field to the end only. Proof: [`../examples/02-storage.test.ts`](../examples/02-storage.test.ts) › `"the CRC covers the records but not the partition leader epoch"` — a new epoch decodes, a changed record byte is refused.
- **Clean log, wrong expectation about the active segment — Trigger:** a program assumes that a compacted topic holds one record per key. **Observable signal:** two values of a key arrive, the newer one from the active segment. **Blast radius:** code that inserts instead of overwriting fails or creates duplicates. **Decision/containment rule:** always apply records as "set this key to this value". Proof: [`../examples/02-storage.test.ts`](../examples/02-storage.test.ts) › `"compaction preserves the final state, the order and the active segment"` — records at or above the active base offset stay untouched for random input.

## Continuity

- **Previous module:** [Module 01: Event Log, First Cluster and Command-Line Tools](01-event-log-first-cluster-and-tools.md)
- **Next module:** [Module 03: Producers: Partitioning, Batching and Idempotence](03-producers-partitioning-batching-and-idempotence.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 2 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 02](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#3-append-only-storage-engines-log-structured-merge-trees-lsm) owns append-only storage engines in general, including compaction in LSM trees, which solves a related problem in a different way.

---

## Interview Drill

<details><summary>1. Why can Kafka write every record to disk and still be fast?</summary>

It appends to the end of a file, lets the page cache hold recent data, and handles records in batches. Consumers that keep up are served from memory, and without TLS the broker can send bytes from the page cache to the network without copying them through its own memory. It does not flush each write; it relies on replication for durability. See [§ 3](#3-why-writing-to-disk-is-fast-enough).
</details>

<details><summary>2. How does the broker find offset 1 742 in a large partition?</summary>

It picks the segment by base offset, does a binary search in the segment's sparse index, and scans the log file from the position found. See [§ 4](#4-finding-an-offset-the-sparse-index).
</details>

<details><summary>3. Retention is one day. Why is a three-day-old record still there?</summary>

Kafka deletes whole segments, and a segment counts as old when its newest record is old. The record shares a segment with newer ones, often the active segment of a topic with little traffic. Reduce `segment.ms` as well. See [§ 5](#5-retention-deleting-old-segments).
</details>

<details><summary>4. What exactly does log compaction guarantee?</summary>

At least the last value of each key that is not deleted stays in the log, records keep their order, and offsets never change. It does not guarantee one record per key. `max.compaction.lag.ms` limits how long old values stay, as long as new records keep arriving and close the active segment. See [§ 6](#6-compaction-keeping-the-latest-value-of-each-key).
</details>

<details><summary>5. Why does Kafka keep tombstones for a while?</summary>

Consumers must be able to read the deletion. If the tombstone vanished with the old values, a consumer that already stored the value would never learn that the key was deleted. The time is `delete.retention.ms`. See [§ 6](#6-compaction-keeping-the-latest-value-of-each-key).
</details>

<details><summary>6. How can the broker assign offsets without recomputing the checksum?</summary>

Record offsets are stored as differences from `baseOffset`. The broker sets only `baseOffset` and the leader epoch, and both lie outside the bytes the CRC covers. If the topic uses broker timestamps or another compression, the broker does rewrite the batch and its CRC. See [§ 2](#2-the-record-batch).
</details>

<details><summary>7. A user asks you to erase their data from Kafka. What are your options?</summary>

In a compacted topic whose key identifies the user, write a tombstone and limit the compaction delay; new records must arrive so that the active segment closes. If the key itself is personal data, the tombstone must also go, after `delete.retention.ms`. In a topic with time-based retention you cannot remove one record, so plan ahead: short retention, references instead of personal data, or a separate encryption key per user that you can destroy. See [§ 7](#7-choosing-a-cleanup-policy).
</details>
