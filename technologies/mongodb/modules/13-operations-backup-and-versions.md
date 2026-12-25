# Module 13 — Operations, Backup and Versions

A replica set protects against the loss of a server. It does not protect against a wrong command: a deletion reaches every member in milliseconds. This module is about the things that must be ready before the bad day.

**After this module you can:**

- choose a way to back up, and prove that it works;
- go back to the moment before a mistake;
- read the few numbers that show the health of a server;
- change the version without a stop, and keep a way back;
- plan the end of support for your version.

**You need:** [Module 07](07-transactions-and-guarantees.md) and [Module 08](08-replication.md).

---

## 1. Which backup

Two questions decide:

- **How much may be lost?** With one backup each night, up to a day.
- **How long may the restore take?** Measure it. Nobody knows this number without a test.

| Way | Good for | Not good for |
| --- | --- | --- |
| Atlas backup, Ops Manager, Cloud Manager | Everything, with any point in time | Community edition on your own servers |
| Snapshot of the disk | Large databases, fast restore | Any point in time, unless you also keep the oplog |
| `mongodump` | Small databases, single collections, a move to another place | Large databases, sharded clusters, encrypted collections |

**Snapshot.** Data files and journal must be in the same snapshot. If they are on two volumes, call `db.fsyncLock()` before and `db.fsyncUnlock()` after it. Take it from a secondary member. In a sharded cluster, stop the balancer and take all shards and the config servers at nearly the same time.

**`mongodump`** reads all documents and writes them as BSON files. Indexes are stored only as definitions, so the restore must build them again. This often takes longer than loading the data. It cannot dump collections with Queryable Encryption or CSFLE. Use snapshots for them.

**Rules for every way:**

1. Keep a copy in another account or another place, which the user of the database cannot delete.
2. Restore a backup regularly into an empty server, and let a program check the result.
3. Back up keys, users and configuration too, not only the data.

---

## 2. Back to the moment before the mistake

A copy of a running server takes time. A document that is read first is older than one that is read last. The oplog repairs this: it contains all changes, and each can be applied again without harm ([Module 08](08-replication.md#2-the-log)).

<!-- algorithm: RESTORE lib=../examples/lib/13-point-in-time.ts#restore -->

```text
RESTORE(backup, log, until)
1   if until < backup.ended
2       stop: this backup is too new
3   documents = backup.documents
4   for each entry in log, oldest first
5       // invariant: all entries after backup.started and up to this one are in documents
6       if entry.time > backup.started and entry.time <= until
7           set the value in documents, or delete the document
8   return documents
```

**Optimizations:** The oplog of one day is often much smaller than a full copy, so take a full copy rarely and the oplog often. The price is a longer restore, because each change is applied again. A weekly copy and a daily one are a usual middle.

Implementation: [TypeScript](../examples/lib/13-point-in-time.ts), [Python](../examples/python/lib/point_in_time.py) and [Scala](../examples/scala/lib/PointInTime.scala).

**By hand:**

```bash
# Every night. The oplog of the time of the copy is included.
mongodump --uri "$URI" --oplog --out base

# Often: the entries since the last time.
mongodump --uri "$URI" --db local --collection oplog.rs \
  --query '{"ts":{"$gt":{"$timestamp":{"t":1798092765,"i":1}}}}' --out part
mkdir replay && mv part/local/oplog.rs.bson replay/oplog.bson

# After the mistake: first the copy, then the entries before the limit.
mongorestore --uri "$URI" --drop --oplogReplay base
mongorestore --uri "$URI" --oplogReplay --oplogLimit 1798095123:4 replay
```

`--oplogLimit` is the first entry that is **not** applied. Look for the mistake in the oplog. One command that deletes many documents can be a single entry with a list (`applyOps`). The [live test](../examples/integration/13-operations.test.ts) shows the whole way.

**Do not restore over the running system.** Restore into a new server, compare, and copy back only what is missing. Otherwise you also lose the good changes after the mistake.

**After the mistake, stop what makes it worse:** stop the program, and check that the oplog is long enough. Its oldest entries disappear while you think.

---

## 3. What to watch

| Question | Number | Bad sign |
| --- | --- | --- |
| Do requests wait? | `db.serverStatus().queues.execution`: `queueLength` | More than zero for a long time |
| Does the working set fit into memory? | `wiredTiger.cache`: `bytes read into cache` | Grows with every query |
| Are writes too fast for the disk? | `tracked dirty bytes in the cache` | More than 5 % of the cache for a long time; at 20 % requests must help to write |
| Is a copy behind? | `rs.printSecondaryReplicationInfo()` | More than some seconds |
| How long may a member be away? | `rs.printReplicationInfo()` | Less than your longest repair |
| Are there too many connections? | `connections.current` | Grows without more users |
| Is there enough disk? | Free space | Less than 20 % |
| Which queries cost most? | Log of slow queries, `$queryStats` ([Module 05](05-query-plans-and-performance.md)) | A new shape at the top |

Alarm on the effect first, for example slow answers and errors. Use the numbers above to find the reason.

**A free ticket is not the point.** Since 7.0 the server itself decides how many operations run at the same time. A low number of free tickets is normal. Look at the queue.

**Disk space after a large deletion** stays with the file and is used again. If you need it back, run `compact` on one member after the other.

**The machine:** XFS as the file system, transparent huge pages **on** since 8.0 (before that off), and the clock synchronised. Before an update of Linux, read the production notes: MongoDB 9.0 does not start on kernels from 6.19 to 7.0.13.

---

## 4. A new version

Two things have a version: the **program** and the **data format** (`featureCompatibilityVersion`, FCV). This makes a way back possible.

```mermaid
flowchart TD
  A["Read the compatibility notes, update the drivers"] --> B["Secondary 1: stop, new program, start, wait until it is current"]
  B --> C["Secondary 2: the same"]
  C --> D["Primary: rs.stepDown(), then the same"]
  D --> E["Some days with the new program and the old format: way back is open"]
  E --> F["setFeatureCompatibilityVersion: new functions, way back is hard"]
```

<!-- algorithm: UPGRADE lib=../examples/lib/13-rolling-upgrade.ts#RollingUpgrade -->

```text
UPGRADE(set, version)
1   for each member m, the primary last
2       // invariant: more than half of the members run, and all of them understand the data format
3       if m is the primary
4           step down
5       stop m, replace the program, start m
6       wait until m has all changes
7   wait some days, and watch
8   if every member has the new version
9       data format of the set = version
```

**Optimizations:** Two members of a set with five can change at the same time, because three remain. The price is that no further member may fail. A fresh member that copies all data is a third way; it also makes the files small, but it needs hours.

Implementation: [TypeScript](../examples/lib/13-rolling-upgrade.ts), [Python](../examples/python/lib/rolling_upgrade.py) and [Scala](../examples/scala/lib/RollingUpgrade.scala). A [model](../examples/tla/13-rolling-upgrade.tla.ts) tries every order of the steps.

**The path.** To 9.0 you come from 8.0 or 8.3. From 7.0 you go to 8.0 first, and set its data format, before you go on. No major version can be skipped.

**The way back.** While the data format is old, replace the program again. After the change of the format, you must first remove everything that the old version does not know. You can go back only one version. For example, one collection with the validation level `constraint` ([Module 03](03-data-modeling.md#6-rules-that-the-server-checks)) is enough for the error `CannotDowngrade`. The message names the collection.

**In a sharded cluster** the order is: stop the balancer, config servers, shards, `mongos`, start the balancer, data format.

**Protect the program.** With the stable API the driver says which behaviour it expects:

```javascript
new MongoClient(uri, { serverApi: { version: '1', strict: true } });
```

A strict client gets an error for commands that can change, for example `distinct`. This finds such commands in the tests and not after an update.

---

## 5. Then vs now

### Version history

| Version | Date | What changed the work | End of support |
| --- | --- | --- | --- |
| 3.0 | March 2015 | The storage engine WiredTiger; default since 3.2 | 2018 |
| 3.4 | November 2016 | Views, language rules for sorting, `Decimal128` | January 2020 |
| 3.6 | November 2017 | Change streams, sessions, listens only on localhost | April 2021 |
| 4.0 | June 2018 | Transactions in a replica set | April 2022 |
| 4.2 | August 2019 | Transactions across shards, `$merge`, wildcard indexes | April 2023 |
| 4.4 | July 2020 | Hidden indexes, `$unionWith`, a shard key can get more fields | February 2024 |
| 5.0 | July 2021 | Time series, resharding, window functions, stable API, `w: "majority"` by default | October 2024 |
| 6.0 | July 2022 | Images before and after in change streams, `$densify`, `$fill` | July 2025 |
| 7.0 | August 2023 | Queryable Encryption for equal values, `$$USER_ROLES`, own limit for running operations | August 2027 |
| 8.0 | October 2024 | Ranges in encrypted fields, config shard, `moveCollection`, query settings, `$rankFusion` | October 2029 |
| 8.2 | September 2025 | First minor release for your own servers | July 2026 |
| 8.3 | May 2026 | `$scoreFusion` | October 2029 |
| 9.0 | September 2026 | Parts of texts in encrypted fields, the validation level `constraint`, one collection for time series | October 2031 |

The dates are for Enterprise Advanced on your own servers. In Atlas some versions end earlier.

**What the numbers mean now.** In `9.0.9`, 9 is the major version and the last 9 is the patch. Since 9.0, your own servers get one minor release a year (`x.5`). All other minor releases exist only in Atlas with automatic updates.

| Then | Now |
| --- | --- |
| Going back was a restore from backup | One version back is supported since 8.3, also between minor releases |
| Transparent huge pages off | On since 8.0 |
| Number of parallel operations fixed at 128 | Chosen by the server since 7.0 |
| `mongo` as the shell | `mongosh`; the old shell was removed in 6.0 |

**Pitfall when you mix both.** Between the first and the last member, the set runs with two versions. Do not start large index builds, resharding or a new version of your program in this time.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The backup that nobody had restored**

- **Naive assumption / failure mode:** `mongodump` runs each night, and its exit code is 0, so the database is safe.
- **Mechanism and observable signal:** After a failure the restore needs 31 hours, because 40 indexes must be built again; the company had promised 4 hours.
- **Production practice and trade-off:** Snapshots of a secondary for the fast way, a dump each week for single collections, and a restore each month with a measured time; this needs a second server for some hours.

**Case 2: The update without a way back**

- **Naive assumption / failure mode:** A script replaces the program on all members and sets the data format directly afterwards, so that the work is finished.
- **Mechanism and observable signal:** A day later one report is ten times slower; the old version does not start, because it does not know the data format.
- **Production practice and trade-off:** The data format waits for two weeks, with the slowest queries compared before and after; the new functions come later.

## Expert and Niche Boundary Cases

- **A backup that is too new — Trigger:** the wanted moment is before the end of the copy. **Observable signal:** the copy already contains the mistake. **Blast radius:** this restore. **Decision/containment rule:** take the copy before it, and apply more of the oplog. Proof: [`../examples/13-point-in-time.test.ts`](../examples/13-point-in-time.test.ts) › `"a backup that ended after the mistake cannot go back before it"`.
- **The forgotten member — Trigger:** the data format is changed while an old member is switched off. **Observable signal:** this member does not start any more. **Blast radius:** one copy of the data, and the majority if another one fails. **Decision/containment rule:** check the version of every member in the configuration, also of those that are off. Proof: [`../examples/13-rolling-upgrade.test.ts`](../examples/13-rolling-upgrade.test.ts) › `"a stopped member with the old version also blocks the new format"`.
- **Two members at once — Trigger:** the script does not wait for the first member. **Observable signal:** no primary, and all writes fail. **Blast radius:** the whole set. **Decision/containment rule:** wait for the state `SECONDARY` and a small delay before the next one. Proof: [`../examples/13-rolling-upgrade.test.ts`](../examples/13-rolling-upgrade.test.ts) › `"a second member cannot stop while the first one is down"`.
- **A dump without `--oplog` — Trigger:** the database is in use during the dump. **Observable signal:** an order without its payment after the restore. **Blast radius:** all relations between documents. **Decision/containment rule:** always use `--oplog` for a full dump of a replica set. Proof: [`../examples/13-point-in-time.test.ts`](../examples/13-point-in-time.test.ts) › `"a copy that took some time becomes correct with the oplog"`.

## Continuity

- **Previous module:** [Module 12: Security and Encryption](12-security-and-encryption.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 13, the last one of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 06](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md) explains journals and recovery in general.

---

## Interview Drill

<details><summary>1. Why is a replica set not a backup?</summary>

It copies every change, also a wrong deletion. A backup keeps an older state. See [§ 1](#1-which-backup).
</details>

<details><summary>2. When is <code>mongodump</code> the wrong choice?</summary>

For large databases, sharded clusters and encrypted collections. The restore must build all indexes again. See [§ 1](#1-which-backup).
</details>

<details><summary>3. How do you go back to one minute before a mistake?</summary>

Restore the last copy that ended before it, and apply the oplog up to the entry of the mistake. Do it on a new server. See [§ 2](#2-back-to-the-moment-before-the-mistake).
</details>

<details><summary>4. What does <code>--oplog</code> do in <code>mongodump</code>?</summary>

It also stores the changes during the copy. With them, all collections show the same moment. See [§ 2](#2-back-to-the-moment-before-the-mistake).
</details>

<details><summary>5. Which numbers tell you that a server is overloaded?</summary>

Waiting operations in the queue, many changed bytes in the cache, and growing delay of the copies. See [§ 3](#3-what-to-watch).
</details>

<details><summary>6. What is the feature compatibility version?</summary>

The version of the data format. It stays old after an update, until you change it. This keeps the way back open. See [§ 4](#4-a-new-version).
</details>

<details><summary>7. In which order do you update the members of a set?</summary>

The secondaries one after the other, then the primary after `rs.stepDown()`. See [§ 4](#4-a-new-version).
</details>

<details><summary>8. How do you come from 7.0 to 9.0?</summary>

First to 8.0 with its data format, then to 9.0. A major version cannot be skipped. See [§ 4](#4-a-new-version).
</details>
