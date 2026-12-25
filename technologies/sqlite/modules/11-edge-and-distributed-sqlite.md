# Module 11: SQLite at the Edge and Distributed SQLite

SQLite is a single-file, single-host engine, yet some of the most interesting systems of the 2020s are built on it: databases that run inside the browser, edge platforms that place a SQLite database next to each user, and replication layers that ship SQLite's WAL to object storage or through a consensus protocol. This module explains how each design works in terms of the mechanisms from Modules 04–06, what it guarantees, and when to stop stretching SQLite and move to a client/server database.

> **More about the theory,** optional reading. You do not need it for this track. Replication topologies, replication lag anomalies and CDC: [data-systems Module 07](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md). Consensus (Raft) and CRDTs are owned by `architecture/distributed-systems`. Cloudflare D1 and Durable Objects internals belong to the planned Cloudflare/edge track; this module only compares them. libSQL and Turso get their own module: [Module 12](./12-libsql-and-turso.md).

Proofs: [`examples/ts/11-edge-and-distributed.test.ts`](../examples/ts/11-edge-and-distributed.test.ts). It runs the official WASM build in Node, moves a database file built in WASM to native SQLite, and reproduces the WAL-shipping idea behind Litestream, including a torn shipment.

---

## 1. SQLite in the browser: the official WASM build

The SQLite project publishes its own WebAssembly build ([sqlite.org/wasm](https://sqlite.org/wasm)), on npm as `@sqlite.org/sqlite-wasm`. Version `3.55.0-build1` bundles **exactly 3.55.0** (proven). Together with Python 3.15.3, it is the newest engine in this track ([README](../README.md#bindings-and-bundled-sqlite-versions)).

Its build differs from the native bindings in ways that follow from the platform (proven from `PRAGMA compile_options`):

| Option | Value | Why |
| --- | --- | --- |
| `THREADSAFE=0` | no mutexes | A WASM instance is single-threaded; concurrency comes from several workers, each with its own instance. |
| `OMIT_LOAD_EXTENSION` | no `.so` loading | There are no shared libraries in WASM. Extensions must be compiled in. |
| `DEFAULT_PAGE_SIZE=8192` | 8 KiB pages | Fewer, larger I/O calls through the slow storage APIs of the browser. |
| `ENABLE_BYTECODE_VTAB`, `ENABLE_SESSION`, `ENABLE_DBPAGE_VTAB` | enabled | `SELECT … FROM bytecode('…')` works (proven); changesets for sync. |

### 1.1 Persistence: VFSes for the browser

A browser has no POSIX filesystem, so persistence is a choice of **VFS** ([persistence docs](https://sqlite.org/wasm/doc/trunk/persistence.md)):

| VFS | Storage | Requirements | Concurrency |
| --- | --- | --- | --- |
| in-memory | none | – | – |
| `kvvfs` | `localStorage` / `sessionStorage` | main thread; ~5 MB limit | single tab |
| `opfs` | Origin Private File System | a **Worker**, `SharedArrayBuffer`, so the page needs **COOP/COEP headers** (`Cross-Origin-Opener-Policy: same-origin`, `Cross-Origin-Embedder-Policy: require-corp`) | several tabs possible; contention surfaces as `SQLITE_BUSY`, so keep transactions short |
| `opfs-wl` | OPFS with Web Locks | Worker, COOP/COEP headers, `Atomics.waitAsync()` | FIFO-fair locking |
| `opfs-sahpool` | OPFS sync access handles, pooled | a Worker; **no** COOP/COEP needed; fastest | **one connection**: a second tab fails unless the app pauses and unpauses the VFS |

#### Opening an OPFS database in a worker

Start your own Web Worker and open the database there. The page sends it messages for its queries:

```ts
// worker.ts, started with new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' })
import sqlite3InitModule from '@sqlite.org/sqlite-wasm';

const ready = sqlite3InitModule().then((sqlite3) => {
  const db = new sqlite3.oo1.OpfsDb('/app.sqlite3'); // stored in the Origin Private File System
  db.exec('CREATE TABLE IF NOT EXISTS notes (id INTEGER PRIMARY KEY, content TEXT NOT NULL)');
  return db;
});

// Set the handler at once: a message that arrives while no handler exists is lost.
self.onmessage = async ({ data }: MessageEvent<string>) => {
  const db = await ready;
  db.exec({ sql: 'INSERT INTO notes (content) VALUES (?)', bind: [data] });
  self.postMessage(db.selectValue('SELECT count(*) FROM notes'));
};
```

Older guides use the ready-made wrapper `sqlite3Worker1Promiser`. It still works, but it is [deprecated since April 2026](https://sqlite.org/wasm/doc/trunk/api-worker1.md).

| Browser VFS | Storage Backing | Safari / WebKit Support | Chromium Support | Firefox Support | Header Requirements |
| --- | --- | --- | --- | --- | --- |
| `opfs` | OPFS file handles | 17+ | 108+ | 111+ | Requires `COOP: same-origin` and `COEP: require-corp` |
| `opfs-sahpool` | A pool of sync access handles, opened in advance | 16.4+ | 108+ | 111+ | None |
| `kvvfs` | `window.localStorage` | Universal | Universal | Universal | No headers; restricted to ~5 MiB quota |

In Node none of the OPFS VFSes exists (proven: `sqlite3_vfs_find('opfs')` returns 0), which is why the tests use in-memory databases and export the image.

### 1.2 The file format is the API

A database created in the browser can be exported (`sqlite3_js_db_export`) and opened by any native SQLite (proven: better-sqlite3 opens the WASM-built image, keeps its 8 KiB page size, and passes `integrity_check`). The reverse also works. Local-first applications rely on this: the same file can be built on a server, downloaded, queried offline, and synchronised with changesets ([Module 10 § 6](./10-durability-backup-and-operations.md#6-sessions-and-changesets)).

---

## 2. Replicating SQLite: the design space

Four terms are enough to compare the systems below:

- **Asynchronous replication:** the primary confirms a write before the replicas have it. A replica is behind by some time, the **replication lag**. A user can then miss a write of their own (no _read-your-writes_), or see a newer state first and an older one later (no _monotonic reads_), when two reads go to two replicas.
- **Synchronous replication:** the primary waits for replicas. No confirmed write is lost with one machine, but every write pays a network round trip.
- **Consensus**, for example with the **Raft** algorithm: the nodes elect one leader, and a write counts as committed when a majority has stored it. The cluster survives the loss of any minority. Without a majority it refuses writes.
- **CRDT** (conflict-free replicated data type): every node accepts writes without asking the others. The merge rule gives the same result for every order and every repetition of the messages, so all nodes end in the same state. It cannot protect a rule that needs all nodes, such as "the stock is never negative".

Every distributed-SQLite system answers three questions: **what is shipped** (pages, WAL frames, SQL statements, row changes), **who may write** (one primary or many), and **what readers may observe** (how stale, whether they read their own writes).

```mermaid
flowchart TD
    subgraph S1["1. WAL Shipping (Litestream)"]
        W1["Primary SQLite"] -->|"Appends frames"| WAL1["Local WAL"]
        Daemon1["Litestream Daemon"] -->|"Reads frames"| WAL1
        Daemon1 -->|"Compressed LTX"| S3["S3 / Object Store"]
        S3 -->|"Point-in-time restore"| R1["Replica / Restored Node"]
    end
    subgraph S2["2. FUSE Primary-Lease (LiteFS)"]
        W2["App (Primary)"] -->|"Writes"| FUSE["LiteFS FUSE Driver"]
        FUSE -->|"Renews the primary lease"| Lease["Consul / Lease Coordinator"]
        FUSE -->|"LTX Stream"| R2["App (Replica Node)"]
    end
    subgraph S3_grp["3. Raft Consensus (rqlite)"]
        Leader["rqlite Leader"] -->|"Raft Log of SQL"| Follower1["rqlite Follower 1"]
        Leader -->|"Raft Log of SQL"| Follower2["rqlite Follower 2"]
        Leader -->|"Local execution"| SQLite0["SQLite Engine 0"]
        Follower1 -->|"Local execution"| SQLite1["SQLite Engine 1"]
        Follower2 -->|"Local execution"| SQLite2["SQLite Engine 2"]
    end
    subgraph S4["4. CRDT Multi-Writer (cr-sqlite)"]
        NodeA["Local Replica A"] <-->|"Bidirectional CRDT delta sync"| NodeB["Local Replica B"]
        NodeA -->|"Per-column versions"| LWWA["Last-Write-Wins Merge in A"]
        NodeB -->|"Per-column versions"| LWWB["Last-Write-Wins Merge in B"]
    end
    subgraph S5["5. Edge Hierarchy (Cloudflare D1 & DO)"]
        Client["Edge Worker Request"] -->|"Session Bookmark"| D1Replica["D1 Edge Read Replica"]
        Client -->|"Actor ID Routing"| DO["Durable Object (Private SQLite)"]
        D1Primary["D1 Primary Storage Engine"] -->|"Asynchronous replication"| D1Replica
    end
```

| System | What is shipped | Who may write | What a reader sees | What you lose or risk |
| --- | --- | --- | --- | --- |
| Litestream | Changed pages in LTX files, to object storage | One process on one host | Nothing until a restore | Commits since the last sync, about a second |
| LiteFS | Changed pages in LTX files, to other nodes | The node with the lease | An older state on replicas | Commits that no replica had when the primary died |
| rqlite | SQL statements in a Raft log | The leader, with a majority | Your choice for each request (§ 4.2) | No writes without a majority |
| cr-sqlite | Changed columns with their versions | Every node | Its own state until the next sync | One of two concurrent changes to a column |
| Session extension | Changesets that your code sends ([Module 10](./10-durability-backup-and-operations.md#6-sessions-and-changesets)) | Your decision | Your decision | You must write the conflict handler |
| libSQL embedded replica | WAL frames from the primary ([Module 12](./12-libsql-and-turso.md#23-embedded-replicas)) | The primary | An older state until `sync()` | No writes while the primary is away |
| Cloudflare D1 | Not documented | The primary | At least the version of your bookmark (§ 5.1) | A session without a bookmark can start with an old state |
| Durable Objects | Nothing, one object has one database | The object | The current state | The throughput of one thread |

---

## 3. WAL shipping and Litestream

### 3.1 The principle, proven

The WAL is a sequence of whole-page images with commit markers ([Module 06 § 2](./06-wal-mode.md#2-the-three-files)). Therefore _a snapshot of the main file plus every WAL frame written after it reproduces the database_ at any commit point. The test proves this with nothing but file copies:

1. On the primary, disable automatic checkpoints and run `wal_checkpoint(TRUNCATE)`. The main file now holds everything, and the WAL is empty, so copying the main file gives a consistent **snapshot**. Check that the call returns `busy = 0`, and keep the connection open: closing the last one checkpoints and deletes the `-wal`.
2. Commit two more rows; they exist only in the primary's `-wal`.
3. Copy the `-wal` file next to the snapshot.
4. Open the replica: all three rows are visible and `integrity_check` is `ok`.

The negative test ships a **torn** WAL, missing its last 100 bytes. The replica shows the first transaction and silently drops the incomplete second one, because WAL recovery stops at the last frame with a valid checksum and commit marker ([Module 06 § 2.4](./06-wal-mode.md#24-recovery-rebuilding-the-wal-index)). Shipping is safe against partial uploads by construction.

### 3.2 What Litestream adds

[Litestream](https://litestream.io) (v0.5.21, 2026-12-15) runs beside the application and does this continuously and safely:

- It holds a **long-lived read transaction** so that SQLite cannot reset the WAL before Litestream has copied it. It then performs the checkpoints itself, at moments it controls. This is a deliberate use of the checkpoint-starvation mechanism from [Module 06 § 6.3](./06-wal-mode.md#63-checkpoint-starvation).
- It uploads changes as files in its own **LTX** format to S3-compatible storage, compacts them into levels, and periodically writes new snapshots.
- `litestream restore` rebuilds the database at the latest position or a chosen **point in time**.
- An experimental VFS extension reads a replica directly from object storage, read-only.

#### Configuration and compaction levels

```yaml
# litestream.yml
snapshot:
  interval: 24h
  retention: 72h
dbs:
  - path: /var/lib/app.db
    replica:
      url: s3://example-backups/app
      sync-interval: 1s
```

Version 0.5 uses one `replica` per database, and the retention belongs to `snapshot`. A `retention` key under the replica, as in many older examples, only writes a warning to the log and has no effect ([configuration](https://litestream.io/reference/config/)).

The files form levels, much like a log-structured merge tree ([how it works](https://litestream.io/how-it-works/)):

| Level | Written | Purpose |
| --- | --- | --- |
| L0 | At every sync, one second by default | Newest changes; deleted soon after they are part of L1 |
| L1, L2, L3 | Every 30 seconds, 5 minutes and 1 hour | Merged files. A page that changed ten times is stored once |
| Snapshot | Every 24 hours | A full copy of the database |

A restore takes the newest snapshot before the wanted moment and then the smallest chain of files after it. `litestream restore -timestamp <t>` therefore gives you a point near `t`, and the steps between the possible points grow with age: about a second for the last minutes, up to an hour for old changes. Test a restore before you need one.

Guarantees and limits: replication is **asynchronous**, so a crash of the host loses the commits that were not yet uploaded (typically a second or less). There is exactly one writer, on one host. Applications must not run their own `wal_checkpoint(TRUNCATE)` or `RESTART` schedules that fight with Litestream's.

---

## 4. LiteFS, rqlite, cr-sqlite and your own log

### 4.1 LiteFS: FUSE-level transaction replication

**LiteFS** (Fly.io, last release 0.5.14 in April 2025) is a file system in user space. SQLite opens the database through it, so LiteFS sees every write to the journal or the WAL. It packs each transaction into one LTX file and streams the file to the other nodes ([how it works](https://fly.io/docs/litefs/how-it-works/)):

- **LTX file**: a 100-byte header, the changed pages in ascending order with LZ4 compression, a page index and a trailer with checksums ([format](https://github.com/superfly/ltx)).
- **Primary**: the nodes ask Consul for a **lease**. The node that holds it accepts writes, and the others are replicas.
- **Writes on a replica**: LiteFS has an HTTP proxy. It treats every request except `GET` and `HEAD` as a write and sends it to the primary with the header `fly-replay`. It also puts the transaction number of a write into a cookie, and a replica waits until it has that transaction before it answers. This gives a user read-your-writes. The proxy does not support WebSockets.
- **Limits**:
  1. _Lost commits_: replication is asynchronous. If the primary dies, commits that no replica has are gone from the cluster. A rolling checksum over the database shows that the old primary has a different history, and it then receives a full snapshot of the new one.
  2. _Cost of the file system_: every read and write passes from the kernel to LiteFS and back.
  3. _Support_: Fly.io calls LiteFS stable but offers no support for it, and the version is still below 1.0. Prefer Litestream if you only need a backup.

```yaml
# litefs.yml - FUSE primary-lease and proxy configuration
fuse:
  dir: /var/lib/litefs

data:
  dir: /var/lib/litefs-data

lease:
  type: consul
  consul:
    url: http://consul.internal:8500
    key: litefs/primary
    advertise-url: http://node-1.internal:20202

proxy:
  addr: ':8080'
  target: 'localhost:3000'
  db: app.db
```

### 4.2 rqlite: Raft consensus over SQL statements

**rqlite** pairs SQLite with the HashiCorp Raft consensus protocol, creating a clustered, fault-tolerant relational database:

- **Statement-based log replication**: The Raft cluster elects a single leader that accepts write transactions. The leader writes the SQL statements (rather than disk pages or WAL frames) to the distributed Raft log before applying them locally.
- **Time and random values**: every node runs the same statement at another moment, so `CURRENT_TIMESTAMP` or `random()` would give another value on each of them. rqlite 10 records the time and a random seed next to the statement and sets both while a node executes it ([docs](https://rqlite.io/docs/api/non-deterministic/)). This also covers column defaults and triggers. Earlier versions rewrote the SQL text instead.
- **[Read consistency](https://rqlite.io/docs/api/read-consistency/) is a choice for each request**:
  - `none`: the node that receives the request reads its own SQLite file. Fast, and possibly out of date.
  - `weak` (the default): the leader reads its own file. A node that is not the leader forwards the request. The leader checks only its local state, so for less than a second a deposed leader can answer with old data.
  - `linearizable`: the leader first confirms with a majority that it is still the leader. The result contains every write that was confirmed before the read started.
- **Failure modes and operational trade-offs**:
  1. _Quorum dependency_: An $N$-node rqlite cluster requires a strict majority ($\lfloor N/2 \rfloor + 1$) to elect a leader and commit writes. After a network partition only the side with a majority accepts writes; without such a side, all writes stop.
  2. _Network consensus latency_: Every commit requires at least one network round trip to a majority of the nodes (well below $1\text{ ms}$ in one data centre, $10-50\text{ ms}$ between regions), constraining write throughput compared to local WAL writes.

### 4.3 cr-sqlite: Multi-writer convergence with CRDTs

**cr-sqlite** (vlcn.io, last release 0.16.3 in January 2024) is a loadable C extension that converts traditional relational tables into **Conflict-free Replicated Relations (CRRs)**:

- **A version for each column**: Using `SELECT crsql_as_crr('table_name');`, the extension creates auxiliary shadow tables (`<table>__crsql_clock`) tracking `(key, col_name, col_version, db_version, site_id, seq)`.
- **Peer-to-peer delta exchange**: Nodes sync bidirectionally by querying delta changesets: `SELECT * FROM crsql_changes WHERE db_version > ?`. If two nodes changed the same column, the last write wins (LWW): the change with the higher column version stays, the larger value decides between equal versions, and no node asks a clock. Applying a change twice has no effect.

```sql
-- Convert standard table into a Conflict-free Replicated Relation (CRR)
CREATE TABLE notes (id TEXT PRIMARY KEY, content TEXT, updated_at INT);
SELECT crsql_as_crr('notes');

-- Modifying data updates internal column clocks automatically
INSERT INTO notes VALUES ('note-101', 'First distributed entry', unixepoch());

-- Query incremental delta changeset to transmit to peer nodes
SELECT "table", "pk", "cid", "val", "col_version", "db_version", "site_id"
FROM crsql_changes
WHERE db_version > 0;
```

- **Failure modes and CRDT constraints**:
  1. _Violation of cross-table and relational invariants_: Because every node commits locally without coordinating with peers, global invariants cannot be enforced. A rule over several rows ("the seats sold do not exceed the seats of the plane") or a unique username can hold on each of two disconnected replicas and be broken after the merge.
  2. _Tombstone accumulation_: Deleted rows cannot be purged immediately from disk; they must be retained as tombstone markers until all replicas acknowledge the deletion, leading to database bloat over time.

### 4.4 Offline-first sync with your own log

An app for notes must work on a train. Every device has its own SQLite file, the user edits at any time, and the devices exchange changes when there is a network. The systems above do not solve this alone: cr-sqlite silently drops one of two texts, and Turso Sync lets the last push win ([Module 12](./12-libsql-and-turso.md#35-turso-sync)). A small protocol does it, with one server that gives every change a place in a **log**.

| Part | Content |
| --- | --- |
| Log on the server | All accepted changes with the numbers `seq` = 1, 2, 3, … |
| Confirmed state on a device | The result of the log up to the device's **cursor** |
| Pending changes on a device | Own edits that the device has not seen in the log yet, numbered `n` = 1, 2, 3, … |
| What the user sees | The confirmed state, covered by the pending changes |

```mermaid
sequenceDiagram
    participant A as Device A
    participant S as Server
    participant B as Device B
    Note over A,B: both have version 5 of the note
    A->>A: edit offline, pending (A, n=1, base=5)
    B->>B: edit offline, pending (B, n=1, base=5)
    A->>S: send (A, 1)
    S->>S: log position 6
    S--xA: response is lost
    A->>S: send (A, 1) again
    S-->>A: known number, entry 6
    A->>A: apply 6 and drop (A, 1) in one transaction
    B->>S: send (B, 1)
    S->>S: B has not seen version 6, log position 7 is a copy
    S-->>B: entries 6 and 7
```

Four decisions make it safe:

1. **A change stays pending until it comes back in the log.** The device applies the entry and removes the pending change in one transaction. A lost response, a crash on either side and an edit during a running request then need no special code.
2. **The server counts the changes of each device.** A number that it already has is a repetition and is ignored. A number after a gap is refused, because a change is missing.
3. **Every change says which version the user saw** (`base`). If another device has replaced that version, the server does not overwrite the text. It writes the change to a **copy** of the note. An edit wins against a deletion, because a note that comes back is a smaller problem than a lost text.
4. **No clock decides.** The clock of a phone can be wrong by years, and "last write wins" by time then lets old edits win forever. The log position is the only order.

<!-- algorithm: DECIDE-CHANGE lib=../examples/ts/lib/11-sync-log.ts#decide -->

```text
DECIDE-CHANGE(change, last, stored, versionOf)
  1  if stored ≠ NIL
  2      if stored = change: return DUPLICATE
  3      return MISMATCH                        ▹ one number, two contents: a copied database file
  4  if change.n ≠ last + 1: return MISMATCH
  5  current ← versionOf(change.note)
  6  // invariant: a text is replaced only by a device that has seen it
  7  if not UNSEEN(change, current) or current.text ∈ {NIL, change.text}
  8      return ACCEPT(change.note)
  9  if change.text = NIL: return ACCEPT(none)  ▹ the deletion has no effect
 10  copy ← (change.note, change.device, change.base)
 11  if UNSEEN(change, versionOf(copy)): copy ← (copy, change.n)
 12  return ACCEPT(copy)

UNSEEN(change, version)
  1  return version ≠ NIL and version.device ≠ change.device and version.seq > change.base
```

**Optimizations:** the decision needs only three index lookups, O(log m) in a log of m entries, because the server also keeps the newest version of every note. A device sends many changes in one request, and one transaction with one `fsync` covers them all. The trade-off is the log itself: it grows with every edit, and a new device reads all of it. A larger service would store a snapshot and delete the log before it, but a device whose cursor is older than the snapshot must then start again.

Implemented in [`../examples/ts/lib/11-sync-log.ts`](../examples/ts/lib/11-sync-log.ts). A bounded model with two devices checks four rules in every order of the steps: the devices end with the same notes, no change is lost, none is applied twice, and no text is overwritten unseen. The [demo](../examples/demo/README.md) runs the same decision on SQLite and HTTP.

**Why the cursor is safe here, and not everywhere.** A device that has seen entry 8 asks for "everything after 8". This works only if entry 7 can never become visible after entry 8. SQLite has one writer, so the positions appear in the order of the commits. In PostgreSQL two transactions can take the numbers 7 and 8 from a sequence and commit in the other order. A device that reads between the two commits skips entry 7 forever.

**A copied database file.** If a user restores a backup of a device or copies the file to a second one, two devices count under one name. Both send a change with the number 12, and a server that only compares numbers drops the second one without a word. Compare the content as well. In the demo, the device notices its own name on a change that it does not know, takes a new name and numbers its pending changes again.

---

## 5. SQLite on edge platforms

Edge platforms place compute close to users and need state there too.

### 5.1 Cloudflare D1: Globally distributed read replicas with session tokens

Cloudflare D1 provides a serverless SQL database designed for Cloudflare Workers:

- **One primary, several read replicas**: all writes go to the primary database in one location. With [read replication](https://developers.cloudflare.com/d1/best-practices/read-replication/) switched on, D1 keeps copies in other regions and updates them asynchronously.
- **Sessions**: replicas are used only through the Sessions API. Without it, every query goes to the primary. All queries of one session see the database in a consistent order (sequential consistency), also when different replicas answer. A session gives you a **bookmark**, a mark for a version of the database. Send it to the client and pass it to `withSession(bookmark)` in the next request. The answer is then at least as new as that version, so a user sees their own comment after a reload.
- **Batch**: `batch([stmt1, stmt2])` sends several statements in one round trip and runs them as one transaction:

```ts
// d1-worker.ts - Cloudflare D1 with session tokens and batching
export interface Env {
  DB: D1Database;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const bookmark = request.headers.get('x-d1-bookmark') ?? undefined;
    const session = env.DB.withSession(bookmark);

    // One round trip and one transaction
    const results = await session.batch([
      session
        .prepare('INSERT INTO audit_events (action, created_at) VALUES (?, ?)')
        .bind('login', Date.now()),
      session.prepare('SELECT count(*) as total FROM audit_events'),
    ]);

    const newBookmark = session.getBookmark();
    return Response.json(
      { total: results[1].results[0].total },
      { headers: newBookmark ? { 'x-d1-bookmark': newBookmark } : {} },
    );
  },
};
```

### 5.2 Cloudflare Durable Objects: Private in-isolate actor SQLite

Cloudflare Durable Objects combine the actor model with private SQLite storage:

- **One database per object**: every object has its own SQLite database, which it reads and writes in the same thread without a network call. The limit is 10 GB per object on the paid plan ([limits](https://developers.cloudflare.com/durable-objects/platform/limits/)), and a point-in-time restore reaches back 30 days.
- **One writer by construction**: requests for the same object name go to the same object, and its JavaScript runs on one thread. The one-writer rule of SQLite costs nothing here.
- **Many small databases**: give every tenant, document or chat room an object. The price is that one object has the throughput of one thread, and that a query over all tenants needs a separate copy of the data:

```ts
// counter-do.ts - Durable Object actor using in-isolate SQLite
import { DurableObject } from 'cloudflare:workers';

export class CounterActor extends DurableObject {
  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS counters (
        id TEXT PRIMARY KEY,
        count INTEGER NOT NULL DEFAULT 0
      );
    `);
  }

  async increment(id: string, delta: number): Promise<number> {
    this.ctx.storage.sql.exec(
      'INSERT INTO counters (id, count) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET count = count + ?',
      id,
      delta,
      delta,
    );
    const row = this.ctx.storage.sql.exec('SELECT count FROM counters WHERE id = ?', id).one();
    return row.count as number;
  }
}
```

The idea that unifies these products is **one small database per tenant, per user, or per object** instead of one large shared database. Many small SQLite files each have one writer, back up independently, and can be placed near their user. The costs are cross-tenant queries, fleet-wide schema migrations, and many files to operate.

---

## 6. When to graduate to PostgreSQL

<!-- algorithm: SHOULD-LEAVE-SQLITE lib=../examples/ts/lib/11-decision.ts#shouldLeaveSqlite -->

```text
SHOULD-LEAVE-SQLITE(system)
  // invariant: the first enabled trigger decides the verdict; request rate is never a trigger
  1  if writers on several hosts must commit to the SAME data with strong consistency
  2      return YES                      ▹ or adopt a consensus layer (rqlite) and accept its latency
  3  if one write transaction must hold locks while waiting on slow work, at high concurrency
  4      return YES                      ▹ row-level locking and MVCC writers help; SQLite serialises them
  5  if you need database-level users, roles, row-level security for many applications
  6      return YES
  7  if the dataset or the working set outgrows one machine's disk or RAM
  8      return YES
  9  if operational needs (PITR, replicas, failover) exceed what Litestream/LiteFS/Turso provide
 10      return PROBABLY
 11  return NO                           ▹ SQLite (WAL, one writer, backups) remains simpler and faster
```

**Optimizations:** the checklist is a short-circuit O(1) decision over the five hard triggers; it deliberately omits request rate because one writer serves thousands of short transactions per second. The trade-off is that a `YES` buys multi-host coordination or richer security at the cost of network latency and a server process. Implemented in [`../examples/ts/lib/11-decision.ts`](../examples/ts/lib/11-decision.ts).

Notice what is _not_ on the list: request rate alone, "it is a production system", or "we might scale later". A single SQLite writer handles thousands of short transactions per second ([Module 09 § 1](./09-application-concurrency.md#1-a-capacity-model-for-one-writer)), and reads scale with cores. The trigger is almost always _multiple writer hosts_ or _long-held write locks_.

Migration path: the dialect differences that bite are covered in this track (affinity vs strict types, `INTEGER PRIMARY KEY` vs identity columns, no `FOR UPDATE`, date handling as text), and the PostgreSQL side is optional reading in [technologies/postgres](../../postgres/README.md).

---

## 7. Then vs now

| Topic | Then | Now |
| --- | --- | --- |
| SQLite in browsers | Web SQL (deprecated by the W3C in 2010, removed from Chrome in 2023); third-party sql.js builds with in-memory databases | official WASM build (3.40+, 2022) with OPFS persistence |
| Replicating SQLite | custom triggers, application-level sync | Litestream (2021), LiteFS (2022), libSQL / Turso (2023+), rqlite, cr-sqlite |
| Litestream internals | 0.3.x shipped raw WAL segments | 0.5.x ships LTX files with compaction levels; experimental read-replica VFS |
| Edge state | caches only | per-tenant or per-object SQLite (D1, Durable Objects, Turso) |

---

## 8. Production failure modes

1. **Assuming OPFS works everywhere**: the `opfs` VFS fails without COOP/COEP headers, and `opfs-sahpool` fails in a second tab.
2. **Two writers on two hosts sharing a file** through a network filesystem instead of a replication layer ([Module 09 § 6](./09-application-concurrency.md#6-network-filesystems-and-containers)).
3. **Fighting the replicator**: application-scheduled TRUNCATE checkpoints, or deleting `-wal` files, under Litestream.
4. **Treating asynchronous replication as a backup with zero data loss.** The last second or so of commits is at risk.
5. **Read-your-writes violations** on replicas: a user writes on the primary and reads from a replica that has not caught up.
6. **CRDT replicas violating invariants** that need coordination, such as unique usernames or non-negative balances.
7. **Statement-based replication with non-deterministic SQL** (random IDs, current time) diverging between nodes.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The WASM build is assumed to share native compile-time defaults**

- **Naive assumption / failure mode:** A browser app written against a native SQLite test expects 4 KiB pages, thread-safe connections or `loadExtension()` to work in the WebAssembly build.
- **Mechanism and observable signal:** The official WASM build uses `THREADSAFE=0`, `OMIT_LOAD_EXTENSION`, `DEFAULT_PAGE_SIZE=8192` and enables `bytecode()`/session; `PRAGMA compile_options` shows the differences and an attempted extension load fails.
- **Production practice and trade-off:** Inspect `PRAGMA compile_options` at startup and keep browser-specific code paths (workers for concurrency, no loadable extensions, 8 KiB pages) separate; larger pages reduce storage API calls but change page-size assumptions in raw tooling.

**Case 2: A FUSE leaseholder loses its lease while still writing**

- **Naive assumption / failure mode:** A LiteFS primary is assumed to keep exclusive write ownership until its process exits, so no fencing is needed around lease expiry.
- **Mechanism and observable signal:** If the lease renewal heartbeat lapses under latency or CPU starvation, another node can claim the lease and start accepting writes while the old primary continues committing; the result is two histories. When the old primary returns, it receives a snapshot of the new one, and its own late commits are gone.
- **Production practice and trade-off:** Treat lease expiry as a fencing event: stop writes on the old primary before lease loss and verify a monotonic lease/epoch token with the coordinator; fencing adds a coordinator dependency and latency but prevents split-brain forks.

**Case 3: Every request starts a new D1 session without a bookmark**

- **Naive assumption / failure mode:** One request writes a row, the next one calls `withSession()` without an argument and expects to read that row.
- **Mechanism and observable signal:** The default is `first-unconstrained`, so the first query may go to a replica that has not applied the write yet, and the user misses their own row. With `withSession(bookmark)`, the replica waits until it is at least as new as the bookmark.
- **Production practice and trade-off:** Return the bookmark to the client and thread it through subsequent requests that need read-your-writes; a read may then wait for the replica, so skip the bookmark where old data is acceptable. `withSession('first-primary')` is the alternative without a token.

## Expert and Niche Boundary Cases

- **A torn WAL shipment is cut at the last valid commit frame — Trigger:** Replicate a primary by copying the main file snapshot and then the `-wal` file minus its final 100 bytes. **Observable signal:** The replica contains the first transaction only, drops the incomplete second transaction, and passes `integrity_check`; the WAL checksum/salt boundary defines the last valid commit. **Blast radius:** Partial uploads look like data loss of the transactions behind the cut, never corruption, provided recovery stops at the valid boundary. **Decision/containment rule:** Rely on the commit-frame boundary for crash-safe shipping, upload files atomically, and alert when the replica falls behind instead of truncating files by hand. Proof: [`../examples/ts/11-edge-and-distributed.test.ts`](../examples/ts/11-edge-and-distributed.test.ts) › `"negative: a torn WAL copy is cut at the last valid commit frame, not corrupted"` — truncates the shipped WAL by 100 bytes and asserts only `'tx1'` survives with `integrity_check = ok`.
- **A WASM-built image opens natively with its own page size — Trigger:** Export a database created in the WebAssembly build and open the bytes with native better-sqlite3. **Observable signal:** The table data is readable, `PRAGMA page_size` reports `8192`, and `integrity_check` returns `ok`. **Blast radius:** Native tools or copy scripts that hard-code 4096-byte pages or assume the WASM build is incompatible misread the file. **Decision/containment rule:** Treat the file format as the interchange boundary and carry the page size from the header; verify with `integrity_check` after crossing engines. Proof: [`../examples/ts/11-edge-and-distributed.test.ts`](../examples/ts/11-edge-and-distributed.test.ts) › `"the file format is portable: a WASM-built image opens in better-sqlite3"` — exports a WASM database, opens it natively, asserts the row, 8192-byte page size and integrity.
- **The OPFS VFS does not exist outside a browser worker — Trigger:** Code probes or opens the `opfs` VFS in Node or on a main browser thread. **Observable signal:** In Node, `sqlite3_vfs_find('opfs')` returns `0`; in a browser without a dedicated Worker/COOP-COEP headers, the OPFS VFS is unavailable or fails to start. **Blast radius:** Tests or startup paths assuming persistent OPFS storage crash on Node or misconfigured pages. **Decision/containment rule:** Feature-detect the VFS and fall back to in-memory/kvvfs in Node or non-worker contexts; keep OPFS access inside a Worker and verify headers in deployment configuration. Proof: [`../examples/ts/11-edge-and-distributed.test.ts`](../examples/ts/11-edge-and-distributed.test.ts) › `"negative: the OPFS VFS is not available outside a browser worker"` — asserts `sqlite3_vfs_find('opfs')` returns `0` in Node.

## Continuity

- **Previous module:** [Module 10: Durability, Backup and Operations](10-durability-backup-and-operations.md)
- **Next module:** [Module 12: libSQL and Turso](12-libsql-and-turso.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — ordered route stop 11, browser WASM and distributed SQLite lineage.
- **More about the theory,** optional reading: [data-systems · Module 07 §3: Replication Lag Anomalies](../../../architecture/data-systems/modules/07-replication-mechanics-and-consensus.md#3-replication-lag-anomalies) owns replication-lag theory; [cloudflare · Module 06 §3: Storage Engine: Embedded SQLite and Transactional Rollback](../../cloudflare/modules/06-durable-objects-and-actor-model.md#3-storage-engine-embedded-sqlite-and-transactional-rollback) and [cloudflare · Module 07 §1: Cloudflare D1 Architecture: Distributed Serverless SQLite](../../cloudflare/modules/07-d1-sql-and-hyperdrive.md#1-cloudflare-d1-architecture-distributed-serverless-sqlite) own D1 and Durable Objects internals. This track owns WASM/OPFS, Litestream, LiteFS, rqlite and cr-sqlite comparisons.

## Interview Drill

<details><summary>1. How can SQLite run in a browser and persist data?</summary>

The official WASM build compiles SQLite to WebAssembly. Persistence comes from a browser VFS: `opfs` (Origin Private File System, needs a Worker and COOP/COEP headers for SharedArrayBuffer), `opfs-sahpool` (a Worker, no special headers, fastest, but one connection at a time), or `kvvfs` on localStorage for small databases. The file format is identical to native SQLite, so databases can be exported and opened elsewhere. More in [1.1 Persistence: VFSes for the browser](#11-persistence-vfses-for-the-browser).

</details>

<details><summary>2. Explain how Litestream can back up SQLite continuously without changing the application.</summary>

In WAL mode, every commit appends whole-page frames to the WAL. Litestream holds a read transaction so SQLite cannot reset the WAL before Litestream copies new frames, uploads them (as LTX files) to object storage, and performs checkpoints itself. A snapshot of the database plus all later frames reproduces any commit point, which gives restore and point-in-time recovery. Replication is asynchronous, so the most recent commits can be lost if the host dies. More in [3.2 What Litestream adds](#32-what-litestream-adds).

</details>

<details><summary>3. Why is shipping WAL frames safe even if an upload is cut off halfway?</summary>

WAL frames carry salts and cumulative checksums, and only frames up to the last valid commit frame are used during recovery. A truncated or torn copy is therefore read as if the incomplete transaction never happened, and the replica stays consistent at an earlier commit. More in [3.1 The principle, proven](#31-the-principle-proven).

</details>

<details><summary>4. Compare rqlite and cr-sqlite.</summary>

rqlite replicates SQL statements through a Raft leader: one writer at a time cluster-wide, linearizable writes at the cost of a consensus round trip, and read consistency levels to choose from. The time and random values of a statement are recorded, so that every node computes the same result. cr-sqlite lets every replica write and merges changes with CRDT semantics, so it is available under partitions and converges eventually, but it cannot enforce global invariants such as uniqueness across replicas. More in [4. LiteFS, rqlite, cr-sqlite and your own log](#4-litefs-rqlite-cr-sqlite-and-your-own-log).

</details>

<details><summary>5. When is "one SQLite database per tenant" a good architecture?</summary>

When tenants are isolated (few cross-tenant queries), each tenant's data fits comfortably on one machine, and per-tenant write rates are modest. You gain isolation, a single writer per database, easy per-tenant backup and deletion, and placement near users. You pay with fleet-wide migrations, cross-tenant analytics that must aggregate many files, and the operational tooling for thousands of databases. More in [2. Replicating SQLite: the design space](#2-replicating-sqlite-the-design-space).

</details>

<details><summary>6. A team wants to move from SQLite to PostgreSQL "because traffic doubled". How do you evaluate it?</summary>

Measure where the time goes. If write transactions are short, one SQLite writer handles thousands per second and reads scale with cores, so doubled traffic rarely matters. The real triggers are writers on several hosts needing the same data with strong consistency, long-held write transactions under concurrency, database-level access control, data outgrowing one machine, or HA requirements beyond what replication tools provide. If none apply, fix the transaction design instead. More in [6. When to graduate to PostgreSQL](#6-when-to-graduate-to-postgresql).

</details>

<details><summary>7. How does Cloudflare D1 maintain read-your-writes consistency across globally distributed edge replicas?</summary>

Through sessions. After a write, `session.getBookmark()` returns a mark for that version of the database, and the application sends it to the client. The next request passes it to `db.withSession(bookmark)`. A replica that is older than the bookmark waits until it has caught up, so the user sees their own write. Without a session, every query goes to the primary. More in [5.1 Cloudflare D1: Globally distributed read replicas with session tokens](#51-cloudflare-d1-globally-distributed-read-replicas-with-session-tokens).

</details>

<details><summary>8. An offline app sends its edits to a server, and the answer gets lost. How do you avoid both a lost and a doubled edit?</summary>

The device numbers its edits and keeps each one in a table of pending changes until the edit comes back from the server. After a lost answer it sends the same edit with the same number. The server stores the id of the device and the number in the same transaction as the edit, so it recognizes the repetition and does not apply it again. The device applies what it receives, removes the pending edit and moves its cursor in one transaction. The server must also compare the content, because a copied device file uses the same numbers for other edits. More in [4.4 Offline-first sync with your own log](#44-offline-first-sync-with-your-own-log).

</details>
