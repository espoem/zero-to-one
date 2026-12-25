# Module 10: Durability, Backup and Operations

Running SQLite in production means owning the jobs a database administrator does for a server: deciding what "committed" means, taking backups of a database that is being written to, detecting and repairing corruption, migrating the schema, and monitoring. SQLite gives precise tools for each job, and some tempting shortcuts that lose data. This module covers both. It ends with the session extension, which records changes as portable changesets, the building block of several sync systems.

> **More about the theory,** optional reading. You do not need it for this track. WAL/ARIES recovery theory, fsync semantics and the 2018 "fsyncgate" are in [data-systems Module 06](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md) and [Module 04 § 5](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md#5-linux-storage-mechanics-the-fsyncgate-flaw-o_direct-and-io_uring). Backup and PITR for a client/server database: [technologies/postgres Module 12](../../postgres/modules/12-durability-backup-and-pitr.md).

Proofs: [`examples/ts/10-durability-backup-and-operations.test.ts`](../examples/ts/10-durability-backup-and-operations.test.ts) (17 tests) and [`examples/ts/lib/migrate.ts`](../examples/ts/lib/migrate.ts).

---

## 1. The durability chain

A commit is durable only if every layer below SQLite keeps its promise:

```mermaid
flowchart TD
    A["SQLite calls fsync(): before COMMIT returns (FULL), or at a later checkpoint (NORMAL in WAL)"]
    A --> C["OS page cache flushed to the device"]
    C --> D["Device write cache flushed to stable media"]
    D --> E["Data survives power loss"]
```

| Layer | SQLite's control | Where it can lie |
| --- | --- | --- |
| SQLite | `PRAGMA synchronous` (OFF / NORMAL / FULL / EXTRA) | NORMAL in WAL mode skips the per-commit sync by design ([Module 06 § 5](./06-wal-mode.md#5-durability-synchronousnormal-versus-full)) |
| OS | `fsync()` / `fdatasync()`; on macOS, `F_FULLFSYNC` | macOS `fsync()` does **not** flush the drive's cache. SQLite uses `F_FULLFSYNC` only when `PRAGMA fullfsync = ON` (and `checkpoint_fullfsync` for checkpoints). Both are off by default. |
| Hypervisor and virtual disk | none | Some virtual disks acknowledge flushes they cache ("writeback" modes). |
| Device | none | Consumer SSDs without power-loss protection may acknowledge a flush early. |

#### System calls and barrier semantics: fsync vs fdatasync vs macOS F_FULLFSYNC

A write call only copies data into the cache of the operating system. Three calls push it further:

- **`fsync(fd)`** writes the data and all metadata of the file. On Linux it also tells the device to empty its write cache ([man page](https://man7.org/linux/man-pages/man2/fsync.2.html)).
- **`fdatasync(fd)`** does the same but skips metadata that a reader does not need, such as the time of the last change. The file size is written if it changed. This can save one write to the journal of the file system.
- **macOS**: `fsync()` moves the data to the drive, but the drive may keep it in its own volatile cache and may write it in another order. `fcntl(fd, F_FULLFSYNC)` also empties that cache. It is much slower, so SQLite uses it only with [`PRAGMA fullfsync = ON`](https://www.sqlite.org/pragma.html#pragma_fullfsync). Set it for data such as a ledger.

**What you can and cannot prove on a laptop.** Process crashes are provable, and [Module 05](./05-transactions-locking-and-rollback-journal.md#5-hot-journals-and-recovery) proves recovery after `SIGKILL`. Power loss is not provable without hardware fault injection: a killed process leaves its writes in the OS page cache, where they survive. Tests that "prove durability" with `kill -9` prove crash-atomicity, not durability.

Choosing a level:

| Data | Setting |
| --- | --- |
| Caches, derived data, anything rebuildable | WAL + `synchronous = NORMAL` |
| Typical web application state | WAL + `NORMAL`, accepting that the last commits before a power cut may roll back (never corrupt) |
| Ledgers, acknowledged messages, "saved" promises to users | WAL + `synchronous = FULL`; on macOS also `fullfsync = ON` |
| Bulk loads you can redo | `synchronous = OFF` for the load, then back to your normal level, followed by a checkpoint |

---

## 2. How SQLite databases get corrupted

SQLite is very resistant to corruption _from its own crashes_. The documented causes ([howtocorrupt](https://www.sqlite.org/howtocorrupt.html)) are almost all _outside_ SQLite:

| Category | Examples | Covered in |
| --- | --- | --- |
| File overwritten by something else | a stray write from another program or thread; restoring an old `-journal` or `-wal` next to a newer database; a backup tool copying a live file | § 2.1 (proven) |
| Locking failures | network filesystems; two copies of SQLite in one process with different lock tables; POSIX locks dropped by an unrelated `close()`; renaming or unlinking a database while it is open | [Module 05](./05-transactions-locking-and-rollback-journal.md#21-how-the-locks-are-implemented), [Module 09](./09-application-concurrency.md#6-network-filesystems-and-containers) |
| Failed syncs | disks or VMs that ignore flushes; `synchronous = OFF`; `journal_mode = MEMORY` or `OFF` with a crash | § 1, [Module 05](./05-transactions-locking-and-rollback-journal.md#6-journal-modes) (proven) |
| Deleting a hot journal or `-wal` | "cleaning up" stray files | § 2.2 (proven) |
| Hardware faults | bad memory, failing flash | – |
| Misuse of advanced features | `PRAGMA writable_schema` edits; `fork()` with open connections; memory-mapped I/O with buggy drivers | [Module 09](./09-application-concurrency.md#7-fork-process-pools-and-lock-lifetimes) |
| SQLite bugs | rare; the WAL-reset race of 2010–2026 is the notable recent one | [Module 06](./06-wal-mode.md#7-the-wal-reset-bug-20102026) |

### 2.1 Detecting and repairing corruption

The test simulates a stray write: it zeroes 512 bytes in the middle of an index leaf page, from outside SQLite. Then:

- `PRAGMA integrity_check` reports problems instead of `ok`.
- Because only an **index** was damaged, `REINDEX t_v` rebuilds it from the table, and `integrity_check` returns `ok` again (proven).

| Check | What it verifies | Cost |
| --- | --- | --- |
| `PRAGMA quick_check` | page structure, cell order within pages, `NOT NULL` and `CHECK` | O(N) |
| `PRAGMA integrity_check` | all of the above, plus that every index matches its table | O(N log N); minutes on large files |
| `PRAGMA integrity_check(table)` (3.33+) | one table and its indexes | proportional |
| `PRAGMA foreign_key_check` | referential integrity | per FK |

Repair options, from least to most invasive:

1. **Index-only damage**: `REINDEX`.
2. **Table damage with a readable file**: `.recover` in the CLI (or the `sqlite3_recover` API), which salvages as many rows as possible into SQL text or a new database, including rows from free pages. It is better than `.dump`, which stops at the first error.
3. **Restore from backup** and replay what you can.

#### Forensics procedure: interpreting integrity_check errors and .recover triage

When `PRAGMA integrity_check` reports errors, work in this order:

1. **Freeze and isolate**: Stop every process that has the database open, then copy `app.db`, `-wal` and `-journal` together and work on the copy. `chmod 444` is not enough, because connections that are already open keep writing.
2. **Read the messages**. Most start with the place, such as `Tree 5 page 12 cell 3:`
   - `Rowid N out of order`: the rows of a table B-tree are not sorted. Lookups by rowid can miss rows.
   - `free space corruption`: the list of free blocks inside one page is damaged. The next insert into this page can overwrite live rows.
   - `Freelist: …`: the list of unused pages is damaged. A page in use can be handed out again.
   - `row N missing from index X` or `wrong # of entries in index X`: index and table differ. If only these messages appear, `REINDEX X` repairs the database without data loss.
3. **Execute low-level recovery via `.recover`**: The standard `.dump` command navigates B-tree pointer hierarchies from root pages downward, failing completely when encountering a broken interior pointer. In contrast, the `.recover` tool (and `sqlite3_recover` C API) sweeps the file sequentially page by page:
   - Identifies candidate leaf page headers and serial record types directly from raw bytes.
   - Salvages uncorrupted rows even from orphaned pages disconnected from B-tree root nodes.
   - Extracts payload records from the freelist.

```bash
# Production forensic recovery pipeline: run it in the directory of the copy
sqlite3 app.db "PRAGMA integrity_check;" > /tmp/integrity_errors.log
sqlite3 app.db ".recover" | sqlite3 recovered.db
sqlite3 recovered.db "PRAGMA integrity_check;"
sqlite3 recovered.db "PRAGMA foreign_key_check;"
```

Corruption that keeps recurring is a symptom of one of the categories above. Find the cause before restoring, or the restored copy will be corrupted too.

### 2.2 Never delete `-wal` or `-journal`

The negative test copies only the main file of a live WAL database, which is equivalent to deleting `-wal` after a crash. A table created after the last checkpoint does not exist in the result. Deleting a hot rollback journal is worse: it leaves half-written pages in place ([Module 05 § 5](./05-transactions-locking-and-rollback-journal.md#5-hot-journals-and-recovery)).

### 2.3 Checksums

The file format has no per-page checksums by default. The `cksumvfs` extension stores an 8-byte checksum in each page's **reserved bytes** ([Module 04 § 2](./04-file-format-and-b-trees.md#2-the-100-byte-header), offset 20) and verifies it on every read, so silent media corruption becomes an `SQLITE_IOERR_DATA` error instead of wrong answers. It must be enabled when the database is created, or applied with `VACUUM` after setting the reserve size.

---

## 3. Backing up a live database

| Method | Consistent? | Includes WAL-only commits? | Locks | Notes |
| --- | --- | --- | --- | --- |
| `cp app.db` while in use | **no** | **no** (proven) | none | Can capture a torn mix of pages, or miss the WAL. Unsafe. |
| Filesystem or volume snapshot (LVM, ZFS, EBS) | crash-consistent, _if_ it captures `db`, `-wal` and `-journal` atomically | yes | none | Restoring it is like recovering from a power cut. |
| `.dump` / `iterdump()` | yes (one read transaction); with `iterdump()` only after your own `BEGIN` | yes | read snapshot | Logical SQL text; slow to restore; portable across versions. |
| **`VACUUM INTO 'file'`** (3.27+) | yes | yes (proven) | read transaction | Compact, self-contained copy in rollback mode (proven); fails if the target exists and is not empty (proven). |
| **Online backup API** | yes | yes | short read locks per step | Incremental; see § 3.1. |
| `serialize()` | yes | yes | read transaction | Whole database into memory; for small databases and tests. |
| Litestream-style WAL shipping | continuous | yes | long read transaction | Point-in-time recovery; see [Module 11](./11-edge-and-distributed-sqlite.md). |

### 3.1 The online backup API

`sqlite3_backup_init/step/finish` copies a database page by page into another database ([backup.html](https://www.sqlite.org/backup.html)):

<!-- algorithm: ONLINE-BACKUP lib=../examples/ts/lib/10-online-backup.ts#simulateOnlineBackup -->

```text
ONLINE-BACKUP(src, dst, pages_per_step)
  1  b ← backup_init(dst, src)
  2  repeat
  3      // invariant: copied pages never exceed the source page count and a restart loses progress only while external writes continue
  4      rc ← backup_step(b, pages_per_step)   ▹ read transaction on src for the duration of the step
  5      if src was written by ANOTHER connection since the last step
  6          the next step restarts from page 1  ▹ writes through the SAME connection are mirrored instead
  7      sleep or yield between steps            ▹ lets writers in
  8  until rc = SQLITE_DONE
  9  backup_finish(b)
```

**Optimizations:** copying in bounded steps keeps each source read transaction short so writers are not blocked for the whole copy; a step of `-1` or a large page size eliminates restarts on busy databases at the cost of one long read transaction (harmless to writers in WAL mode). Running the backup through the writing connection mirrors writes instead of restarting. Implemented in [`../examples/ts/lib/10-online-backup.ts`](../examples/ts/lib/10-online-backup.ts). Complexity: O(pages) copied per pass, O(1) state beyond the copied prefix.

better-sqlite3 exposes it as `await db.backup(dest, { progress })`, where `progress` returns the number of pages for the next step. `node:sqlite` exposes `await backup(db, path)`. The test runs a backup in steps of five pages while another connection inserts a row after the first step, and the copy passes `integrity_check`.

Line 5 is the operational trap. On a busy database written by _other_ connections, small steps may restart forever: an earlier version of this track's test, which wrote on every step, never finished. Mitigations: use large steps, or `-1` to copy everything in one step under one read transaction (in WAL mode this does not block writers); run the backup through the same connection that does the writing; or use `VACUUM INTO`.

#### Online backup API (`sqlite3_backup_step`) vs `VACUUM INTO`

| Dimension | `sqlite3_backup_step` | `VACUUM INTO 'dest.db'` |
| --- | --- | --- |
| Transaction scope | Short read lock per step (or single read transaction if `pages = -1`) | Single continuous read transaction throughout the entire operation |
| Impact of concurrent writes | Restarts from page 1 if written by an _external_ connection; mirrors writes from the _same_ connection | Readers in WAL mode see snapshot at statement start; writers never interrupt or restart it |
| Storage optimization | Direct page-for-page copy; retains freelist fragmentation and B-tree page sparseness | Completely defragments database; rebuilds B-trees; drops unused freelist pages |
| Output journal mode | Mirrors source database journal mode (or empty destination) | Outputs a clean, single-file rollback-mode database (`journal_mode = DELETE`) |
| Destination precondition | Destination file must be openable via SQLite | Destination file must not exist or must be empty (otherwise `SQLITE_ERROR`) |
| I/O throttle control | Yes; caller can pause and sleep between steps to yield I/O bandwidth to application traffic | No; runs as a single batch SQL statement to completion |

```ts
// backup-comparison.ts - Contrasting incremental backup with VACUUM INTO
import Database from 'better-sqlite3';

const db = new Database('production.db');

// Strategy 1: Throttled incremental online backup (non-blocking for I/O)
await db.backup('incremental-backup.db', {
  progress({ totalPages, remainingPages }) {
    console.info(`Backup progress: ${((1 - remainingPages / totalPages) * 100).toFixed(1)}%`);
    return 100; // Copy in 100-page increments (yields to OS I/O scheduler)
  },
});

// Strategy 2: Compact copy from one read transaction
db.exec("VACUUM INTO 'compact-snapshot.db'");
```

### 3.2 Restore drills

A backup that has never been restored is a hope, not a backup. A restore drill for SQLite is cheap: copy the backup to a scratch path, open it, run `PRAGMA integrity_check`, run `PRAGMA foreign_key_check`, compare row counts with expectations, and check `user_version` against the application's migration list.

#### Litestream continuous WAL shipping and point-in-time recovery (PITR) drill runbook

Litestream runs as a second process, reads the `-wal` file and uploads the changed pages as LTX files, once per second by default. A crash of the host therefore loses about the last second. [Module 11 § 3.2](./11-edge-and-distributed-sqlite.md#32-what-litestream-adds) explains the files and their levels. Older guides describe _generations_ and the command `litestream generations`; version 0.5 has neither.

##### PITR drill runbook

Run this drill regularly, in CI or staging, with a moment before an imagined mistake:

```bash
# 1. List the files in the replica with their levels and times
litestream ltx -level all s3://example-backups/app

# 2. Show the local replication state of the database
litestream status /var/lib/app.db

# 3. Restore the state just before that moment; the output file must not exist yet
litestream restore \
  -timestamp "2026-11-07T12:00:00Z" \
  -o /tmp/restored-app.db \
  s3://example-backups/app

# 4. Check the restored database
sqlite3 /tmp/restored-app.db <<'EOF'
PRAGMA integrity_check;
PRAGMA foreign_key_check;
SELECT 'Schema Version:', user_version FROM pragma_user_version();
SELECT 'Row Count Verification:', count(*) FROM orders;
EOF
```

Bad rows do not change the exit code of `sqlite3`. In CI, compare the output with the expected text.

---

## 4. Monitoring

| Signal | How | Alert when |
| --- | --- | --- |
| WAL size | `stat app.db-wal`; `wal_checkpoint(NOOP)` (3.51+) or `PASSIVE` results | far above `wal_autocheckpoint × page_size` ([Module 06 § 6.3](./06-wal-mode.md#63-checkpoint-starvation)) |
| Busy errors | count `SQLITE_BUSY*` in the data layer | any sustained rate |
| Free pages | `PRAGMA freelist_count` vs `page_count` | large fraction after deletes ([Module 04](./04-file-format-and-b-trees.md#7-free-space-vacuum-and-auto_vacuum)) |
| Change detection | `PRAGMA data_version` | – (used for cache invalidation, below) |
| Integrity | `quick_check` on a schedule, `integrity_check` on backups | anything but `ok` |
| Slow statements | timings in the application; `.timer on` / `.eqp on` in the CLI | – |

`PRAGMA data_version` returns a value that changes when **another** connection commits, and stays the same for the connection's own commits (proven). An in-process cache can check it before serving and invalidate itself when someone else wrote. It is cheaper than polling the data.

---

## 5. Schema migrations with `user_version`

`PRAGMA user_version` is a 32-bit integer in the database header (offset 60) that SQLite never interprets. It is the conventional schema version. [`migrate.ts`](../examples/ts/lib/migrate.ts) applies a list of migrations:

<!-- algorithm: MIGRATE lib=../examples/ts/lib/migrate.ts#migrate -->

```text
MIGRATE(user_version, migrations)
  1  v ← user_version
  2  if v > |migrations|: raise error        ▹ refuse old code on a newer schema; line 6 checks again
  3  while v < |migrations|
  4      BEGIN IMMEDIATE
  5      // invariant: after each committed iteration, user_version = v and the schema matches migrations[1..v]
  6      if user_version ≠ v: ROLLBACK; v ← v + 1; continue   ▹ another process applied it while we waited
  7      apply migrations[v]; user_version ← v + 1; check foreign keys
  8      COMMIT; v ← v + 1
  9  return user_version
```

**Optimizations:** wrapping DDL and the `user_version` bump in one `BEGIN IMMEDIATE` transaction makes a failed migration roll back both together, and re-checking the version under the write lock makes concurrent starts idempotent at the cost of a single write-lock acquisition per migration. `MIGRATE` runs O(|migrations|) transactions in O(1) extra space. Bounded-checked by `../examples/ts/tla/10-migrations.tla.ts`.

```ts
function knownVersion(db: Database.Database, newest: number): number {
  const version = db.pragma('user_version', { simple: true }) as number;
  if (version > newest) {
    throw new Error(`database is at version ${version}, newer than this code (${newest})`);
  }
  return version;
}

export function migrate(db: Database.Database, migrations: readonly Migration[]): number {
  for (let v = knownVersion(db, migrations.length); v < migrations.length; v++) {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (knownVersion(db, migrations.length) !== v) {
        db.exec('ROLLBACK');
        continue;
      }
      migrations[v]!(db);
      db.pragma(`user_version = ${v + 1}`);
      const fk = db.pragma('foreign_key_check') as unknown[];
      if (fk.length > 0)
        throw new Error(`migration ${v + 1} left ${fk.length} foreign key violations`);
      db.exec('COMMIT');
    } catch (e) {
      if (db.inTransaction) db.exec('ROLLBACK');
      throw e;
    }
  }
  return db.pragma('user_version', { simple: true }) as number;
}
```

The properties it relies on, all proven:

- **DDL is transactional in SQLite.** A failed migration rolls back its `ALTER TABLE` _and_ its version bump together, leaving the database at version 3 with no half-added column.
- **Idempotent**: running it twice applies nothing the second time.
- **Refuses downgrades**: old code against a newer database throws instead of running against a schema it does not understand, also when the newer code migrates while the old code waits for the lock.
- The version is re-checked **under the write lock**, so two processes starting at once do not both apply the same migration.

Migrations that need the 12-step rebuild must turn `foreign_keys` off _outside_ the transaction ([Module 03 § 7](./03-sql-dialect-and-features.md#7-alter-table-and-the-12-step-rebuild)), so they need a variant of this loop that toggles the pragma around `BEGIN` and `COMMIT`.

#### Deterministic migration harness with 12-step table rebuilds and safety gates

For schema transformations beyond `ALTER TABLE ADD COLUMN` (such as a new column type, a new `UNIQUE` or foreign key, or dropping a column before 3.35.0), a migration needs the official 12-step table rebuild:

```ts
// table-rebuild-migration.ts - Safe 12-step schema migration harness
export function rebuildTableMigration(db: Database.Database): void {
  // Step 1: Foreign key enforcement must be disabled outside an active transaction
  db.pragma('foreign_keys = OFF');
  try {
    db.exec('BEGIN IMMEDIATE');
    // Step 2: Create temporary table with desired target schema
    db.exec(`
      CREATE TABLE users_new (
        id INTEGER PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        role TEXT NOT NULL DEFAULT 'viewer',
        created_at INTEGER NOT NULL
      );
    `);

    // Step 3: Copy data from surviving columns
    db.exec(
      'INSERT INTO users_new (id, email, role, created_at) SELECT id, email, role, created_at FROM users;',
    );

    // Step 4: Drop old table and rename new table
    db.exec('DROP TABLE users;');
    db.exec('ALTER TABLE users_new RENAME TO users;');

    // Step 5: Recreate every index and trigger of the old table; DROP TABLE removed them
    db.exec('CREATE INDEX idx_users_role ON users (role);');

    // Step 6: Post-rebuild integrity verification gate
    const fkErrors = db.pragma('foreign_key_check') as unknown[];
    if (fkErrors.length > 0)
      throw new Error(`Rebuild failed: ${fkErrors.length} foreign key errors`);

    db.exec('COMMIT');
  } catch (err) {
    if (db.inTransaction) db.exec('ROLLBACK');
    throw err;
  } finally {
    // Step 7: Restore foreign key enforcement
    db.pragma('foreign_keys = ON');
  }
}
```

---

## 6. Sessions and changesets

The [session extension](https://www.sqlite.org/sessionintro.html) (compile option `SQLITE_ENABLE_SESSION`; built into `node:sqlite`, not into better-sqlite3) records the changes made to attached tables and serialises them as a **changeset**: for each changed row, the operation, the primary key, the old values and the new values. A **patchset** is a smaller variant without old values for updates.

```ts
const session = a.createSession({ table: 'item' });
a.exec("UPDATE item SET qty = 7 WHERE id = 1; INSERT INTO item VALUES (2, 'pear', 1)");
b.applyChangeset(session.changeset()); // true: b now has the same changes
```

Applying a changeset checks each change against the target. An `UPDATE` whose recorded _old_ values no longer match the target row is a **conflict**. `node:sqlite`'s default conflict handler aborts, and the test shows `applyChangeset` returning `false` and leaving the diverged target untouched. A custom `onConflict` can choose to omit the change, replace the row, or abort.

Uses and limits:

- Offline sync: record changes on a device, ship the changeset, apply it on the server with a conflict policy.
- Undo: `sqlite3changeset_invert()` produces the inverse changeset.
- Audit and replication of selected tables.
- **Only tables with a declared `PRIMARY KEY` are tracked**; changes made by the schema itself (DDL) are not recorded.

The session extension is the low-level mechanism. CRDT-based systems (cr-sqlite) and Turso's sync add conflict-free or last-push-wins semantics on top of similar ideas ([Module 11](./11-edge-and-distributed-sqlite.md), [Module 12](./12-libsql-and-turso.md)).

---

## 7. Encryption at rest

Upstream SQLite stores pages in plain text. Options, for orientation only (out of scope for proofs):

| Option | Kind |
| --- | --- |
| SEE (SQLite Encryption Extension) | proprietary, from the SQLite developers |
| SQLCipher | open-source fork with AES-256 page encryption |
| libSQL / Turso encryption | fork-specific ([Module 12](./12-libsql-and-turso.md)) |
| Full-disk or volume encryption | transparent to SQLite; protects against stolen disks, not a compromised host |

All page-level schemes use the per-page **reserved bytes** for an IV and MAC, which is why the reserved-space field exists in the header.

---

## 8. Then vs now

| Topic | Then | Now |
| --- | --- | --- |
| Live backups | `.dump`, or the backup API (3.6.11+, 2009) | `VACUUM INTO` (3.27.0, 2019) for compact one-shot copies; WAL shipping for continuous backup |
| Salvaging corrupt files | `.dump` (stops at errors) | `.recover` (3.29.0+) and the `sqlite3_recover` API (3.40.0+) |
| Per-table checks | whole database only | `integrity_check(table)` (3.33.0+) |
| Space reports | `sqlite3_analyzer` | `.diskused` (3.54.0) |
| WAL inspection | PASSIVE checkpoint as a probe | `wal_checkpoint(NOOP)` (3.51.0) |
| Completeness of `integrity_check` | surplus entries in a partial index were not reported; `quick_check` missed rows of a `WITHOUT ROWID` table in the wrong order | both are reported (3.55.0), so an old file can fail the check for the first time after an upgrade |
| Restored indexes on expressions after upgrades | – | `REINDEX EXPRESSIONS` (3.53.0) after the 3.52 incident |

---

## 9. Production failure modes

1. **`cp` of a live database** as the backup. Proven to miss data.
2. **Backup API that never finishes** because other connections write between steps.
3. **Deleting `-wal` or `-journal`** during "cleanup". Proven to lose data.
4. **macOS durability assumed from `fsync()`** without `fullfsync`.
5. **Restoring from a backup without finding the cause** of corruption.
6. **Migrations without a version check under the write lock**, run twice by two processes.
7. **Old code running against a newer schema** because the migration tool did not refuse downgrades.
8. **Changesets applied without a conflict policy** on diverged replicas.
9. **Untested restores.**

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: `serialize()` of a WAL-mode database cannot be opened directly from memory**

- **Naive assumption / failure mode:** A backup routine calls `db.serialize()` on a WAL-mode connection and opens the returned bytes with `new Database(buffer)`.
- **Mechanism and observable signal:** The serialized image keeps WAL flags in the header (read/write version bytes = 2), so opening it from memory fails because there is no `-wal`/`-shm` companion; switching the source to `journal_mode=DELETE` checkpoints the WAL into the image and makes it openable.
- **Production practice and trade-off:** Use `VACUUM INTO` or the backup API for live WAL databases, or switch the source to `journal_mode=DELETE` before `serialize()` when an in-memory snapshot is required; the mode switch costs a checkpoint but produces a self-contained image.

**Case 2: `PRAGMA data_version` is treated as a self-change counter**

- **Naive assumption / failure mode:** An in-process cache reads `PRAGMA data_version`, performs its own writes, and expects the value to increase every time.
- **Mechanism and observable signal:** `data_version` changes only when another connection commits; the connection's own commits leave it unchanged, so the cache keeps serving the old value after a write through its own connection.
- **Production practice and trade-off:** Update or drop the cached entry in the code that writes, and compare `data_version` before serving to find the commits of others; the check costs one cheap pragma per read.

**Case 3: A fixed-path `VACUUM INTO` backup fails on the second night**

- **Naive assumption / failure mode:** A cron job runs `VACUUM INTO 'backup.db'` to the same path every night, assuming it overwrites the previous snapshot.
- **Mechanism and observable signal:** `VACUUM INTO` refuses to write to an existing non-empty file and raises `SQLITE_ERROR`, so only the first run succeeds and later backups silently fail if exit codes are unmonitored.
- **Production practice and trade-off:** Write to a timestamped or temporary name, validate it, and atomically rename over the previous snapshot; staging adds file management and cleanup but guarantees a complete, non-partial backup is swapped in.

## Expert and Niche Boundary Cases

- **A failing migration rolls back DDL and its version bump together — Trigger:** A migration adds a column and then fails on a syntax error inside the migration transaction. **Observable signal:** `migrate()` throws, `PRAGMA user_version` stays at the previous value (3), and the added column is absent. **Blast radius:** Half-applied schema with a version advertising success breaks later migrations and application startup. **Decision/containment rule:** Run each migration and its `user_version` bump in one `BEGIN IMMEDIATE` transaction and re-check the version under the write lock. Proof: [`../examples/ts/10-durability-backup-and-operations.test.ts`](../examples/ts/10-durability-backup-and-operations.test.ts) › `"negative: a failing migration rolls back with its version bump"` — asserts the throw, version 3, and the absent column.
- **Old code refuses to run against a newer database — Trigger:** A binary that knows three migrations opens a database whose `user_version` is 9. **Observable signal:** `migrate()` throws `database is at version 9, newer than this code (3)` before touching the schema. **Blast radius:** Running older code against a newer schema can corrupt rows or silently misread columns. **Decision/containment rule:** Keep the downgrade refusal as a hard startup error and roll back deployments with schema-compatible app versions rather than bypassing the check. Proof: [`../examples/ts/10-durability-backup-and-operations.test.ts`](../examples/ts/10-durability-backup-and-operations.test.ts) › `"negative: refuses to run old code against a newer database"` — asserts the error for `user_version = 9` against three migrations.
- **A changeset conflict aborts and leaves the target untouched — Trigger:** A changeset updates row 1 from old value 5 to 6, but the target replica already holds 99. **Observable signal:** `applyChangeset` returns `false` and the target row remains 99; a custom `onConflict` policy would be needed to omit or replace. **Blast radius:** A sync caller that ignores the false return thinks the change applied and diverges further. **Decision/containment rule:** Check the boolean result or install an explicit conflict handler matching the sync protocol (omit, replace, or abort). Proof: [`../examples/ts/10-durability-backup-and-operations.test.ts`](../examples/ts/10-durability-backup-and-operations.test.ts) › `"negative: a conflicting target makes applyChangeset abort by default"` — asserts the `false` result and that the diverged value 99 is preserved.

## Continuity

- **Previous module:** [Module 09: Concurrency in Applications](09-application-concurrency.md)
- **Next module:** [Module 11: SQLite at the Edge and Distributed SQLite](11-edge-and-distributed-sqlite.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — ordered route stop 10, durability, backups and operations.
- **More about the theory,** optional reading: [data-systems · Module 06: Durability, WAL and Crash Recovery](../../../architecture/data-systems/modules/06-durability-wal-and-crash-recovery.md) and [data-systems · Module 04 §5: Linux Storage Mechanics: The "fsyncgate" Flaw, O_DIRECT and io_uring](../../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md#5-linux-storage-mechanics-the-fsyncgate-flaw-o_direct-and-io_uring) own crash-recovery and fsync theory; this track adds SQLite's durability chain, corruption catalogue, backup APIs, `user_version` migrations and changesets.

## Interview Drill

<details><summary>1. How do you back up a SQLite database that is being written to?</summary>

Use `VACUUM INTO 'backup.db'`, which produces a consistent, compact, self-contained copy from one read transaction, or the online backup API, which copies pages incrementally. In WAL mode neither blocks writers for long. For continuous backups with point-in-time recovery, use a tool that ships the changes from the WAL, like Litestream. Never `cp` the main file while it is in use: it misses WAL-only commits and can capture torn pages. More in [3. Backing up a live database](#3-backing-up-a-live-database).

</details>

<details><summary>2. Why might an online backup never complete?</summary>

If another connection writes to the source between steps, the backup restarts from the first page at the next step. With small steps on a busy database it can restart forever. Use large steps or a single step (`-1`), run it through the connection that does the writes (whose changes are mirrored instead), or use `VACUUM INTO`. More in [3.1 The online backup API](#31-the-online-backup-api).

</details>

<details><summary>3. <code>PRAGMA integrity_check</code> reports errors. What do you do?</summary>

Stop writes and take a copy of the files as they are (including `-wal`). If only indexes are affected, `REINDEX` repairs them. Otherwise salvage with `.recover` into a new database, or restore from the last good backup. Then find the cause using the documented categories (stray writes, network filesystems, deleted journals, failing syncs or hardware), or the corruption will recur. More in [2.1 Detecting and repairing corruption](#21-detecting-and-repairing-corruption).

</details>

<details><summary>4. Is a commit durable after <code>COMMIT</code> returns?</summary>

Only as durable as the settings and hardware allow. With `synchronous=FULL` SQLite has called fsync, so the data survives power loss if the OS, hypervisor and drive honour flushes. On macOS that also requires `fullfsync`. With WAL and `synchronous=NORMAL`, the last commits can roll back after power loss, though the database stays consistent. A process crash alone never loses a committed transaction. More in [1. The durability chain](#1-the-durability-chain).

</details>

<details><summary>5. How would you implement schema migrations for an embedded SQLite database?</summary>

Store the schema version in `PRAGMA user_version`. On startup, apply each pending migration in its own `BEGIN IMMEDIATE` transaction together with the version bump (DDL is transactional, so failures roll back cleanly), re-check the version under the write lock to avoid double application by concurrent processes, run `foreign_key_check` and roll back if it returns a row, and refuse to run when the database version is newer than the code knows. Table rebuilds need foreign keys toggled outside the transaction. More in [5. Schema migrations with `user_version`](#5-schema-migrations-with-user_version).

</details>

<details><summary>6. What is a changeset, and what is a conflict when applying one?</summary>

A serialised record, produced by the session extension, of row-level changes to tables with primary keys: operation, primary key, old values and new values. When applied to another database, an insert conflicts if the row already exists, and an update or delete conflicts if the row is missing or its current values differ from the recorded old values. The conflict handler decides whether to omit the change, replace the row, or abort the whole application. More in [6. Sessions and changesets](#6-sessions-and-changesets).

</details>

<details><summary>7. How can an application cheaply detect that another process changed the database?</summary>

`PRAGMA data_version` returns a value that changes whenever another connection commits, and not for the connection's own commits. Checking it before reading from an in-process cache allows precise invalidation without polling the data. More in [4. Monitoring](#4-monitoring).

</details>
