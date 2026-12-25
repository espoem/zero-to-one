# Module 12 — Durability, Write-Ahead Logging, Backup & Point-In-Time Recovery

Welcome to **Module 12** of the PostgreSQL curriculum. This module delivers comprehensive, academically grounded, and production-tested disaster recovery and database durability knowledge for PostgreSQL 19. We examine the Write-Ahead Log (WAL) architecture, dissect the Full-Page Write (`full_page_writes`) torn-page protection mechanism, calibrate checkpoint algorithms to eliminate I/O spikes, evaluate native incremental backups (`pg_basebackup` / `pg_combinebackup`), execute precision Point-In-Time Recovery (PITR) drills, navigate timeline branching ($TLI$), and leverage PostgreSQL 18's **retained optimizer statistics** during `pg_upgrade`.

> [!NOTE]
> For abstract ARIES recovery algorithms (Mohan et al., IBM 1992), Write-Ahead Logging theoretical proofs, and distributed state machine persistence models, there is optional reading: [architecture/data-systems](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md). This module covers PostgreSQL's concrete physical implementation, recovery configuration, and operational disaster recovery drills.

---

## 1. Core Terminology & Concept Definitions

- **Write-Ahead Logging (WAL)**: The durability protocol where all changes to data tuples and indexes must be written and flushed to non-volatile disk storage in an append-only log stream before the corresponding modified 8KB pages in `shared_buffers` can be written to disk.
- **Log Sequence Number (LSN)**: A 64-bit monotonically increasing integer representing the exact byte offset of a record within the cluster's WAL stream (e.g. `0/16B3740`).
- **Checkpoint**: A periodic synchronization barrier where the checkpointer process writes all dirty shared memory buffer pages to disk, flushes kernel storage caches with `fsync`, writes a checkpoint record to WAL, and updates `pg_control`.
- **Full Page Image (FPI / `full_page_writes`)**: A complete 8KB image of an entire database block written into the WAL stream on its first modification following a checkpoint, guaranteeing torn-page recovery from operating system partial-write failures.
- **Torn Page**: A hardware or OS failure where an 8KB database block is only partially written to disk (e.g., 4KB written before a power failure), leaving the page in an inconsistent, corrupted binary state.
- **Point-In-Time Recovery (PITR)**: The disaster recovery process of restoring a physical base backup and rolling forward archived WAL segments up to an exact target timestamp, LSN, or named restore point.
- **Timeline ID ($TLI$)**: An integer identifier prefixed to WAL segment filenames (e.g., `000000020000000000000005`) that tracks history branches, preventing divergent transaction logs from colliding after standby promotion.
- **Native Incremental Backup**: A physical backup capability introduced in PostgreSQL 17 enabling `pg_basebackup` to back up only 8KB blocks modified since a previous backup manifest, subsequently merged using `pg_combinebackup`.

---

## 2. Write-Ahead Log (WAL) Architecture & Torn Page Protection

### Binary Anatomy of a WAL Record

Every transaction modification creates a binary WAL record consisting of a 24-byte header (`XLogRecord`) followed by resource manager data and block payloads:

- **`xl_tot_len`** (4 bytes, uint32): Total record length in bytes, including header and data payload.
- **`xl_xid`** (4 bytes, TransactionId): Transaction ID executing the modification.
- **`xl_prev`** (8 bytes, XLogRecPtr): Pointer to preceding WAL record in the chain.
- **`xl_info`** (1 byte, uint8): Flag indicating operation type (e.g. `XLOG_HEAP_INSERT`, `XLOG_BTREE_SPLIT`).
- **`xl_rmid`** (1 byte, RmgrId): Resource Manager ID (`RM_HEAP_ID`, `RM_BTREE_ID`, `RM_XACT_ID`).
- _Alignment padding_ (2 bytes).
- **`xl_crc`** (4 bytes, pg_crc32c): CRC-32C checksum of the entire record.
- **Data Payload**: Registered buffer headers, delta modifications, or complete 8KB Full Page Images (FPI).

_(Note: The record's LSN is its physical byte position address in the WAL stream; it is derived from the WAL segment and page header rather than stored as an explicit field inside `XLogRecord`.)_

```mermaid
flowchart TD
    subgraph TornPageProblem["The 4KB OS Sector vs 8KB PostgreSQL Block Hazard"]
        PGPage["PostgreSQL 8KB Page Block<br/>(Bytes 0..8191)"]
        OS1["OS Block 1 (4KB) Written Successfully"]
        OS2["Power Failure / Crash Occurs! OS Block 2 (4KB) Stale / Corrupt"]

        PGPage --> OS1
        PGPage --> OS2
        OS1 --- OS2
    end
```

### The Torn Page Hazard & `full_page_writes`

Most filesystems and hardware disk controllers write data in 4KB sectors, whereas PostgreSQL manages data in 8KB blocks. If a server suffers power loss or an OS crash while writing an 8KB block:

- The first 4KB may be written to disk, while the second 4KB contains stale or corrupted data.
- Standard WAL delta records (e.g., "insert tuple at offset 120") cannot be replayed onto a corrupted or partially written page because page header pointers are invalid.

#### The `full_page_writes` Defense:

1. When a page in `shared_buffers` is modified for the first time after a checkpoint, PostgreSQL writes the **entire 8192-byte page image** into the WAL stream.
2. Subsequent modifications to that page write only tiny delta diffs (typically 50–100 bytes).
3. During crash recovery, the engine re-writes the complete 8KB image from WAL, overwriting any torn page on disk, and then replays subsequent deltas.

> [!CAUTION]
> Never set `full_page_writes = off` on production systems (even for performance testing) unless the filesystem provides native atomic 8KB block writes (such as ZFS or specialized enterprise flash arrays). Without it, a power failure or a crash of the operating system can leave a page that recovery cannot repair.

---

## 3. Checkpoint Tuning: Eliminating I/O Spikes

A checkpoint flushes all dirty pages from `shared_buffers` to disk. If tuned improperly, checkpoints saturate disk I/O controllers, causing application query latency to spike.

```mermaid
flowchart TD
    subgraph CheckpointTuning["Spreading Checkpoint I/O Over Time"]
        CPStart["Checkpoint Triggered<br/>(Every checkpoint_timeout = 15min)"]
        Target["checkpoint_completion_target = 0.9<br/>Spread writes over 13.5 minutes!"]
        Smooth["Smooth, Throttled Background I/O<br/>Fewer latency spikes for queries."]

        CPStart --> Target --> Smooth
    end
```

### Key Parameters (`postgresql.conf`):

```ini
# Maximum time between automatic checkpoints:
checkpoint_timeout = 15min              # Default 5min is too aggressive; 15-30min recommended

# Maximum WAL generated before forcing an immediate checkpoint:
max_wal_size = 32GB                     # Scale with write volume (default 1GB causes frequent checkpoints)
min_wal_size = 4GB

# Fraction of checkpoint_timeout to spread I/O over:
checkpoint_completion_target = 0.9      # Smooths writes over 90% of the window (eliminates I/O storms)
```

---

## 4. Physical Base Backups & Incremental Backups (PG17+)

### Physical Base Backup (`pg_basebackup`)

`pg_basebackup` streams an online physical copy of the `$PGDATA` directory over the streaming replication protocol:

```bash
# Capture full non-blocking physical base backup:
pg_basebackup -h localhost -U replicator -D /backups/base_20261030 -Fp -Xs -P -v
```

- `-Fp`: Plain format (directory layout).
- `-Xs`: Streams WAL concurrently in a second connection to guarantee self-contained recoverability.

### Native Incremental Backups (PostgreSQL 17+)

PostgreSQL 17 introduced native physical incremental backups:

```mermaid
flowchart LR
    Full["Full Base Backup (Day 0)<br/>Size: 1TB"]
    Inc1["Incremental Backup (Day 1)<br/>Blocks modified since Day 0<br/>Size: 25GB"]
    Inc2["Incremental Backup (Day 2)<br/>Blocks modified since Day 1<br/>Size: 30GB"]

    Combine["pg_combinebackup"]
    Full --> Combine
    Inc1 --> Combine
    Inc2 --> Combine
    Combine --> Restored["Full Restored Cluster (Day 2 State)"]
```

#### Execution Commands:

The server needs `summarize_wal = on` (off by default) from before the first full backup. Without WAL summaries an incremental backup fails.

```bash
# Day 0: Full base backup with manifest
pg_basebackup -h localhost -U replicator -D /backups/full -Fp -Xs

# Day 1: Incremental backup referencing Day 0 manifest
pg_basebackup -h localhost -U replicator -D /backups/inc1 \
    --incremental=/backups/full/backup_manifest -Fp -Xs

# Day 2: Incremental backup referencing Day 1 manifest
pg_basebackup -h localhost -U replicator -D /backups/inc2 \
    --incremental=/backups/inc1/backup_manifest -Fp -Xs

# Restoration: Synthesize a full restorable cluster from incremental chain
pg_combinebackup /backups/full /backups/inc1 /backups/inc2 -o /var/lib/postgresql/data_restored
```

---

## 5. Point-In-Time Recovery (PITR) Drill

Point-In-Time Recovery restores a database cluster to a precise microsecond in the past, allowing administrators to recover from catastrophic human errors (e.g., an accidental `DROP TABLE` or unintended `DELETE`).

```mermaid
flowchart TD
    Backup["1. Restore Base Backup to $PGDATA"] --> Signal["2. Place recovery.signal file in $PGDATA"]
    Signal --> Config["3. Configure recovery_target in postgresql.conf"]
    Config --> WAL["4. Start PostgreSQL -> Replays Archived WAL from storage"]
    WAL --> Stop["5. Hits target timestamp / LSN -> Halts replay"]
    Stop --> Promote["6. Promotes to new Timeline (TLI) -> Database Online!"]
```

### Complete Step-by-Step Production PITR Procedure

#### Step 1: Continuous WAL Archiving Configuration

Before an incident occurs, the primary cluster must archive completed WAL segments:

```ini
# postgresql.conf
wal_level = replica
archive_mode = on   # needs a restart
archive_command = 'test ! -f /mnt/wal_archive/%f && cp %p /mnt/wal_archive/%f'  # never overwrites
```

#### Step 2: Stop Service and Clear Corrupted Data

```bash
pg_ctl stop -D /var/lib/postgresql/data -m immediate
mv /var/lib/postgresql/data /var/lib/postgresql/data_corrupted
```

#### Step 3: Restore Base Backup

```bash
cp -a /backups/base_20261030 /var/lib/postgresql/data
rm -rf /var/lib/postgresql/data/pg_wal/*

# The newest segments may not be archived yet. Copy them from the old directory:
cp -a /var/lib/postgresql/data_corrupted/pg_wal/0* /var/lib/postgresql/data/pg_wal/
```

#### Step 4: Configure Recovery Target

```bash
# Create recovery signal file:
touch /var/lib/postgresql/data/recovery.signal

# Append target directives to postgresql.conf:
cat <<EOF >> /var/lib/postgresql/data/postgresql.conf
restore_command = 'cp /mnt/wal_archive/%f %p'
recovery_target_time = '2026-10-30 14:15:00+02'
recovery_target_action = 'promote'
EOF
```

#### Step 5: Start Server and Verify Recovery

```bash
pg_ctl start -D /var/lib/postgresql/data
```

PostgreSQL replays WAL from `/mnt/wal_archive/` until reaching `2026-10-30 14:15:00+02`, creates a new timeline history file (e.g. `00000002.history`), promotes itself to a read-write primary on Timeline 2, and deletes `recovery.signal`.

---

## 6. Timelines ($TLI$) & Branching Mechanics

When a standby is promoted or PITR recovery completes, the cluster branches into a **new Timeline**. Plain crash recovery stays on the same one:

```mermaid
flowchart LR
    subgraph Timeline1["Timeline 1 (00000001...)"]
        W1["WAL Segment 1"] --> W2["WAL Segment 2"] --> W3["WAL Segment 3 (Crash / Failure Point)"]
    end

    subgraph Timeline2["Timeline 2 (00000002...)"]
        W2 --> P1["Promoted Standby Segment 3"] --> P2["WAL Segment 4"]
    end

    Timeline1 -.->|Branches at LSN 0/3000060| Timeline2
```

### Why Timelines Prevent Data Loss

If a promoted standby continued writing WAL segments under Timeline 1, its new WAL files would have identical filenames to the old primary's WAL files (`000000010000000000000004`). If an archive script mixed them together, the archive would be corrupted. Timelines prefix every WAL segment filename with an 8-character hex timeline counter:

- Timeline 1: `000000010000000000000004`
- Timeline 2: `000000020000000000000004` The `.history` file records the exact LSN where the branch occurred, allowing standbys to follow timeline switches seamlessly.

---

## 7. Major Upgrades with `pg_upgrade`: The PostgreSQL 18 Advantage

Upgrading between major PostgreSQL versions (e.g., from PG16 to PG18) using `pg_dump`/`pg_restore` can take hours or days on terabyte-scale clusters.

### Fast Upgrades via Hard Links (`--link`)

`pg_upgrade --link` creates filesystem hard links to the data files instead of copying them, so the time depends on the number of objects and not on the size of the data. Both servers must be stopped. `--check` changes nothing; it can also run while the old server is up. When the new server has started once, the old cluster can no longer be used, so keep a backup:

```bash
# 1. Only check:
pg_upgrade \
  --old-datadir=/var/lib/postgresql/16/data \
  --new-datadir=/var/lib/postgresql/18/data \
  --old-bindir=/usr/lib/postgresql/16/bin \
  --new-bindir=/usr/lib/postgresql/18/bin \
  --link \
  --check

# 2. Run the same command without --check to upgrade.
```

### Statistics Kept Since PostgreSQL 18

- **The Historical Problem**: Historically, after `pg_upgrade` completed, the new cluster had an empty `pg_statistic` catalog. Administrators had to run `vacuumdb --all --analyze-in-stages`, during which the database ran with bad query plans because the optimizer had no statistics.
- **Since PostgreSQL 18** `pg_upgrade` transfers most optimizer statistics (`pg_statistic`) to the new cluster. Not everything is transferred: extended statistics from an 18 upgrade, statistics of extensions and the counters that trigger autovacuum are missing. At the end `pg_upgrade` prints the commands to run, starting with `vacuumdb --all --analyze-in-stages --missing-stats-only`.

### Before an Upgrade to PostgreSQL 19

`pg_upgrade --check` finds some of these, but not all. Check them on a copy first:

- **Settings that no longer exist** stop the server: `io_workers`, `escape_string_warning`. `standard_conforming_strings` can no longer be `off`; take dumps of such databases with the version 19 `pg_dump`.
- **`max_locks_per_transaction`** counts differently. Double your own value, or remove it and use the new default of 128.
- **RADIUS** lines in `pg_hba.conf` must be replaced.
- **`btree_gist` indexes on `inet` or `cidr`** block the upgrade, because they could miss rows. Rebuild them with the built-in GiST operator class first.
- **Indexes for full-text search and `pg_trgm`** should be rebuilt when the database uses an ICU or built-in locale provider, and `tsvector` data for a language whose stemmer changed.
- **JIT is off.** Turn it on for analytical roles that relied on it.
- **Monitoring names changed:** wait event type `BUFFERPIN` is now `BUFFER`, and `sync_error_count` in `pg_stat_subscription_stats` is `sync_table_error_count`.

Source: [release notes of PostgreSQL 19, section Migration](https://www.postgresql.org/docs/19/release-19.html#RELEASE-19-MIGRATION).

---

## 8. Then vs. Now: Durability & Backup

| Dimension | PostgreSQL $\le$ 16 | PostgreSQL 17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **Incremental physical backup** | Third-party tools (`pgBackRest`, `Barman`) | `pg_basebackup --incremental` | Same | `pg_stat_progress_basebackup` shows the backup type |
| **Statistics after `pg_upgrade`** | Lost, full `ANALYZE` needed | Lost | Most are kept, extended statistics are not | `pg_dump` can carry extended statistics too |
| **Recovery settings** | `recovery.conf` until 11; `recovery.signal` and `postgresql.conf` since 12 | Same | Same | Same |
| **Data checksums** | Off by default | Off by default | On by default in `initdb` | On by default |
| **`wal_compression = on`** | `pglz` | `pglz` | `pglz` | Best method the server was built with |

---

## Full-Page Write and Recovery Tracking Procedure

<!-- algorithm: WAL_FPI_WRITE lib=../examples/lib/12-wal-checkpoint.ts#WalFpiTracker -->

```text
WAL_FPI_WRITE(tracker, pageId)
1   1. if tracker.recovered then return
2   2. if pageId ∉ tracker.checkpointActivePages
3   3.     add pageId to tracker.checkpointActivePages
4   4.     if tracker.fullPageWrites
5   5.         // invariant: every page dirtied after the latest checkpoint has an FPI record
6   6.         //            with lsn > lastCheckpointLsn before its first post-checkpoint DELTA
7   7.         tracker.lsn ← tracker.lsn + 1
8   8.         append (tracker.lsn, pageId, FPI, tracker.timeline) to tracker.wal
9   9. tracker.lsn ← tracker.lsn + 1
10   10. append (tracker.lsn, pageId, DELTA, tracker.timeline) to tracker.wal
```

The invariant ensures crash recovery can replace any partially written 8 KB block modified since the last checkpoint with a complete FPI before replaying subsequent delta records; calling `checkpoint()` resets `checkpointActivePages` and updates `lastCheckpointLsn` so the next modification emits a fresh FPI. Complexity is $O(1)$ amortized per write (`fullPageWrites` adds one 8 KB WAL payload per page per checkpoint cycle). Implemented in [`../examples/lib/12-wal-checkpoint.ts`](../examples/lib/12-wal-checkpoint.ts) and bounded-checked in `../examples/tla/12-wal-fpi.tla.ts` (bounds: 2 page IDs, 3 steps).

**Optimizations:** `wal_compression = lz4` or `zstd` compresses FPIs before writing to `pg_wal` (trade-off: higher CPU usage on writers in exchange for significantly smaller WAL volume and network replication traffic); lengthening `checkpoint_timeout` reduces FPI frequency per hot page (trade-off: longer crash-recovery replay time).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `archive_command` silently backing up `pg_wal` until primary disk fills**

- **Naive assumption / failure mode:** Operators configure `archive_command` targeting remote object storage assuming an intermittent outage only delays backup freshness.
- **Mechanism and observable signal:** PostgreSQL refuses to recycle or delete any WAL segment until `archive_command` exits `0`; `pg_stat_archiver.failed_count` climbs, `pg_wal/archive_status/*.ready` files pile up, and `pg_wal` grows unboundedly until disk hits 100% and PostgreSQL panics/shuts down with `No space left on device`.
- **Production practice and trade-off:** Alert on `last_failed_time > COALESCE(last_archived_time, '-infinity')` in `pg_stat_archiver` and `pg_wal` directory size, use parallelized archivers (such as `pgBackRest` spool/async push) with timeouts, and monitor free space on dedicated WAL volumes; spooling adds local disk headroom requirements in exchange for surviving brief object-store blips without halting archiving.

**Case 2: PITR stopping before a consistent point or overwriting old-timeline archives**

- **Naive assumption / failure mode:** During a recovery drill, an engineer restores a base backup, replays WAL with `recovery_target_time` set _earlier_ than the backup's end-of-backup checkpoint, or reuses an archive prefix writable by both the old and promoted clusters.
- **Mechanism and observable signal:** Targeting a timestamp before `backup_label`'s consistency point fails with `FATAL: requested recovery stop point is before consistent recovery point`; sharing archive paths without timeline-aware conflict checks risks overwriting `00000002.history` / segment files if `archive_command` uses bare `cp` instead of checking existence (`test ! -f`).
- **Production practice and trade-off:** Guard `archive_command` against overwriting existing files, include the base backup's completion timestamp in recovery runbooks, and run regular automated restore drills verifying `pg_is_in_recovery()` flips `false` and expected rows appear; automated drills consume staging storage and compute in exchange for proven RPO/RTO readiness.

## Expert and Niche Boundary Cases

- **Post-checkpoint FPI required before delta for torn-page safety — Trigger:** A page modified in checkpoint cycle 1 is checkpointed cleanly, then modified again in cycle 2 before a torn-page crash occurs. **Observable signal:** With `full_page_writes = on`, the first write after `checkpoint()` emits a fresh `FPI` record (`lsn > lastCheckpointLsn`) and crash recovery succeeds on timeline `00000001`, which only a promotion changes; bounded-checked in `../examples/tla/12-wal-fpi.tla.ts`. **Blast radius:** Relying on pre-checkpoint FPIs fails once older WAL segments are recycled, corrupting pages silently or aborting recovery. **Decision/containment rule:** Keep `full_page_writes = on` unless storage guarantees atomic 8 KB writes, and archive WAL continuously from the checkpoint LSN forward. Proof: [`../examples/12-wal-checkpoint.test.ts`](../examples/12-wal-checkpoint.test.ts) › `"WalFpiTracker emits post-checkpoint FPI before delta and recovers torn page on the same timeline"` — asserts a fresh `FPI` follows `checkpoint()`, recovery succeeds on timeline `'00000001'`, and `promote()` moves it to `'00000002'`.
- **Disabling `full_page_writes` leaves torn pages unrecoverable — Trigger:** Setting `full_page_writes = off` on storage with 4 KB sector writes during a mid-flush crash. **Observable signal:** Recovery finds only `DELTA` records since `lastCheckpointLsn`, sets `tornUnrecoverable = true`, and returns `false` because delta offsets cannot safely patch a torn 8 KB header. **Blast radius:** Permanent page corruption and unbootable primary cluster after unexpected power loss. **Decision/containment rule:** Reject `full_page_writes = off` in production configuration audits; tune `checkpoint_timeout` and `wal_compression` instead if FPI WAL volume hurts throughput. Proof: [`../examples/12-wal-checkpoint.test.ts`](../examples/12-wal-checkpoint.test.ts) › `"WalFpiTracker with full_page_writes disabled leaves torn page unrecoverable after crash"` — asserts `crashWithTornPageAndRecover(1)` returns `false` and `tornUnrecoverable` is `true`.
- **Strict LSN monotonicity across writes and checkpoints — Trigger:** DML statements execute followed by `CHECKPOINT`, advancing the cluster's WAL byte position. **Observable signal:** `pg_wal_lsn_diff(pg_current_wal_lsn(), before)` is strictly positive (`> 0`). **Blast radius:** Monitoring/PITR scripts that compare LSNs lexicographically as strings give wrong answers when the lengths differ (as text, `0/9000000` is greater than `0/10000000`); always compare using `pg_lsn` or `pg_wal_lsn_diff`. **Decision/containment rule:** Store and diff LSNs strictly as native `pg_lsn` values in automation and telemetry queries. Proof: [`../examples/12-wal-checkpoint.test.ts`](../examples/12-wal-checkpoint.test.ts) › `"pg_current_wal_lsn advances strictly monotonically after DML writes and CHECKPOINT"` — asserts `pg_wal_lsn_diff` after DML and `CHECKPOINT` is strictly greater than `0`.

## Continuity

- **Previous module:** [Module 11: Partitioning, Connection Architecture, Drivers & Zero-Downtime Migrations](11-partitioning-connections-and-application-integration.md)
- **Next module:** [Module 13: High Availability, Replication, CDC, Extensions & Observability](13-high-availability-replication-and-extensions.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 12 (WAL, `full_page_writes`, checkpoints, incremental backup, PITR, timelines, `pg_upgrade`).
- **More about the theory,** optional reading: [data-systems · Module 06 §2: The Write-Ahead Logging (WAL) Protocol](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md#2-the-write-ahead-logging-wal-protocol), about abstract WAL/ARIES invariants. This track adds PostgreSQL's `XLogRecord`, `full_page_writes`, `pg_combinebackup`, `recovery.signal`, and `pg_upgrade --link` retained stats.
- **More about the theory,** optional reading: [data-systems · Module 06 §3: The ARIES Recovery Algorithm](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md#3-the-aries-recovery-algorithm), about Analysis/Redo/Undo theory. This track covers PostgreSQL's redo-only physical recovery with timelines ($TLI$).

---

## Interview Drill

<details><summary>1. Explain the "Torn Page" phenomenon. Why does setting `full_page_writes = off` represent a critical risk to ACID durability?</summary>

PostgreSQL reads and writes data in 8KB blocks, while operating system filesystems and hardware storage controllers write data in smaller 4KB (or 512-byte) sectors. If a physical server loses power or the operating system crashes while PostgreSQL is writing an 8KB block to disk, the OS may successfully write the first 4KB sector while leaving the second 4KB sector unwritten. This leaves an 8KB block in a corrupted, half-written state known as a "torn page". Normal WAL records only store delta diffs (e.g. "update byte at offset 20"). Replaying them onto a torn page gives a wrong page, because part of the page is older than its header says. `full_page_writes = on` forces PostgreSQL to write the entire 8KB page image to WAL on the first modification following each checkpoint. During crash recovery, the 8KB image overwrites the torn page, restoring block integrity. Disabling it risks unrecoverable data corruption.

More in [2. Write-Ahead Log (WAL) Architecture & Torn Page Protection](#2-write-ahead-log-wal-architecture--torn-page-protection).

</details>

<details><summary>2. How do you tune checkpoints to eliminate severe periodic I/O latency spikes on write-heavy database clusters?</summary>

Checkpoints flush all dirty `shared_buffers` pages to disk. To prevent I/O saturation:

1. Increase `checkpoint_timeout` to 15 or 30 minutes (reducing checkpoint frequency).
2. Increase `max_wal_size` (e.g. 32GB to 64GB) so checkpoints are driven by time rather than premature WAL volume exhaustion.
3. Configure `checkpoint_completion_target = 0.9`. This instructs the checkpointer to throttle and spread its disk write operations across 90% of the time between checkpoints (e.g., across 27 minutes of a 30-minute window). This smooths out write throughput, leaving disk bandwidth available for client queries.

More in [3. Checkpoint Tuning: Eliminating I/O Spikes](#3-checkpoint-tuning-eliminating-io-spikes).

</details>

<details><summary>3. What is the role of the Timeline ID ($TLI$) and history files in Point-In-Time Recovery?</summary>

When a database is promoted from recovery or standby mode to a read-write primary, it branches its WAL history into a new Timeline (incrementing the integer Timeline ID, $TLI$). This prevents the new primary from generating WAL segments with names identical to those created by the old primary, which would collide in the WAL archive. The timeline history file (`.history`) records the exact LSN where the branch occurred. When other standbys or recovery procedures replay WAL, they consult the history file to know exactly when to switch from reading parent timeline WAL files to replaying the child timeline files.

More in [6. Timelines ($TLI$) & Branching Mechanics](#6-timelines-tli--branching-mechanics).

</details>

<details><summary>4. How does `pg_upgrade --link` achieve near-instantaneous major version upgrades, and what major performance improvement was introduced in PostgreSQL 18?</summary>

`pg_upgrade --link` avoids copying data files between versions. Instead, it creates filesystem hard links pointing the new cluster's data files to the exact same physical disk blocks as the old cluster's data files. The time no longer depends on the size of the data. The price is that the old cluster cannot be used after the new one has started. Historically, the major drawback was that the new cluster had an empty statistics catalog, forcing administrators to run full-cluster `ANALYZE` commands while the planner worked without statistics. Since **PostgreSQL 18**, `pg_upgrade` transfers most optimizer statistics. Extended statistics are missing after an upgrade from 18 or older, so run the `vacuumdb` commands that it prints.

More in [7. Major Upgrades with `pg_upgrade`: The PostgreSQL 18 Advantage](#7-major-upgrades-with-pg_upgrade-the-postgresql-18-advantage).

</details>

<details><summary>5. How does native incremental backup in PostgreSQL 17+ differ from traditional physical backups?</summary>

Traditional physical backups (`pg_basebackup`) copy the entire `$PGDATA` directory (full backup) every time. In PostgreSQL 17+, `pg_basebackup --incremental=<manifest>` reads the backup manifest of the previous backup and only backs up the 8KB disk blocks that have been modified since that manifest was created. The server finds these blocks through WAL summaries, so `summarize_wal` must be on. The saving depends on how many blocks change. The incremental backups can then be merged with the base backup using `pg_combinebackup` to synthesize a complete, standalone restorable cluster.

More in [4. Physical Base Backups & Incremental Backups (PG17+)](#4-physical-base-backups--incremental-backups-pg17).

</details>
