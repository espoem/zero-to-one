# Module 01 — Architecture, Process Model, Memory & Storage Anatomy

Welcome to **Module 01** of the PostgreSQL curriculum. This module provides a rigorous, academically grounded, and production-tested exploration of the PostgreSQL server architecture. We examine the multi-process execution engine, dissect shared memory structures and operating system interactions, analyze the exact on-disk filesystem layout of `$PGDATA`, decode the physical byte layout of the 8KB storage page using `pageinspect`, establish `psql` fluency, and trace PostgreSQL 18/19 I/O subsystem evolutions.

---

## 1. Core Terminology & Concept Definitions

- **Postmaster (Supervisor Daemon)**: The parent supervisor process that listens on configured TCP/IP ports and Unix domain sockets, allocates shared memory segments, forks a backend process for each connection, and monitors auxiliary background workers.
- **Backend Process (Dedicated Server Process)**: A dedicated OS process forked by the postmaster to authenticate the client, execute queries, maintain session state, and evaluate transactions on behalf of a single client connection.
- **`shared_buffers`**: The primary shared-memory buffer pool, on Linux allocated with `mmap` by default (`shared_memory_type`), where PostgreSQL caches 8KB table and index data pages.
- **Double Buffering**: The operational reality where database blocks reside simultaneously in PostgreSQL's `shared_buffers` and in the operating system kernel's page cache.
- **Page / Block (`BLCKSZ = 8192`)**: The fundamental unit of disk storage and memory caching in PostgreSQL, partitioned into header metadata, line pointers, free space, and tuple payloads.
- **Line Pointer (`ItemIdData`)**: A 4-byte array entry located immediately after the page header pointing to the physical byte offset and length of a tuple version on that page.
- **`$PGDATA`**: The root filesystem directory containing all cluster databases, configuration files, write-ahead logs, transaction status logs, and tablespace symlinks.
- **Cumulative Statistics System**: The shared-memory statistics subsystem introduced in PostgreSQL 15, replacing the legacy UDP-based stats collector daemon with shared memory dshash tables.

---

## 2. Process Architecture & The Multi-Process Model

PostgreSQL employs a multi-process architecture rather than a multi-threaded architecture. Each client connection communicates directly with an isolated backend operating system process.

```mermaid
flowchart TD
    Client1["Client App 1"] -->|TCP 5432| PM["Postmaster (Parent Process)"]
    Client2["Client App 2"] -->|TCP 5432| PM

    PM -->|fork & pass socket| B1["Backend Process 1<br/>(Private Memory)"]
    PM -->|fork & pass socket| B2["Backend Process 2<br/>(Private Memory)"]

    subgraph AuxiliaryProcesses["Background Worker Processes"]
        CP["Checkpointer"]
        BGW["Background Writer"]
        WALW["WAL Writer"]
        AL["Autovacuum Launcher"]
        AVW["Autovacuum Workers (1..N)"]
        ARCH["Archiver"]
        LOG["Logging Collector"]
    end

    PM -.->|spawns & supervises| AuxiliaryProcesses

    subgraph SharedMemory["Global Shared Memory (mmap)"]
        SB["shared_buffers (Buffer Pool)"]
        WB["wal_buffers"]
        CLOG["pg_xact buffers (Commit Log)"]
        Locks["Lock Tables (Proc & LWLock)"]
        Stats["Cumulative Statistics (Shared Hash)"]
    end

    B1 <--> SharedMemory
    B2 <--> SharedMemory
    AuxiliaryProcesses <--> SharedMemory
```

### The Postmaster & Per-Connection Backends

When a client connects, the postmaster accepts the socket and forks a child process at once. The child negotiates TLS, applies the rules of `pg_hba.conf`, authenticates the client and then runs its queries. The postmaster takes no further part.

Each backend process allocates dedicated private memory regions:

1. **`work_mem`**: Private workspace allocated per sorting operation (`ORDER BY`, `DISTINCT`, window functions) and hash operation (Hash Join, Hash Aggregate). A single complex query with multiple joins and sorts can allocate multiple multiples of `work_mem`.
2. **`maintenance_work_mem`**: Private workspace used by administrative commands such as `VACUUM`, `CREATE INDEX`, and `ALTER TABLE ADD FOREIGN KEY`.
3. **`temp_buffers`**: Session-private buffer pool used exclusively for temporary tables, avoiding shared buffer eviction and lock contention.

### Auxiliary Background Processes

PostgreSQL offloads asynchronous system tasks to specialized background workers:

- **Checkpointer**: Periodically flushes dirty `shared_buffers` pages to kernel storage, generates a WAL Checkpoint record, and updates `pg_control`.
- **Background Writer (`bgwriter`)**: Continuously scans `shared_buffers` using a clock sweep algorithm and asynchronously flushes dirty pages so client backends rarely have to write dirty pages during page allocation.
- **WAL Writer**: Periodically flushes the `wal_buffers` ring buffer to disk ahead of transaction commits to minimize commit latency.
- **Autovacuum Launcher & Workers**: Supervises and executes background `VACUUM` and `ANALYZE` tasks to reclaim dead tuples, freeze transaction IDs, and refresh optimizer statistics.
- **Archiver (`archiver`)**: Copies completed 16MB WAL segments from `pg_wal` to external archive storage when `archive_mode = on`.

---

## 3. Shared Memory & Double Buffering Mechanics

PostgreSQL relies heavily on the operating system's page cache. When reading or writing database blocks, data passes through two cache layers:

```mermaid
flowchart LR
    Disk["Physical Storage (NVMe SSD)"] <-->|block I/O| OSPageCache["OS Kernel Page Cache"]
    OSPageCache <-->|memcpy| SharedBuffers["PostgreSQL shared_buffers (25% - 40% RAM)"]
    SharedBuffers <-->|Backend Buffer Access| ClientBackend["Backend Execution Engine"]
```

### The Double Buffering Tradeoff

1. **Cache Sizing**: Sizing `shared_buffers` to 75% or 90% of system RAM wastes memory because cached pages are duplicated in the OS page cache. Standard industry practice allocates **25% to 40% of physical RAM** to `shared_buffers`, leaving the remaining memory for the kernel page cache and connection-level `work_mem`.
2. **Buffer Replacement (Clock Sweep)**: PostgreSQL manages `shared_buffers` using a clock-sweep algorithm. Each buffer header contains a usage counter (0 to 5). When a free buffer is needed, a sweep hand checks pages, decrementing non-zero usage counters. Pages with a zero counter are evicted.
3. **Writeback Throttling (`checkpoint_flush_after`, `bgwriter_flush_after`, `backend_flush_after`)**: Prevents large checkpoints or bulk writes from flooding the OS page cache with dirty pages and stalling subsequent read I/O.

---

## 4. The `$PGDATA` Directory Layout

The cluster data directory (`$PGDATA`) adheres to a deterministic filesystem layout:

```text
$PGDATA/
├── PG_VERSION                # Major version string (e.g., "19")
├── base/                      # Default tablespace containing subdirectories per database OID
│   ├── 1/                     # Template 1 database files
│   └── 16384/                 # User database directory (relation files named by filenode)
├── global/                    # Cluster-wide shared system catalogs (pg_database, pg_authid)
│   └── pg_control             # Checkpoint LSN, cluster state, catalog version, system identifier
├── pg_wal/                    # Write-Ahead Log segments (16MB files: 000000010000000000000001)
├── pg_xact/                   # Commit status log (CLOG) 2-bit state records per transaction ID
├── pg_tblspc/                 # Symlinks to external tablespace mount paths
├── pg_stat/                   # Permanent files of the statistics system
├── pg_stat_tmp/               # Temporary runtime statistics directory
├── postgresql.conf            # Main server configuration parameters
├── pg_hba.conf                # Host-Based Authentication policy configuration
└── postmaster.pid             # PID of postmaster, data directory lock, and socket metadata
```

### Relation Physical Storage Forks

Every relation (table or index) on disk is divided into 1GB segment files (`<filenode>`, `<filenode>.1`, `<filenode>.2`) to avoid 32-bit filesystem file size limits. A relation comprises up to four distinct forks:

1. **Main Fork (`<filenode>`)**: The raw 8KB database data blocks.
2. **Free Space Map (`<filenode>_fsm`)**: Tracks available free space across each 8KB block to accelerate `INSERT` placement.
3. **Visibility Map (`<filenode>_vm`)**: Tracks two bits per 8KB block:
   - Bit 0: All tuples on page are visible to all current and future transactions (skips heap fetches in Index-Only Scans).
   - Bit 1: All tuples on page are frozen (skips page during freeze vacuuming).
4. **Initialization Fork (`<filenode>_init`)**: Present only for unlogged tables and their indexes. On crash recovery, PostgreSQL resets the main fork by copying `_init`.

---

## 5. Physical Anatomy of an 8KB Storage Page

Every block in `shared_buffers` and on disk has an identical 8192-byte structure defined in `src/include/storage/bufpage.h`.

```mermaid
flowchart TD
    subgraph PageLayout["8192-Byte Page Anatomy"]
        Header["PageHeaderData (24 Bytes)<br/>• pd_lsn (8B) - LSN of last WAL record modifying page<br/>• pd_checksum (2B) - Page checksum<br/>• pd_flags (2B) - Page status flags<br/>• pd_lower (2B) - Byte offset to end of line pointers<br/>• pd_upper (2B) - Byte offset to start of newest tuple<br/>• pd_special (2B) - Byte offset to special space (indexes)<br/>• pd_pagesize_version (2B) - Page size and layout version<br/>• pd_prune_xid (4B) - Oldest unpruned XMAX, or 0"]
        LinePointers["Line Pointers Array (ItemIdData, 4 Bytes Each)<br/>• ItemId 1: lp_off, lp_flags, lp_len<br/>• ItemId 2: lp_off, lp_flags, lp_len<br/>• ItemId 3: ... (grows downwards)"]
        FreeSpace["Free Space Gap<br/>(Available between pd_lower and pd_upper)"]
        Tuples["Tuple Storage Area (Allocated from bottom upwards)<br/>• Tuple 3 (latest)<br/>• Tuple 2<br/>• Tuple 1"]
        Special["Special Space (0 bytes for tables, index-specific trailing bytes)"]

        Header --- LinePointers --- FreeSpace --- Tuples --- Special
    end
```

### Proving Page Anatomy with `pageinspect`

PostgreSQL provides the `pageinspect` extension to inspect the raw binary contents of storage pages:

```sql
CREATE EXTENSION IF NOT EXISTS pageinspect;

-- Create sample table and insert rows
CREATE TABLE page_demo (id INT PRIMARY KEY, payload TEXT);
INSERT INTO page_demo VALUES (1, 'Alpha'), (2, 'Beta');

-- Inspect page header
SELECT lsn, checksum, flags, lower, upper, special, pagesize
FROM page_header(get_raw_page('page_demo', 0));

-- Inspect line pointers and tuple offsets
SELECT lp, lp_off, lp_flags, lp_len, t_xmin, t_xmax, t_ctid
FROM heap_page_items(get_raw_page('page_demo', 0));
```

The output confirms:

- `lower` points to the end of the line pointer array (growing downwards from byte 24).
- `upper` points to the byte offset of the most recently allocated tuple (growing upwards from byte 8192).
- When `lower >= upper`, the page is physically full.

---

## 6. PostgreSQL 18 & 19 I/O Evolution

Modern database architectures must sustain millions of IOPS on NVMe storage. PostgreSQL's traditional reliance on synchronous `read()`/`write()` calls executed by individual backend processes causes high context switching and thread blocking.

### Asynchronous I/O (AIO) Architecture

PostgreSQL 18 introduces the integrated AIO subsystem framework:

- **`io_method = worker` (Default across platforms)**: Spawns specialized background I/O workers that dequeue asynchronous I/O requests submitted by backend query executors.
- **`io_method = io_uring` (Linux kernel $\ge$ 5.1)**: The backend writes requests into a ring that it shares with the kernel, so one system call can submit several of them. PostgreSQL must be built with `--with-liburing`.
- **Worker pool in PostgreSQL 19**: The fixed `io_workers` setting was removed. The server now starts and stops I/O workers between `io_min_workers` and `io_max_workers`; `io_worker_idle_timeout` and `io_worker_launch_interval` control how quickly. A configuration file that still sets `io_workers` keeps a PostgreSQL 19 server from starting.

### Default Data Checksums

Starting with PostgreSQL 18, `initdb` enables **data checksums by default** (`data_checksums = on`). Every 8KB block calculates an internal checksum stored in `pd_checksum`. If silent disk bit-rot alters bytes, PostgreSQL rejects the block with error code `XX001` rather than silently returning corrupted data.

---

## 7. Then vs. Now: Architecture & Storage

| Dimension | PostgreSQL $\le$ 14 | PostgreSQL 15–17 | PostgreSQL 18 | PostgreSQL 19 |
| :-- | :-- | :-- | :-- | :-- |
| **Cumulative statistics** | Collector process fed by UDP packets | Shared memory, no collector process | Same, plus per-backend I/O and WAL statistics | Adds `pg_stat_lock`, `pg_stat_recovery` and `pg_stat_autovacuum_scores` |
| **Data checksums** | Off unless `initdb -k` | Off unless `initdb -k` | On by default in `initdb` | On by default |
| **Disk reads** | Synchronous, with prefetch hints | Same; 17 combines neighbouring reads | Asynchronous I/O (`io_method`), fixed number of `io_workers` | `io_workers` is gone; the pool grows between `io_min_workers` and `io_max_workers` |
| **Password hashing** | SCRAM-SHA-256 is the default since 14 (MD5 before) | SCRAM-SHA-256 | MD5 deprecated: warning when an MD5 password is set | Also a warning when a client logs in with MD5 |
| **`max_locks_per_transaction`** | 64 | 64 | 64 | 128; an explicit setting must be doubled to keep the old capacity |

---

## Clock-Sweep Buffer Replacement Procedure

<!-- algorithm: CLOCK_SWEEP_VICTIM lib=../examples/lib/01-buffer-pool.ts#clockSweepVictim -->

```text
CLOCK_SWEEP_VICTIM(frames, startHand)
1   1. n ← length(frames); if n = 0 then return (null, 0)
2   2. hand ← startHand mod n
3   3. for step ← 1 to n · (MAX_USAGE_COUNT + 2)
4   4.     // invariant: every frame skipped solely by decrement had usageCount > 0,
5   5.     //            and no frame with pinCount > 0 is ever returned as a victim
6   6.     f ← frames[hand]; hand ← (hand + 1) mod n
7   7.     if f.pinCount > 0 then continue
8   8.     if f.usageCount = 0 then return (f.id, f.pageId, step, hand)
9   9.     f.usageCount ← f.usageCount − 1
10   10. return (null, hand)   // all frames are pinned
```

The invariant holds because pinned frames always hit the `continue` guard, and any unpinned frame starts with `usageCount ≤ MAX_USAGE_COUNT` (5), so at most `MAX_USAGE_COUNT + 1` passes over the ring reduce an unpinned counter to 0 unless every frame is pinned. Complexity is $O(n)$ worst-case per eviction pass with $O(1)$ extra space. Implemented in [`../examples/lib/01-buffer-pool.ts`](../examples/lib/01-buffer-pool.ts) and bounded-checked against pinned-frame eviction in `../examples/tla/01-clock-sweep.tla.ts` (bounds: 2 frames, 3 pages, 5 steps).

**Optimizations:** PostgreSQL caps `usageCount` at 5 to avoid retaining stale cold pages indefinitely (trade-off: hot pages can lose priority after prolonged idle bursts compared to exact LRU), and uses a shared atomic `nextVictimBuffer` sweep hand plus `bgwriter` pre-cleaning so client backends avoid writing dirty pages synchronously (trade-off: modest background CPU/I/O overhead).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `work_mem` multiplication triggering kernel OOM during parallel hash joins**

- **Naive assumption / failure mode:** Operators size `work_mem` by dividing free RAM by `max_connections`, assuming each active query consumes at most one `work_mem` allocation.
- **Mechanism and observable signal:** A single query with multiple hash joins, sorts, and parallel workers allocates `work_mem` per node per worker; host memory climbs sharply until Linux OOM-killer terminates a backend (`SIGKILL`), causing the postmaster to emit `LOG: server process was terminated by signal 9` and drop **all** active sessions into crash recovery.
- **Production practice and trade-off:** Set a conservative global `work_mem` (for example 16–64 MB) and raise it selectively via `SET LOCAL work_mem` inside batch transactions; this trades occasional disk spills (`temp written` in `EXPLAIN (ANALYZE)` and `pg_stat_database.temp_bytes`) for predictable cluster stability.

**Case 2: Checksum verification failing after silent storage bit-rot or `fsync` cache mismatch**

- **Naive assumption / failure mode:** Teams upgrade to PostgreSQL 18 assuming default data checksums automatically repair corrupt pages or allow safely running with volatile write-back disk caches.
- **Mechanism and observable signal:** Checksums detect silent corruption rather than repairing it; reading a corrupted 8 KB block raises `ERROR: invalid page in block ...` (`SQLSTATE XX001`) and increments `checksum_failures` in `pg_stat_database`, while a mismatch during `pg_basebackup` is reported and gives a non-zero exit status (the copied files stay).
- **Production practice and trade-off:** Alert on `pg_stat_database.checksum_failures > 0`, maintain tested PITR base backups and replicas, and verify disk write-cache durability; detection adds minor CPU overhead per block read/write in exchange for halting silent data corruption propagation.

## Expert and Niche Boundary Cases

- **All-pinned buffer pool stalls eviction — Trigger:** Every frame in `shared_buffers` holds `pinCount > 0` simultaneously when a backend requests a missing page. **Observable signal:** Clock-sweep passes return no victim and the statement fails with `no unpinned buffers available`. **Blast radius:** Statements on unrelated relations fail too, because they share the pool, until pinned scans release frames. **Decision/containment rule:** Keep transactions short and size `shared_buffers` above concurrent working-set pin footprints; the bounded model in `../examples/tla/01-clock-sweep.tla.ts` checks pinned-frame preservation across 2 frames and 5 steps. Proof: [`../examples/01-buffer-pool.test.ts`](../examples/01-buffer-pool.test.ts) › `"clock sweep returns null when every buffer frame is pinned"` — asserts `clockSweepVictim` and `loadPage` both return `null` when every frame has `pinCount > 0`.
- **Unlogged table crash truncation via `_init` fork — Trigger:** An unlogged table (`relpersistence = 'u'`) receives writes before an unclean crash or standby promotion. **Observable signal:** On restart, PostgreSQL resets the main fork from `_init`, silently discarding all rows while leaving schema metadata intact; `pg_class.relpersistence` remains `'u'`. **Blast radius:** Complete loss of table contents on crash or replica reads (unlogged tables are never replicated). **Decision/containment rule:** Restrict unlogged tables strictly to rebuildable caches, staging scratch tables, or ephemeral queues. Proof: non-executable — crash-recovery truncation of an unlogged table requires killing a live server process outside the single-process PGlite harness in `../examples/`; see [§4 The `$PGDATA` Directory Layout](#4-the-pgdata-directory-layout).
- **Clock-sweep `usage_count` saturation hides recency — Trigger:** Repeated page hits keep `usageCount` clamped at `MAX_USAGE_COUNT = 5` across both moderately warm and ultra-hot pages. **Observable signal:** Sequential working-set churn evicts frequently used pages alongside single-hit scans after sweep wraparound, driving `reads` upward in `pg_stat_io`. **Blast radius:** Higher tail latency on buffer-pool misses when working set slightly exceeds `shared_buffers`. **Decision/containment rule:** Pair clock-sweep with ring-buffer strategies (PostgreSQL's `BufferAccessStrategy` for bulk scans/vacuum) rather than inflating `shared_buffers` past 40% of RAM. Proof: [`../examples/01-buffer-pool.test.ts`](../examples/01-buffer-pool.test.ts) › `"clock sweep bounds usage_count at MAX_USAGE_COUNT across repeated hits"` — asserts `usageCount` remains clamped at `5` after 10 repeated hits.

## Continuity

- **Next module:** [Module 02: Relational Modeling, Data Types & Integrity Constraints](02-relational-modeling-types-and-constraints.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) — Ordered route stop 1 (storage & memory foundation).
- **More about the theory,** optional reading: [data-systems · Module 04 §1: Operating System Page Cache versus DBMS Buffer Pool: The Double Buffering Dilemma](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md#1-operating-system-page-cache-versus-dbms-buffer-pool-the-double-buffering-dilemma), about general buffer-pool and replacement theory. This track adds PostgreSQL's `postmaster`/backend process model, `$PGDATA` forks, `usage_count = 5` clock sweep, and PG18 AIO/`data_checksums`.
- **More about the theory,** optional reading: [data-systems · Module 02 §1: Physical Page Organization: The Slotted-Page Architecture](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#1-physical-page-organization-the-slotted-page-architecture), about abstract slotted-page layout. This track adds PostgreSQL's 8192-byte `PageHeaderData`/`ItemIdData` binary format and `pageinspect`.

---

## Interview Drill

<details><summary>1. Why does PostgreSQL utilize a multi-process architecture instead of a multi-threaded architecture?</summary>

PostgreSQL was originally architected at UC Berkeley (Ingres/POSTGRES project) when operating system thread implementations were unstable and non-standard. In the multi-process model each backend has its own address space, so one session cannot overwrite the private memory of another. Shared memory is still common to all: when a backend crashes, the postmaster ends every session and runs crash recovery, because the shared state may be damaged. However, processes introduce memory overhead per connection (typically 5–10MB per backend) and high context switching costs, which necessitates dedicated connection pooling (e.g., PgBouncer) in high-concurrency environments.

More in [2. Process Architecture & The Multi-Process Model](#2-process-architecture--the-multi-process-model).

</details>

<details><summary>2. Explain the phenomenon of "double buffering" in PostgreSQL. Why is setting `shared_buffers` to 90% of RAM an anti-pattern?</summary>

PostgreSQL utilizes standard buffered operating system read and write calls (unless Direct I/O is enabled). When a page is read from storage, the OS kernel caches it in the OS page cache before copying it into PostgreSQL's `shared_buffers`. If `shared_buffers` is allocated 90% of system RAM, nearly all cached pages are duplicated across both caches, wasting memory. Furthermore, memory starvation for private backend structures (`work_mem`, connection stacks) triggers OS kernel Out-Of-Memory (OOM) kills. The standard recommended allocation is 25% to 40% of physical RAM for `shared_buffers`, leaving the remainder for the OS cache and query work memory.

More in [3. Shared Memory & Double Buffering Mechanics](#3-shared-memory--double-buffering-mechanics).

</details>

<details><summary>3. What is the purpose of the line pointer (`ItemIdData`) array in the 8KB page? Why don't indexes point directly to byte offsets?</summary>

The line pointer array decouples logical tuple addressing from physical byte locations. An item pointer (`ctid = (block_number, offset_number)`) points to line pointer `offset_number` in the array after the page header, not to raw byte coordinates. When the page is defragmented, only the byte offsets in `ItemIdData` change. When a chain of Heap-Only Tuples (HOT) is pruned, the old line pointer becomes a redirect to the live version. Indexes need no update in either case, because their target `(block, offset)` remains valid.

More in [5. Physical Anatomy of an 8KB Storage Page](#5-physical-anatomy-of-an-8kb-storage-page).

</details>

<details><summary>4. What are the four forks of a PostgreSQL relation and what is the function of each?</summary>

1. **Main Fork**: The actual data blocks containing physical rows or index nodes.
2. **Free Space Map (`_fsm`)**: A binary tree tracking free space per page to rapidly locate blocks with room for new inserts.
3. **Visibility Map (`_vm`)**: Tracks all-visible (all tuples visible to all transactions, enabling Index-Only Scans) and all-frozen bits per page.
4. **Initialization Fork (`_init`)**: Exists only on unlogged tables and their indexes; used to reset the table to empty during crash recovery without reading WAL.

More in [4. The `$PGDATA` Directory Layout](#4-the-pgdata-directory-layout).

</details>

<details><summary>5. What changes occurred in PostgreSQL 18 regarding data checksums and I/O architecture?</summary>

PostgreSQL 18 enables cluster data checksums by default during `initdb` to protect against undetected bit-rot on storage devices. It also integrates an Asynchronous I/O (AIO) framework (`io_method = worker / io_uring`) which lets sequential scans, bitmap heap scans and vacuum queue several reads at once, and PostgreSQL 19 adjusts the number of I/O workers to the load (`io_min_workers`, `io_max_workers`).

More in [6. PostgreSQL 18 & 19 I/O Evolution](#6-postgresql-18--19-io-evolution).

</details>
