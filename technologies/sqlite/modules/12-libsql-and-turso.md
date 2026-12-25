# Module 12: libSQL and Turso

Two different projects share the Turso name, and confusing them causes most of the mistakes people make with them:

1. **libSQL** is an open-contribution **fork of the SQLite C code** (2022). It adds a server (`sqld`), a network protocol, embedded replicas and native vectors. Its SQLite base is **3.45.1**.
2. **Turso Database** (formerly _Limbo_) is a **ground-up rewrite of SQLite in Rust** (announced December 2024, renamed in June 2025). It targets SQLite compatibility (it reports `sqlite_version()` 3.50.4) and adds MVCC concurrent writers, change data capture, local encryption and sync. It is still **0.x**: 0.8.4 is the latest stable version on 2026-12-24.

**Turso Cloud** is the company's hosted platform, which serves both. This module is part of the SQLite track by owner decision, because most of the concepts are SQLite's. It is to be revisited when Turso Database reaches 1.0.

> **More about the theory,** optional reading. You do not need it for this track. MVCC and optimistic concurrency theory: [data-systems Module 05 § 4](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md#4-optimistic-concurrency-control-occ). Replication lag anomalies: [data-systems Module 07 § 3](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#3-replication-lag-anomalies). Vector ANN (HNSW, DiskANN-style graphs): [data-systems Module 03 § 4](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#4-vector-search-and-approximate-nearest-neighbors-ann). CDC: [data-systems Module 07 § 4](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#4-physical-versus-logical-replication-and-change-data-capture-cdc).

Proofs: [`examples/ts/12-libsql-and-turso.test.ts`](../examples/ts/12-libsql-and-turso.test.ts) (local tests) and [`examples/ts/integration/embedded-replica.test.ts`](../examples/ts/integration/embedded-replica.test.ts) (needs a remote primary; skips otherwise).

---

## 1. Lineage

```mermaid
flowchart LR
    S["SQLite (public domain, closed to outside contributions)"] -->|"fork, 2022"| L["libSQL (C, MIT): sqld, Hrana, embedded replicas, vectors"]
    S -.->|"compatibility target"| T["Turso Database, ex-Limbo (Rust, MIT): MVCC, CDC, async I/O, encryption, sync"]
    L --> C["Turso Cloud (closed-source server)"]
    T --> C
```

| Project | Language, licence | SQLite base | Status (verified 2026-12) |
| --- | --- | --- | --- |
| SQLite | C, public domain | 3.55.0 | upstream |
| libSQL | C fork, MIT | **3.45.1** (proven via `@libsql/client` 0.18.0) | labelled by Turso as "Legacy (libSQL): battle-tested, ORM support", still supported |
| Turso Database | Rust rewrite, MIT | reports **3.50.4** (proven via `@tursodatabase/database` 0.8.4) | 0.x; APIs change between minors |
| Turso Cloud | closed-source server | – | moved to AWS in January 2025; new users lost edge replicas, multi-database schemas and `ATTACH` (per Turso's January 2025 announcement) |

Why fork at all? SQLite does not accept outside contributions ([Module 01 § 1](./01-what-sqlite-is-bindings-and-cli.md#1-formal-definition)), so features such as a network server or vector types cannot be upstreamed. Why rewrite? A fork cannot change SQLite's core architecture (single writer, synchronous I/O, C memory safety) without diverging so far that merging upstream fixes becomes impossible. That is exactly the problem libSQL ran into, as § 2.4 shows.

---

## 2. libSQL

### 2.1 Client, server and protocol

`@libsql/client` speaks to three kinds of target through one API:

| URL | Engine | Transport |
| --- | --- | --- |
| `file:app.db`, `:memory:` | the embedded libSQL library | in-process |
| `libsql://…turso.io`, `https://…` | a remote `sqld` / Turso Cloud | **Hrana** over HTTP or WebSocket |
| `file:replica.db` + `syncUrl` | embedded replica (§ 2.3) | local reads, remote writes |

The API is Promise-based, and statements are sent as `execute()`, `batch()` or interactive `transaction()` calls. Mode names map onto SQLite's transaction types ([Module 05 § 1.1](./05-transactions-locking-and-rollback-journal.md#11-how-the-bindings-expose-transactions)): `'write'` → `BEGIN IMMEDIATE` (proven: a second client gets `SQLITE_BUSY` while the transaction is open), `'read'` → a read-only transaction, `'deferred'` → `BEGIN DEFERRED`. `batch(stmts, 'write')` runs a list in one transaction, so one failing statement rolls back the whole batch (proven). Over the network, a batch is one round trip, which matters far more than it does in-process.

### 2.2 Native vectors

libSQL adds vector column types (`F32_BLOB(n)`, also `F64_BLOB`, `F8_BLOB`, `F1BIT_BLOB`), constructor functions (`vector32('[…]')`), distance functions, and an **approximate nearest-neighbour index based on DiskANN**:

```sql
CREATE TABLE doc(id INTEGER PRIMARY KEY, title TEXT, category TEXT, emb F32_BLOB(3));
CREATE INDEX doc_emb ON doc(libsql_vector_idx(emb));
SELECT d.title
FROM vector_top_k('doc_emb', vector32('[1,0,0]'), 2) AS k
JOIN doc AS d ON d.rowid = k.id;
```

The test finds the two nearest documents through the index, and the exact nearest by `ORDER BY vector_distance_cos(...)`. The negative test shows an SQLite-flavoured trap: `F32_BLOB(3)` is a declared type with **affinity, not enforcement** ([Module 02 § 1.2](./02-type-system-and-schema.md#12-type-affinity-the-five-rules)). A 2-dimensional vector is stored in it without complaint. Only the vector index rejects it ("dimensions are different: 2 != 3"), and distance functions reject mismatched lengths. If the column is not indexed, validate the length in code or with `CHECK (length(emb) = 12)`: four bytes for each of the three numbers.

`vector_top_k` returns **approximate** neighbours (it is an ANN index), and a selective `WHERE` filter applied after the top-k can return fewer rows than asked for: **recall** is the share of the true best rows that you get, and here it collapses because the filter runs too late. Over-fetch (ask for k × 10) and filter, or filter first and use exact distance on the smaller set.

#### Hybrid search and DiskANN indexing options

libSQL enables composite queries joining structured relational filters with vector embeddings:

```sql
-- Hybrid semantic search: relational filtering combined with DiskANN top-k
SELECT d.id, d.title, d.category,
       vector_distance_cos(d.emb, vector32('[0.15, -0.42, 0.88]')) AS cos_dist
FROM vector_top_k('doc_emb', vector32('[0.15, -0.42, 0.88]'), 20) AS k
JOIN doc AS d ON d.rowid = k.id
WHERE d.category = 'engineering'
ORDER BY cos_dist ASC
LIMIT 5;
```

| Vector Parameter | Function / Syntax | Semantic Meaning |
| --- | --- | --- |
| Column Declaration | `emb F32_BLOB(1536)` | Declares a column for vectors of 1,536 32-bit floats (6,144 bytes); SQLite does not check the length |
| Index Construction | `CREATE INDEX idx ON tbl(libsql_vector_idx(col))` | Builds a Vamana graph on disk with configurable out-degree ($R$) and search list ($L$) |
| Cosine Distance | `vector_distance_cos(v1, v2)` | Computes $1 - \frac{v_1 \cdot v_2}{\|v_1\| \|v_2\|}$; ideal for normalized language model embeddings |
| L2 Euclidean Distance | `vector_distance_l2(v1, v2)` | Computes $\sqrt{\sum (v_{1i} - v_{2i})^2}$ for unnormalized coordinate spaces |

### 2.3 Embedded replicas

An embedded replica is a local libSQL database file kept in sync with a remote primary:

```ts
const db = createClient({
  url: 'file:replica.db',
  syncUrl: 'libsql://<db>-<org>.turso.io',
  authToken: process.env.TURSO_AUTH_TOKEN,
  syncInterval: 60, // seconds between background syncs (optional)
});
await db.sync(); // pull new frames from the primary
```

Semantics, from the Turso documentation: **reads are local; writes are sent to the primary and then reflected back to the replica**. Write transactions are forwarded and cannot run in parallel; read transactions run locally in parallel. Replication is WAL-frame based, the same principle proven in [Module 11 § 3.1](./11-edge-and-distributed-sqlite.md#31-the-principle-proven).

The consequence is the classic replication-lag anomaly. With `readYourWrites: false` (an option in the 0.18 client config), a value written through the primary is invisible to local reads until the next `sync()`. The integration test proves exactly that window against a real primary. The client's `readYourWrites` option exists to make a connection see its own writes after it writes; it does not make _other_ processes' writes visible. Reads of other clients' writes are stale until the next successful sync.

### 2.4 The cost of the fork: version lag

libSQL's base is 3.45.1 (2024-01). New upstream SQL features since then are missing, and the test proves a representative sample:

| Missing feature | Upstream version | Proven |
| --- | --- | --- |
| `json_pretty()` | 3.46.0 | yes |
| two-argument `iif()` | 3.48.0 | yes |
| `unistr()` | 3.50.0 | yes |
| `jsonb_each`, `jsonb_tree`, `PRAGMA wal_checkpoint(NOOP)` | 3.51.0 | – |
| `ALTER COLUMN … SET NOT NULL`, `json_array_insert` | 3.53.0 | – |
| `end of month`, `weekday -N`, `%j` / `%J` | 3.54.0 | yes (`NULL`) |
| planner improvements of 3.46–3.55 | various | – |
| **the WAL-reset race fix** | 3.51.3 / 3.53.0 (backports 3.44.6, 3.50.7) | whether libSQL backported it could not be verified |

What libSQL _does_ have, proven: `STRICT` tables (3.37) and JSONB (3.45). The research brief for this track assumed those were missing; they are not. Never assume: assert.

---

## 3. Turso Database

### 3.1 What the rewrite changes

| Area | SQLite | Turso Database 0.8.4 |
| --- | --- | --- |
| Concurrency | one writer ([Module 05](./05-transactions-locking-and-rollback-journal.md), [Module 06](./06-wal-mode.md)) | **MVCC** journal mode with `BEGIN CONCURRENT` (§ 3.2) |
| I/O | synchronous VFS calls | asynchronous I/O (io_uring on Linux) |
| Change capture | session extension (opt-in build) | built-in CDC table (§ 3.3) |
| Encryption | none upstream (SEE, SQLCipher) | local page encryption with AEGIS or AES-GCM ciphers (§ 3.4) |
| Extensions | C loadable extensions, FTS5, R*Tree | its own extension format; **no FTS3/4/5** (proven), no SQLite `.so` loading; vector, UUID, regexp built in |
| Sync | – | Turso Sync push/pull (§ 3.5) |

### 3.2 MVCC and BEGIN CONCURRENT

[Concurrent writes](https://docs.turso.tech/tursodb/concurrent-writes) are enabled per connection and transaction:

```sql
PRAGMA journal_mode = 'mvcc';
BEGIN CONCURRENT;
UPDATE h SET n = n + 1 WHERE id = 2;
COMMIT;
```

The tests prove both halves of the semantics, with two connections on one file:

- **Disjoint rows commit concurrently.** Two `BEGIN CONCURRENT` transactions update rows 1 and 2 and both commit. In SQLite the second writer would have received `SQLITE_BUSY`.
- **Same row: one loses.** The second writer's `UPDATE` fails immediately with a **write-write conflict**, which ends its transaction (an explicit `ROLLBACK` afterwards fails with "no transaction is active"). Retrying the whole transaction succeeds, and the final value counts both increments: no lost update.

This is optimistic concurrency control with row-level conflict detection: transactions proceed without locks and the conflict is detected when two transactions write the same row.

<!-- algorithm: MVCC-CONFLICT lib=../examples/ts/lib/12-mvcc.ts#mvccConflict -->

```text
MVCC-CONFLICT(writeSetA, writeSetB)
  1  for each (txA, rowA) in writeSetA
  2      for each (txB, rowB) in writeSetB
  3          // invariant: txA and txB are distinct transactions of one database; a match means a write-write conflict
  4          if txA ≠ txB and rowA = rowB: return true
  5  return false
```

**Optimizations:** comparing row-level write sets makes disjoint-row commits independent, and an indexed write set (ordered by row id) can turn the nested loop into a merge join in O(|A| + |B|) time at the cost of sorting; the bounded model runs O(|A|·|B|) on small sets. The trade-off is that hot rows produce repeated aborts and retries. Implemented in [`../examples/ts/lib/12-mvcc.ts`](../examples/ts/lib/12-mvcc.ts) and exercised by the Turso MVCC tests.

Compared with SQLite's design:

|  | SQLite WAL | Turso MVCC |
| --- | --- | --- |
| Writers at once | 1 | many (`BEGIN CONCURRENT`) |
| Conflict granularity | whole database | row |
| Writer waits for writer | yes (busy handler) | no; a conflicting writer fails and retries |
| Hot rows | serialised, no wasted work | repeated conflicts and retries: throughput can collapse below SQLite's |

The last row is the important caveat. MVCC helps workloads whose writes are spread over many rows. A counter that every request increments is faster under SQLite's plain serialisation than under optimistic retries.

The 0.8.0 release notes include a change to "stop calling MVCC experimental". The [manual of version 0.8.4](https://github.com/tursodatabase/turso/blob/v0.8.4/docs/manual.md) still says that the mode is not ready for production and should not hold critical data. Follow the manual. Other features still sit behind an `experimental` option list in the JavaScript binding's types (for example `encryption`), so check per feature.

Conflict detection compares only the rows that both transactions **write**. A transaction that decides from rows it only reads can therefore commit a wrong result. In the test, two doctors are on call and each transaction checks that the other one stays. Each then takes its own doctor off call. The write sets differ, both commits succeed, and nobody is on call. This is **write skew**, the known gap of snapshot isolation. Plain SQLite does not have it, because the second writer cannot start before the first one has finished. If a rule covers several rows, make both transactions write one common row (for example, a counter per shift), or run that transaction with `BEGIN IMMEDIATE`.

#### A retry loop for conflicts

The database reports a conflict and gives up. Your code must run the whole transaction again, with a limit and a random pause. [`concurrentTx`](../examples/ts/lib/12-mvcc-retry.ts) does it:

```ts
for (let attempt = 1; ; attempt++) {
  try {
    await db.exec('BEGIN CONCURRENT');
    const result = await fn(db);
    await db.exec('COMMIT');
    return result;
  } catch (e) {
    // A conflict has already ended the transaction; any other error leaves it open.
    if (db.inTransaction) await db.exec('ROLLBACK');
    if (!RETRYABLE.test(String(e)) || attempt >= attempts) throw e;
    const cap = Math.min(100, 10 * 2 ** attempt);
    await new Promise((resolve) => setTimeout(resolve, Math.random() * cap));
  }
}
```

The callback can run more than once, so it must not send an e-mail or call another service.

### 3.3 Change data capture

```sql
PRAGMA capture_data_changes_conn('full');
```

After this, every change on the connection is appended to the `turso_cdc` table, with a change id, time, transaction id, change type (1 insert, 0 update, −1 delete, proven in that order), table name, row id, and before/after images in `full` mode. It is the built-in equivalent of the session extension ([Module 10 § 6](./10-durability-backup-and-operations.md#6-sessions-and-changesets)) and of a trigger-based audit table, and it feeds sync and downstream consumers. As with any CDC table, someone must consume and trim it, or it grows forever.

### 3.4 Encryption at rest

With `experimental: ['encryption']` and an `encryption: { cipher, hexkey }` option, Turso Database encrypts pages locally. The test proves that the file contains no plaintext and no `SQLite format 3` header, that opening it without the key fails with "not a database", and that the right key reads it back. Key management is the application's problem: a lost key is a lost database, and a key in source code is no protection. Turso Cloud additionally offers encryption on the server side (details out of scope).

### 3.5 Turso Sync

`@tursodatabase/sync` provides **local-first** databases: every device writes locally, `push()` sends local changes to Turso Cloud, and `pull()` fetches remote changes. The [usage docs](https://docs.turso.tech/sync/usage) state the conflict strategy as **"last push wins"**, and that pushes send logical statements. The documented usage requires a Turso Cloud account, so it is not proven here.

|           | libSQL embedded replica                      | Turso Sync                         |
| --------- | -------------------------------------------- | ---------------------------------- |
| Writes    | forwarded to the primary (need connectivity) | local, offline-capable             |
| Reads     | local, stale until `sync()`                  | local                              |
| Conflicts | none (single primary)                        | last push wins                     |
| Fits      | read-heavy edge caches                       | offline-first apps that accept LWW |

Last-push-wins means a concurrent edit can silently overwrite another. For data where that is unacceptable (counters, inventories, balances), use server-side operations, CRDTs ([Module 11 § 4](./11-edge-and-distributed-sqlite.md#4-litefs-rqlite-cr-sqlite-and-your-own-log)), or application-level conflict handling.

### 3.6 Compatibility matrix

From Turso's [COMPAT.md](https://github.com/tursodatabase/turso/blob/v0.8.4/COMPAT.md) of version 0.8.4, with this track's own observations where tested:

| Feature | Turso Database 0.8.x |
| --- | --- |
| STRICT tables, views, triggers, ATTACH, savepoints | supported (`INSTEAD OF` triggers on views: no) |
| `WITH RECURSIVE` | listed as not supported in COMPAT.md, but a simple recursive CTE ran in this track's probe; treat as partial |
| Window functions | COMPAT.md lists `ntile`, `percent_rank`, `cume_dist`, `lag`, `lead` and custom frames as missing, but all of them ran in this track's test; treat as partial |
| Generated columns | partial (virtual only, behind a flag) |
| `WITHOUT ROWID` | partial (behind a flag, effectively insert-only) |
| `VACUUM` | `VACUUM INTO` yes; in-place `VACUUM` experimental |
| Aggregate `FILTER (WHERE …)` | listed as not supported in COMPAT.md, but it ran in this track's test |
| FTS3/4/5 | no (proven); Turso has its own `USING fts` index |
| SQLite loadable extensions, virtual tables, backup API, user-defined functions from the C API | no |
| Pragmas | many missing, including `optimize`, `wal_autocheckpoint`, `journal_size_limit`, `mmap_size` |
| Mixed SQLite and Turso processes on one file | not supported |
| DQS misfeature | still accepted ([Module 01](./01-what-sqlite-is-bindings-and-cli.md#4-compile-time-defaults-the-hidden-configuration), proven) |

ORM integration (Drizzle, Prisma) still goes through `@libsql/client` or a compatibility package, according to Turso's documentation at the time of the research brief.

---

## 4. Decision guide

| Need | Choose |
| --- | --- |
| One server, one writer process, backups with PITR | **plain SQLite + Litestream** ([Module 11](./11-edge-and-distributed-sqlite.md)) |
| Read-heavy app on many edge nodes, writes can go to one primary | libSQL embedded replicas (Turso Cloud or self-hosted `sqld`) |
| Offline-first clients that write locally and tolerate last-write-wins | Turso Sync |
| Many concurrent writers on _different_ rows in one database, in one process, no critical data | Turso Database with MVCC (accepting 0.x maturity) |
| Cloudflare Workers | D1 or Durable Objects ([Module 11 § 5](./11-edge-and-distributed-sqlite.md#5-sqlite-on-edge-platforms)) |
| Strong consistency across hosts, rich access control, or long write transactions | PostgreSQL ([Module 11 § 6](./11-edge-and-distributed-sqlite.md#6-when-to-graduate-to-postgresql)) |
| The newest SQLite features and fixes, FTS5, extensions | upstream SQLite (better-sqlite3, `node:sqlite`, WASM) |

---

## 5. Version history for practitioners

The major SQLite releases this track refers to, in one table. Use it to judge what an old binding, or libSQL's 3.45.1 base, can do.

| Version | Date | Practitioner-relevant change |
| --- | --- | --- |
| 3.6.19 | 2009-10 | Foreign key enforcement (off by default ever since) |
| 3.7.0 | 2010-07 | **WAL mode** |
| 3.8.0 | 2013-08 | Next-Generation Query Planner |
| 3.9.0 | 2015-10 | FTS5; JSON1 extension |
| 3.12.0 | 2016-03 | Default page size 4096 |
| 3.24.0 | 2018-06 | UPSERT |
| 3.25.0 | 2018-09 | Window functions; `RENAME COLUMN` |
| 3.27.0 | 2019-02 | `VACUUM INTO` |
| 3.31.0 | 2020-01 | Generated columns |
| 3.32.0 | 2020-05 | `SQLITE_MAX_VARIABLE_NUMBER` default 999 → 32766 |
| 3.35.0 | 2021-03 | `RETURNING`, `DROP COLUMN`, `MATERIALIZED` CTEs |
| 3.37.0 | 2021-11 | **STRICT tables** |
| 3.38.0 | 2022-02 | JSON built in; `->`/`->>`; Bloom filters |
| 3.39.0 | 2022-06 | `RIGHT`/`FULL OUTER JOIN` |
| 3.40.0 | 2022-11 | Official WASM build |
| 3.45.0 | 2024-01 | **JSONB**; max page count default 4294967294 (libSQL's base is 3.45.1) |
| 3.46.0 | 2024-05 | `PRAGMA optimize` improvements; `json_pretty` |
| 3.48.0 | 2025-01 | two-argument `iif()` |
| 3.50.0 | 2025-05 | `unistr()`; `sqlite3_setlk_timeout()` |
| 3.51.0 | 2025-11 | `jsonb_each`/`jsonb_tree`; STRICT checks on generated columns; `wal_checkpoint(NOOP)` |
| 3.51.3 | 2026-03-13 | **WAL-reset bug fixed** (present since 3.7.0) |
| 3.52.0 | 2026-03-06 | **Withdrawn** (backward-incompatibility with some expression indexes) |
| 3.53.0 | 2026-04-09 | Re-release of 3.52 features with fixes; `SET`/`DROP NOT NULL`; `REINDEX EXPRESSIONS` |
| 3.54.0 | 2026-10-09 | `end of`, `weekday -N`; `%j`/`%J`; `SQLITE_LIMIT_SCHEMA`; `.diskused`; ~4 % faster |
| 3.54.1 | 2026-10-16 | Fixes a heap overflow on some 32-bit builds |
| 3.55.0 | 2026-12-07 | Tests written in pure CLI scripts (`.if`, `.check`, `--runtests`); stricter `integrity_check`; `SQLITE_LIMIT_CTES`; faster joins, `LIKE` and materialized CTEs |

---

## Then vs now: classic SQLite vs libSQL and Turso

| Question | SQLite | libSQL with `sqld` | Turso Database 0.8.4 |
| --- | --- | --- | --- |
| How does a client reach it? | Function calls in the same process | The same, or the Hrana protocol over HTTP or WebSocket | Function calls in the same process |
| How many writers at once? | One | One, on the primary | Several, with `BEGIN CONCURRENT` (§ 3.2) |
| How does a copy on another host stay current? | A separate tool such as Litestream | Embedded replica that pulls WAL frames (§ 2.3) | Turso Sync, push and pull (§ 3.5) |
| Can a replica write while offline? | – | No, the primary takes every write | Yes, and the last push wins |
| Vector search | An extension such as `sqlite-vec` | Built in, with an approximate index | Built in, exact search only; the index is planned |

**Migration.** A move from SQLite to libSQL keeps the file and the SQL up to 3.45.1; search your code for newer functions first (§ 2.4). A move to Turso Database also loses FTS5 and C extensions, and other gaps remain (§ 3.6). Do not open one file with SQLite and Turso at the same time.

### Hrana: one transaction over many HTTP requests

HTTP has no lasting connection, but an interactive transaction needs one. The [Hrana specification](https://github.com/tursodatabase/libsql/blob/main/docs/HRANA_3_SPEC.md) solves this with a **stream** on the server:

1. The client sends its first list of statements to `v3/pipeline` with the baton `null`. The server opens a stream.
2. Every response contains a new **baton**, an unforgeable token. The client sends it with the next request, and the server continues in the same stream.
3. The client must wait for each response before it sends the next request, because the next baton is in that response.
4. The server cannot see that a client died. It closes a stream after a short time without requests.

An open write transaction still blocks every other writer on the primary, now for the length of several network round trips. The `sqld` source has a limit of 5 seconds for a transaction (`TXN_TIMEOUT`, read on 2026-12-24). Prefer `batch()`, which needs one round trip, and keep interactive transactions for work that must read before it decides:

```ts
const tx = await client.transaction('write');
try {
  const { rows } = await tx.execute({
    sql: 'SELECT balance FROM account WHERE id = ?',
    args: [1],
  });
  if (!(Number(rows[0]?.['balance']) >= 100)) throw new Error('not enough money');
  const updates = await tx.batch([
    'UPDATE account SET balance = balance - 100 WHERE id = 1',
    'UPDATE account SET balance = balance + 100 WHERE id = 2',
  ]);
  if (updates.some((u) => u.rowsAffected !== 1)) throw new Error('unknown account');
  await tx.commit();
} finally {
  tx.close(); // rolls back if there was no commit
}
```

---

## 6. Production failure modes

1. **Confusing libSQL with Turso Database**: different engines, different features, different maturity.
2. **Assuming upstream features in libSQL**: everything after 3.45.1 is missing, and some of it fails silently (date modifiers return `NULL`). Proven.
3. **Read-your-writes violations on embedded replicas** for writes made by other clients. Proven in the integration test.
4. **Unvalidated vector dimensions** in unindexed `F32_BLOB` columns. Proven.
5. **MVCC on hot rows**: conflict-and-retry storms that are slower than SQLite's serial writes.
6. **MVCC and rules over several rows**: write skew commits a state that each transaction alone would refuse. Proven.
7. **Not retrying conflicts**, or retrying only the failed statement instead of the whole transaction. Proven: the transaction is already gone.
8. **Last-push-wins sync used for data that needs merging.**
9. **Following pre-2025 tutorials** that use deprecated Turso Cloud features (edge replicas, multi-database schemas, `ATTACH`).
10. **Unpinned 0.x dependencies**: APIs change between minors. This track pins exact versions.
11. **Encrypted databases with keys in code**, or lost keys.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Post-filtering a `vector_top_k` result collapses recall**

- **Naive assumption / failure mode:** A query asks `vector_top_k(index, query, 10)` for 10 neighbours and applies a category `WHERE` filter afterwards, assuming ten filtered results return.
- **Mechanism and observable signal:** `vector_top_k` returns approximate nearest neighbours from the DiskANN index before the relational filter; a selective filter can discard most of the ten, so the result has fewer rows than `LIMIT` requested.
- **Production practice and trade-off:** Over-fetch (for example `k × 10`), filter and then `LIMIT`, or filter first and run exact `vector_distance_cos` on the smaller candidate set; over-fetching raises ANN and sort cost but restores recall.

**Case 2: `batch(..., 'write')` is assumed to apply statements before a failure**

- **Naive assumption / failure mode:** A client sends a multi-statement batch and assumes earlier statements commit even if a later statement fails.
- **Mechanism and observable signal:** A write batch runs inside one transaction over one round trip, so a failing statement rolls back the whole batch and no partial rows are visible; an interactive transaction shows the same all-or-nothing boundary.
- **Production practice and trade-off:** Group statements that must be atomic into one `batch(..., 'write')` and handle one rejection for the whole unit; for partial progress use separate batches or explicit transactions, trading round trips for finer commit granularity.

**Case 3: The built-in CDC table grows without a trimming consumer**

- **Naive assumption / failure mode:** Enabling `PRAGMA capture_data_changes_conn('full')` is assumed to rotate or prune old change rows automatically.
- **Mechanism and observable signal:** Every insert, update and delete of a connection that turned CDC on is appended to `turso_cdc` with change ids and before/after images; without a consumer deleting processed rows, the table and database file grow continuously.
- **Production practice and trade-off:** Run a consumer that reads by change id and trims acknowledged rows under a retention window; trimming frees space but must not race downstream consumers that still need older changes.

## Expert and Niche Boundary Cases

- **An MVCC write-write conflict ends the loser's transaction — Trigger:** Two connections open `BEGIN CONCURRENT` and update the same row; the first commits. **Observable signal:** The second `UPDATE` rejects with `conflict`, an explicit `ROLLBACK` then fails with `no transaction is active`, and retrying the whole transaction succeeds so no update is lost. **Blast radius:** Retrying only the failed statement inside the dead transaction always fails; contended hot rows can thrash with retries. **Decision/containment rule:** Wrap `BEGIN CONCURRENT` in a bounded retry loop that rolls back and reruns the whole transaction, and use SQLite serialisation for hot single-row counters. Proof: [`../examples/ts/12-libsql-and-turso.test.ts`](../examples/ts/12-libsql-and-turso.test.ts) › `"negative: two concurrent writers to the same row conflict; the loser must roll back and retry"` — asserts the conflict rejection, the failed rollback on the dead transaction, and the final incremented value after whole-transaction retry.
- **`F32_BLOB(3)` does not enforce vector dimension by itself — Trigger:** A row is inserted with a two-dimensional vector into an unindexed `F32_BLOB(3)` column. **Observable signal:** The insert succeeds because the declaration is only affinity; only `libsql_vector_idx` or distance functions reject a dimension mismatch. **Blast radius:** Malformed embeddings enter the table and break search or silently distort nearest-neighbour results. **Decision/containment rule:** Validate dimensions with a `CHECK` on `length()` (four bytes per number) or always index and query through the vector index, and validate at the application boundary. Proof: [`../examples/ts/12-libsql-and-turso.test.ts`](../examples/ts/12-libsql-and-turso.test.ts) › `"negative: F32_BLOB(3) alone does not enforce the dimension; the vector index does"` — shows the short vector inserts, then the indexed path rejects `2 != 3`.
- **libSQL's 3.45.1 base lacks post-3.45 functions — Trigger:** Code uses `json_pretty()`, two-argument `iif()`, `unistr()` or 3.54 date modifiers against `@libsql/client`. **Observable signal:** Calls fail with `no such function` or `wrong number of arguments` (`iif`), or return `NULL` for unknown modifiers, while the same SQL works on 3.54 bindings. **Blast radius:** Features developed on upstream SQLite silently break or return NULL on the libSQL backend. **Decision/containment rule:** Gate SQL by backend capability/version and prefer portable idioms, or run feature checks per environment in CI. Proof: [`../examples/ts/12-libsql-and-turso.test.ts`](../examples/ts/12-libsql-and-turso.test.ts) › `"negative: lacks every upstream change since 3.45"` — asserts the representative post-3.45 functions/modifiers are absent on libSQL 3.45.1.

## Continuity

- **Previous module:** [Module 11: SQLite at the Edge and Distributed SQLite](11-edge-and-distributed-sqlite.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — ordered route stop 12 (final stop), libSQL and Turso.
- **More about the theory,** optional reading: [data-systems · Module 05 §4: Concurrency Control Mechanisms](../../../architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md#4-concurrency-control-mechanisms) owns optimistic concurrency and MVCC theory; [data-systems · Module 03 §4: Vector Search and Approximate Nearest Neighbors (ANN)](../../../architecture/data-systems/modules/03-indexing-theory-and-vector-search.md#4-vector-search-and-approximate-nearest-neighbors-ann) owns DiskANN theory. This track owns libSQL and Turso Database realisations, compatibility matrix and version history.

## Interview Drill

<details><summary>1. What is the difference between libSQL and Turso Database?</summary>

libSQL is a fork of the SQLite C code (base 3.45.1) that adds a server (`sqld`), the Hrana network protocol, embedded replicas and native vector search. Turso Database is a new implementation of SQLite in Rust (formerly Limbo), still 0.x, that targets compatibility and adds MVCC concurrent writes, built-in CDC, async I/O, local encryption and sync. Turso Cloud hosts both. More in [1. Lineage](#1-lineage).

</details>

<details><summary>2. How do embedded replicas work, and what consistency do they give?</summary>

The replica is a local database file that pulls WAL frames from a remote primary on `sync()` or on a `syncInterval`. Reads are served locally; writes are forwarded to the primary and then reflected back. Readers therefore see data that is stale until the next successful sync, which is a read-your-writes and monotonic-read hazard for writes made elsewhere. The client's `readYourWrites` option only covers the connection's own writes. More in [2.3 Embedded replicas](#23-embedded-replicas).

</details>

<details><summary>3. Explain <code>BEGIN CONCURRENT</code> in Turso and when it is slower than SQLite.</summary>

With `journal_mode = 'mvcc'`, several connections can run `BEGIN CONCURRENT` transactions at once. Conflicts are detected at row level: if two transactions write the same row, one gets a write-write conflict, its transaction ends, and the application must retry it from the beginning. Disjoint writes commit in parallel. For contended rows, such as a global counter, transactions keep conflicting and redoing work, and plain serialised writes (SQLite) are faster. More in [3.2 MVCC and BEGIN CONCURRENT](#32-mvcc-and-begin-concurrent).

</details>

<details><summary>4. Your app works on better-sqlite3 but returns NULL dates on Turso Cloud via libSQL. Why?</summary>

libSQL is based on SQLite 3.45.1. Newer date modifiers such as `end of month` (3.54) are unknown there, and SQLite's date functions return NULL for unknown modifiers instead of raising an error. Check `sqlite_version()` on every backend, and use portable idioms or upgrade the engine. More in [2.4 The cost of the fork: version lag](#24-the-cost-of-the-fork-version-lag).

</details>

<details><summary>5. libSQL's vector index: how is it used and what are its pitfalls?</summary>

Declare a vector column (`F32_BLOB(n)`), create an index with `libsql_vector_idx(column)` (DiskANN-based ANN), and query with `vector_top_k(index, query_vector, k)` joined back to the table by rowid. Pitfalls: results are approximate; filtering after top-k can return too few rows; and the column type does not enforce the dimension unless the column is indexed. More in [2.2 Native vectors](#22-native-vectors).

</details>

<details><summary>6. How do you choose between Litestream, libSQL embedded replicas, Turso Sync and PostgreSQL?</summary>

Litestream: one writer on one host and you want continuous backups with PITR. Embedded replicas: read-heavy, globally distributed reads with writes funnelled to one primary. Turso Sync: offline-first clients that write locally and accept last-push-wins. PostgreSQL: several hosts must write the same data with strong consistency, or you need long transactions, roles and server-side features. More in [4. Decision guide](#4-decision-guide).

</details>

<details><summary>7. What does Turso Database not support that a SQLite user may rely on?</summary>

FTS3/4/5 and other SQLite C extensions, virtual tables and user-defined functions through the C API, the backup API, full `WITHOUT ROWID` and generated-column support, and many pragmas (`optimize`, `wal_autocheckpoint`, `mmap_size`, …). It also does not support mixing SQLite and Turso processes on the same file. Check its COMPAT.md for the version you pin. More in [3.6 Compatibility matrix](#36-compatibility-matrix).

</details>
