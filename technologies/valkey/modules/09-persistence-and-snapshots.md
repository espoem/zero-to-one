# Module 09 — Persistence and Snapshots

Valkey works in memory, but it can write to disk in two ways: a snapshot from time to time, and a log of every change. This module shows what each of them loses in a crash, how a snapshot can be correct while clients go on writing, and how the server takes one without a second process.

**After this module you can:**

- say for a given configuration which writes a crash can lose;
- choose between snapshot, log, both or neither;
- explain why the memory grows during a save, and what to do about it;
- make a backup and restore it without destroying the data.

**You need:** [Module 03](03-expiry-eviction-and-memory.md). The live tests stop servers with a kill signal, so they use two servers of their own.

---

## 1. What can you lose?

| Setting                     | The process crashes                | The power fails           |
| --------------------------- | ---------------------------------- | ------------------------- |
| No persistence              | Everything                         | Everything                |
| Snapshot (the default)      | Everything since the last snapshot | The same                  |
| Log, `appendfsync everysec` | Normally nothing that was answered | About one second          |
| Log, `appendfsync always`   | Nothing that was answered          | Nothing that was answered |

The middle column surprises many people. With the log, the server hands each change to the operating system before it answers. If only the process dies, the operating system still has the data. Only if the whole machine dies, the data that were not on the disk are lost. Our live test kills the process right after 500 increments, and all 500 are there.

There is one exception with `everysec`. If the disk is so slow that the last sync still runs, the server waits up to two seconds with this step and goes on answering. A kill in this time loses these answered writes. `aof_delayed_fsync` in `INFO persistence` counts the times when the two seconds were not enough.

The loss of a whole **machine** with its disk is a different question. For that you need a replica ([Module 10](10-replication-and-sentinel.md)) and a backup in another place.

---

## 2. The snapshot (RDB)

The server writes all data into one compact file, `dump.rdb`.

```text
save 3600 1 300 100 60 10000      the default: after an hour with 1 change,
                                  5 minutes with 100, or 1 minute with 10,000
BGSAVE                            now, in the background
SAVE                              now, and everybody waits
LASTSAVE                          time of the last successful one
```

**Good:** a small file, a fast start, easy to copy as a backup. **Bad:** the time between two snapshots.

If a snapshot fails, for example because the disk is full, the server **refuses all writes** with the error `MISCONF`. This is on purpose. Otherwise you would notice only after the next crash that nothing was saved for weeks. For a pure cache set `save ""`, and the problem cannot occur.

---

## 3. How a snapshot stays consistent

A snapshot of 10 GB takes a while. In the meantime clients change data. Still the file must show **one moment**, not a mix of old and new. There are two ways.

### With a copy of the process

`fork()` makes a second process that sees the same memory. Nothing is copied at first. Only when the server changes a memory page, the operating system copies this page for the other process. This is called **copy-on-write**.

Two costs come with it:

- **Memory.** If clients change a large part of the data during the save, up to twice the memory is needed.
- **A pause.** Copying the page table takes time. With many gigabytes the server stands still for a moment, shown as `latest_fork_usec` in `INFO stats`.

### Without a copy, since 9.2

```text
forkless-infrastructure-enabled yes       only at the start; 4 more bytes per key
forkless-policy prefer-forkless           can be changed later
```

A thread in the same process walks through the keys. If a client wants to change a key that the thread has not saved yet, the key is saved first. The client waits for this moment.

<!-- algorithm: SNAPSHOT lib=../examples/lib/09-snapshot.ts#SnapshotStore -->

```text
SNAPSHOT(store)
1  waiting ← all keys at this moment; file ← empty
2  while waiting is not empty do
3      // invariant: file ∪ (values of waiting) = the state at line 1
4      take a key k from waiting and write (k, store[k]) to file
5  return file

WRITE(k, value), called by clients at any time
1  if k ∈ waiting then remove k from waiting and write (k, store[k]) to file
2  store[k] ← value
```

**Optimizations:** no second process, so the memory stays almost the same and there is no pause at the start. Only a write to a key that is not saved yet can wait, and reading never waits. The price: a large key makes its writer wait longer, and each key needs four more bytes all the time.

The model exists in [TypeScript](../examples/lib/09-snapshot.ts), [Python](../examples/python/lib/snapshot.py) and [Scala](../examples/scala/lib/Snapshot.scala). A [model check](../examples/tla/09-snapshot.tla.ts) changes and deletes keys at every possible moment.

**It is a preference, not a promise.** The server still uses `fork()` when a module does not support the new way, or while it receives slots in a cluster. The rewrite of the log also still uses `fork()`. So do not halve your spare memory because of this setting. `rdb_last_bgsave_type` in `INFO persistence` shows what really happened.

---

## 4. The append-only file

With `appendonly yes` the server writes each change to a log. After a restart it runs the log again.

| `appendfsync`        | When the data go to the disk       | Cost                           |
| -------------------- | ---------------------------------- | ------------------------------ |
| `always`             | Before the answers of each round   | Every round waits for the disk |
| `everysec` (default) | Once per second, by a thread       | Small                          |
| `no`                 | When the operating system wants to | None                           |

A counter that was raised a million times needs a million entries but only one number. So the server **rewrites** the log now and then: as soon as it has doubled in size since the last time, and is larger than 64 MB.

<!-- algorithm: APPEND-LOG lib=../examples/lib/09-append-log.ts#AppendLog -->

```text
APPEND-LOG(base, files)
1  // invariant: base, then all files in order = every synced change exactly once
2  on a change: apply it in memory and append it to the last file
3  on REWRITE:
4      sync the last file, then start a new empty file
5      in the background: newBase ← the data at this moment
6      when newBase is complete, in one step:
7          base ← newBase; files ← [the file from line 4]
8  on start: load base, then run all files in order
```

**Optimizations:** the base is written in the format of a snapshot, which loads much faster than commands. Changes during the rewrite go to only one file, so nothing has to be written twice. If the rewrite fails, the old base and all files are still valid. The price: the disk needs room for the old and the new version at the same time.

In our live test 10,000 increments shrink to a few hundred bytes. The model is in [TypeScript](../examples/lib/09-append-log.ts), [Python](../examples/python/lib/append_log.py) and [Scala](../examples/scala/lib/AppendLog.scala). A [model check](../examples/tla/09-append-log.tla.ts) lets the power fail at every step.

**One important write.** `WAITAOF 1 0 1000` waits up to a second until all writes of this connection are on the local disk. The reply `[1, 0]` means: on this disk yes, on no replica. So you pay for safety only where you need it.

If the last entry was only half written, the server cuts it off and starts. If the log is damaged in the middle, it refuses to start. Copy the files first, then use `valkey-check-aof`. With `--fix` it cuts off everything after the damage.

---

## 5. Which one?

| Your data | Setting |
| --- | --- |
| Cache, can be built again | None: `save ""`, `appendonly no` |
| Sessions, counters; a few minutes may be lost | Snapshot |
| Queues, orders, locks with tokens | Log with `everysec`, plus snapshots as backup |
| May never be lost | Log with `always` and a replica, or better a database on disk |

### Turn on the log without losing everything

This is the most dangerous step in this module. You have a server with a snapshot, write `appendonly yes` into the file, and restart. The server looks for the log, finds none, and starts **empty**. It does not read the snapshot.

The right order:

1. `CONFIG SET appendonly yes` on the running server. It writes a log with all present data.
2. Wait until `aof_rewrite_in_progress` is 0 and `aof_last_bgrewrite_status` is `ok`.
3. `CONFIG REWRITE`, or change the file, so that the setting stays after a restart.

### Backup and restore

Copy `dump.rdb` at any time. The server never changes this file, it replaces it with a finished new one. Send the copy to another place.

To restore: stop the server, put the file into the data folder, start with `appendonly no`, check the data, and then turn on the log as above. Test this once per quarter. A backup that was never restored is only a hope.

---

## 6. Then vs now

| Then | Now |
| --- | --- |
| Always `fork()`, and a rule "keep half of the memory free" | Snapshot without `fork()` since 9.2, if you turn it on; the rewrite of the log still needs `fork()` |
| One log file; changes during a rewrite were kept in memory and written twice | A base and several files with a manifest, since version 7 |
| "The log loses a second" as a rule for everything | `WAITAOF` for single important writes, since 7.2 |

A file that was written by a new version may be unreadable for an older one. So make a backup before an upgrade ([Module 12](12-operations-security-and-migration.md)).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Killed while saving**

- **Naive assumption / failure mode:** A server has 16 GB, `maxmemory` is 14 GB, and everything runs well for months.
- **Mechanism and observable signal:** During a big import a snapshot starts; changed pages are copied, the memory goes past 16 GB, and the operating system kills the server; the kernel log shows `Out of memory`.
- **Production practice and trade-off:** Leave room for the copies, or turn on forkless snapshots and move the rewrite of the log to quiet hours; free memory costs money, and forkless makes some writes wait.

**Case 2: Empty after the improvement**

- **Naive assumption / failure mode:** An engineer adds `appendonly yes` to the file "for more safety" and restarts the server.
- **Mechanism and observable signal:** The server starts within a second, `DBSIZE` is 0, and the next snapshot overwrites the old file with an empty one.
- **Production practice and trade-off:** Turn the log on with `CONFIG SET` while the server runs, and copy the snapshot before every restart; it takes minutes instead of seconds.

**Case 3: The shop that could only read**

- **Naive assumption / failure mode:** Nobody watches the disk, because Valkey "is in memory".
- **Mechanism and observable signal:** The disk is full, a snapshot fails, and all writes return `MISCONF`; reading works, so the health check stays green.
- **Production practice and trade-off:** Alert on `rdb_last_bgsave_status` and on the free disk, and let the health check write something; do not simply turn off `stop-writes-on-bgsave-error`, because then the next crash loses more than anybody expects.

## Expert and Niche Boundary Cases

- **A write in the middle of a snapshot — Trigger:** a client changes a key that the running snapshot has not saved. **Observable signal:** the file holds the old value, and the client holds the new one. **Blast radius:** none for the data; the writer waits, longer for a large key. **Decision/containment rule:** split very large keys before you turn on forkless snapshots. Proof: [`../examples/09-persistence.test.ts`](../examples/09-persistence.test.ts) › `"a snapshot shows one moment, although clients go on writing"`.
- **Power failure during a rewrite — Trigger:** the machine stops between the start and the end of a rewrite. **Observable signal:** the start uses the old base and all files, and an unfinished file is left over. **Blast radius:** only changes that were not synced. **Decision/containment rule:** none needed, but keep free disk for both versions. Proof: [`../examples/09-persistence.test.ts`](../examples/09-persistence.test.ts) › `"after a crash the log has exactly the synced changes"`.
- **`FLUSHDB` during a forkless save — Trigger:** somebody empties a database while a snapshot runs. **Observable signal:** the snapshot is cancelled; one started by `BGSAVE` is not repeated. **Blast radius:** a backup job that only starts `BGSAVE` believes it has a new file. **Decision/containment rule:** compare `LASTSAVE` before and after. Proof: non-executable — the documentation of forkless operations names this event, and the right moment cannot be hit reliably in a small test.

## Continuity

- **Previous module:** [Module 08: JSON, Bloom Filters and Search](08-json-bloom-filters-and-search.md)
- **Next module:** [Module 10: Replication and Sentinel](10-replication-and-sentinel.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 9 of the ordered route.
- **Cross-track ownership:** optional reading: [data-systems · Module 06](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md) explains logs and recovery in databases.

---

## Interview Drill

<details><summary>1. The log runs with `everysec`, and the process is killed. What is lost?</summary>

Normally nothing that was answered, because the operating system already has it. If the disk was too slow for the last sync, up to about two seconds. About a second is lost if the whole machine stops. See [§ 1](#1-what-can-you-lose).
</details>

<details><summary>2. Why can the memory double during a snapshot?</summary>

The second process shares the memory. Each page that the server changes is copied. If clients change almost everything, almost everything exists twice. See [§ 3](#with-a-copy-of-the-process).
</details>

<details><summary>3. How does a snapshot without `fork()` show one moment?</summary>

Before a key is changed, its old value is saved if the snapshot does not have it yet. New keys are left out. See [§ 3](#without-a-copy-since-92).
</details>

<details><summary>4. Why does the server refuse writes after a failed snapshot?</summary>

So that somebody notices. Otherwise the server would work for weeks without a valid file. See [§ 2](#2-the-snapshot-rdb).
</details>

<details><summary>5. How do you turn on the log on a server with data?</summary>

With `CONFIG SET appendonly yes` while it runs. After a restart with the new setting it would start empty, because it looks only for the log. See [§ 5](#turn-on-the-log-without-losing-everything).
</details>

<details><summary>6. What happens to changes during a rewrite of the log?</summary>

They go to a new file. When the new base is ready, the base and the list of files are replaced in one step. See [§ 4](#4-the-append-only-file).
</details>

<details><summary>7. One write out of thousands must be on the disk before you answer the user. What do you do?</summary>

Send `WAITAOF 1 0` with a timeout after this write and check the reply. The others stay fast. See [§ 4](#4-the-append-only-file).
</details>
