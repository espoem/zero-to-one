# Module 01: What SQLite Is, Its Architecture, Bindings and the CLI

SQLite is the most widely deployed database engine in the world, and the one engineers most often misjudge. Some treat it as a toy for tests. Others treat it as a drop-in for PostgreSQL. Neither view holds up. This module defines precisely what SQLite is, shows the layered architecture that the rest of the track takes apart, and shows why "which SQLite?" is a real question in every codebase. Every binding ships its own copy of the engine, with its own version and its own compile-time defaults.

> **More about the theory,** optional reading. You do not need it for this track. Data models and relational algebra are taught in [architecture/data-systems Module 01](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md). This module covers only the SQLite realisation.

---

## 1. Formal definition

**SQLite** is an _in-process_, _serverless_, _zero-configuration_, _transactional_ SQL database engine. It stores one complete database (schema, tables, indexes) in **one ordinary file** with a documented, cross-platform format. Transient side files (`-journal`, or `-wal` and `-shm`) exist while it runs.

Each adjective has an operational meaning:

| Property | Operational meaning | Consequence |
| --- | --- | --- |
| In-process | The engine is a C library linked into your program. A query is a function call, not a network round trip. | Latency per statement is microseconds, so the "N+1 query problem" is far milder than with a client/server DBMS. |
| Serverless | No daemon owns the file. Every process that opens it runs its own copy of the engine and coordinates through OS file locks and, in WAL mode, a shared-memory index. | Coordination is only as good as the filesystem's locking. Network filesystems break this assumption ([Module 09](./09-application-concurrency.md)). |
| Zero-configuration | There is nothing to install, start, or grant. `sqlite3_open_v2()` on a path is the whole setup. | Defaults matter enormously, and their initial values are decided at **compile time** by whoever built your binding (§ 4). |
| Transactional | Every statement runs inside a transaction. ACID holds even across power loss, provided the OS and disk honour `fsync()` and the commit is synced (`synchronous = FULL`, a journal on disk). | You get serializable isolation by default, because there is only one writer at a time ([Module 05](./05-transactions-locking-and-rollback-journal.md)). |
| Single file | The database is a byte-addressable file of fixed-size pages ([Module 04](./04-file-format-and-b-trees.md)). | Backup by copying a file is _possible but dangerous_ while connections are live ([Module 10](./10-durability-backup-and-operations.md)). |

The source is in the **public domain**, not merely open source. The project does **not accept outside code contributions**, so that every line has a clean provenance. That policy is why forks such as libSQL exist ([Module 12](./12-libsql-and-turso.md)). The developers have committed to supporting the file format and API through the year 2050. The US Library of Congress lists SQLite as a recommended storage format for datasets.

### 1.1 "SQLite competes with `fopen()`"

The official guidance ([Appropriate Uses For SQLite](https://www.sqlite.org/whentouse.html)) frames the choice precisely: _"SQLite does not compete with client/server databases. SQLite competes with fopen()."_ The decision checklist from that page, restated as a procedure:

<!-- algorithm: CHOOSE-ENGINE lib=../examples/ts/lib/01-choose-engine.ts#chooseEngine -->

```text
CHOOSE-ENGINE(workload)
  // invariant: the first disqualifying check decides the answer; all later checks are skipped
  1  if the data is separated from the application by a network
  2      return CLIENT/SERVER            ▹ locking over network filesystems is unreliable
  3  if many concurrent writers cannot take turns
  4      return CLIENT/SERVER            ▹ SQLite admits exactly one writer at a time
  5  if the dataset approaches terabytes or exceeds one filesystem
  6      return CLIENT/SERVER            ▹ 281 TB hard ceiling; real filesystems cap lower
  7  return SQLITE                        ▹ "almost always a better solution"
```

**Optimizations:** the checklist short-circuits on the first disqualifying condition, so each answer is O(1) time and O(1) space; the trade-off is that a "yes" on any single axis (for example network-shared data) redirects to a client/server design even when the other axes fit SQLite comfortably. Implemented in [`../examples/ts/lib/01-choose-engine.ts`](../examples/ts/lib/01-choose-engine.ts) and tested by the module suite. Complexity: O(1) time, O(1) space.

Where SQLite fits well, per the same page: embedded devices and IoT, the **application file format** (replacing File → Save), websites under roughly 100K hits per day (a conservative figure), data analysis, a cache of enterprise data, a server-side database _behind one application server_, a data-transfer format, an archive container, a replacement for ad-hoc files, internal or temporary databases, and stand-ins for an enterprise DBMS in demos and tests.

The interview-grade nuance is that line 3 says _cannot take turns_. A web app with 500 requests per second, of which 20 write and each write commits in 200 µs, uses 0.4 % of the writer's capacity. That is turn-taking, and SQLite handles it. A queue consumer with 64 workers that each hold a write transaction open across a network call cannot take turns. That workload needs a different design or a different engine.

### 1.2 SQLite as an application file format

The use case people most often overlook is the [application file format](https://www.sqlite.org/appfileformat.html): the document a desktop or mobile app saves _is_ a SQLite database. Compared with a ZIP of XML or a custom binary format, it gives:

- **Atomic saves.** A save inside one transaction either happens completely or leaves the previous version intact ([Module 05](./05-transactions-locking-and-rollback-journal.md)).
- **Incremental updates.** Changing one record rewrites a few pages, not the whole document.
- **Queryable content.** Tools and scripts can read the file with SQL, without your application.
- **Self-identification.** Two header fields are reserved for the application:

```sql
PRAGMA application_id = 0x5A544F31;   -- 4 bytes at header offset 68; `file(1)` can recognise it
PRAGMA user_version   = 7;            -- 4 bytes at offset 60; the schema version your app manages
```

`user_version` is the conventional migration counter ([Module 10](./10-durability-backup-and-operations.md)). Both are read and written atomically with the rest of the header, so a migration that bumps `user_version` in the same transaction as its DDL either happens completely or not at all.

---

## 2. The architecture: from SQL text to disk pages

SQLite's [architecture](https://www.sqlite.org/arch.html) is a strict stack. Knowing the layers lets you place every later topic: affinity lives in the code generator, locking in the pager, page layout in the B-tree layer.

```mermaid
flowchart TD
    subgraph Core["Core (front end)"]
        I["Interface: sqlite3_prepare_v2 / step / column"]
        T["Tokenizer"]
        P["Parser (Lemon LALR(1))"]
        G["Code generator + query planner"]
    end
    subgraph Engine["Virtual machine"]
        V["VDBE: register-based bytecode interpreter"]
    end
    subgraph Backend["Back end (storage)"]
        B["B-tree: table B+trees and index B-trees"]
        PG["Pager: page cache, journaling, locking, atomic commit"]
        OS["VFS: unix / win32 / OPFS / custom"]
    end
    I --> T --> P --> G --> V --> B --> PG --> OS
```

| Layer | Responsibility | Taught in |
| --- | --- | --- |
| Tokenizer / parser | SQL text → parse tree. The parser is generated by **Lemon**, SQLite's own LALR(1) parser generator, which is re-entrant and thread-safe. | [Module 03](./03-sql-dialect-and-features.md) |
| Code generator / planner | Parse tree → bytecode program. It chooses indexes and join order (the NGQP) and applies type affinity. | [Module 02](./02-type-system-and-schema.md), [Module 07](./07-query-planner-and-vdbe.md) |
| VDBE | Executes the bytecode one opcode at a time. `EXPLAIN` prints the program. | [Module 07](./07-query-planner-and-vdbe.md) |
| B-tree | Maps a root page number to an ordered key/value store on pages. Tables are B+trees keyed by `rowid`; indexes are B-trees keyed by the index columns plus `rowid`. | [Module 04](./04-file-format-and-b-trees.md) |
| Pager | Caches pages, keeps the rollback journal or WAL, takes file locks, and implements atomic commit. | [Modules 05](./05-transactions-locking-and-rollback-journal.md) and [06](./06-wal-mode.md) |
| VFS | Portability layer for open, read, write, sync, lock, and shared memory. A browser build can use an OPFS VFS; without it, the database lives in memory. | [Modules 10](./10-durability-backup-and-operations.md) and [11](./11-edge-and-distributed-sqlite.md) |

### 2.1 The object model every binding wraps

The C API has two core objects. A **connection** (`sqlite3*`) is one open handle to one or more database files, with its own schema cache, page cache and transaction state. A **prepared statement** (`sqlite3_stmt*`) is one compiled bytecode program.

```text
RUN-QUERY(conn, sql, params)
  1  stmt ← sqlite3_prepare_v2(conn, sql)        ▹ tokenize, parse, plan, emit bytecode; stop here on an error
  2  for each (i, v) in params                    ▹ the first parameter has i = 1
  3      sqlite3_bind_*(stmt, i, v)               ▹ values never pass through the SQL text
  4  rows ← []
  5  loop                                         ▹ invariant: rows holds every row stepped so far
  6      rc ← sqlite3_step(stmt)                  ▹ run the VDBE until the next ResultRow or Halt
  7      if rc = SQLITE_ROW
  8          rows.append(sqlite3_column_*(stmt, 0..n-1))
  9      else if rc = SQLITE_DONE
 10          break
 11      else
 12          sqlite3_finalize(stmt)
 13          raise error(rc)                      ▹ e.g. SQLITE_BUSY, SQLITE_CONSTRAINT
 14  sqlite3_finalize(stmt)                       ▹ or sqlite3_reset, and keep stmt for the next call
 15  return rows
```

Three practical facts follow from this loop.

- **Prepare once, step many.** Planning costs far more than one step for short queries. better-sqlite3 and `node:sqlite` both expose `prepare()` so that you can cache statements. `node:sqlite`'s `createTagStore()` is an LRU of prepared statements keyed by template literal.
- **Binding is the injection defence.** Parameters go into VDBE registers, not into the SQL text. String concatenation reintroduces injection. With `"… WHERE name = '" + input + "'"`, the input `' OR 1=1 --` ends the string and changes the query. A bound parameter is never parsed as SQL. Table and column names cannot be bound, so choose them from a fixed list in your code.
- **A statement that has not been reset holds its read transaction.** In WAL mode an un-reset `SELECT` pins a snapshot and blocks checkpoints from completing ([Module 06](./06-wal-mode.md)). An abandoned iterator is a production bug.

### 2.2 Threading modes

SQLite is compiled in one of three threading modes. The mode decides whether _you_ or _SQLite_ serialises access to a connection.

| `SQLITE_THREADSAFE` | Mode | Rule |
| --- | --- | --- |
| 0 | Single-thread | No mutexes at all. Unsafe with more than one thread. |
| 2 | Multi-thread | Many threads may use SQLite, but **one connection must never be used by two threads at the same time**. This is better-sqlite3's build. |
| 1 | Serialized (the default) | A connection may be shared between threads; SQLite serialises calls with a mutex. This is `node:sqlite`'s build. |

Sharing a connection between threads, even in serialized mode, gives no parallelism: the mutex makes the calls take turns. The scalable pattern is **one connection per thread** ([Module 09](./09-application-concurrency.md)).

---

## 3. Bindings and the version you actually run

A C binding normally compiles the SQLite _amalgamation_ (one `sqlite3.c` file) into itself. Turso is a rewrite in Rust, and the Python of a Linux distribution often links the system library. Your application therefore runs the version the binding's maintainers chose, with the compile-time options they chose. The test suite of this track proves this in [`examples/ts/01-what-sqlite-is.test.ts`](../examples/ts/01-what-sqlite-is.test.ts).

| Binding (pinned) | API style | Bundled `sqlite_version()` | Notes |
| --- | --- | --- | --- |
| upstream SQLite | C API, CLI | **3.55.0** (2026-12-07) | Bindings follow weeks or months later. |
| `@sqlite.org/sqlite-wasm` 3.55.0-build1 | WebAssembly | **3.55.0** | The official build for browsers ([Module 11](./11-edge-and-distributed-sqlite.md)). |
| `node:sqlite` in Node 26.15.1 | synchronous, built in | **3.54.1** | Stability 1.2, _release candidate_ since Node 25.7.0. No install step. |
| `better-sqlite3` 13.2.0 | synchronous, native add-on | **3.54.1** | 13.0.0 moved to Node-API, so one prebuilt binary works across Node versions. |
| Python 3.15.3 `sqlite3` | DB-API 2.0 | **3.55.0** | Interpreter build decides; distro Pythons link the system library instead. |
| `@libsql/client` 0.18.0 | async, libSQL fork | **3.45.1** | Ten minor versions behind upstream ([Module 12](./12-libsql-and-turso.md)). |
| `@tursodatabase/database` 0.8.4 | async, Rust rewrite | reports **3.50.4** | A compatibility target, not the C code base. |

The lesson is mechanical: **assert the version in a test.** Every suite in this track starts by checking `sqlite_version()`. Feature availability, bug fixes (for example the WAL-reset bug, § 11) and planner behaviour all depend on it.

### 3.1 Four ways to ask "which SQLite is this?"

```sql
SELECT sqlite_version();        -- '3.54.1'
SELECT sqlite_source_id();      -- '2026-10-16 14:45:20 <64-hex SHA3-256 of the check-in>'
PRAGMA compile_options;         -- one row per option: DQS=0, ENABLE_FTS5, THREADSAFE=2, ...
```

The fourth answer lives in the file itself. Bytes 96–99 of the [database header](https://www.sqlite.org/fileformat2.html#the_database_header) hold `SQLITE_VERSION_NUMBER` (major × 1,000,000 + minor × 1,000 + patch) of the library that most recently modified the file. Writing to the same file with libSQL changes the stamp from `3054001` to `3045001`, and the test proves it. This is how a support engineer tells which SQLite version last wrote a customer's corrupted file. Two bindings with the same version leave the same stamp.

### 3.2 A startup version gate

Asserting the version in tests catches drift in CI. A production service should also refuse to start on an engine that is too old or known-bad. The gate below lives in [`examples/ts/lib/version-gate.ts`](../examples/ts/lib/version-gate.ts) and is exercised by the module's tests, including the negative cases.

```ts
export function versionNumber(v: string): number {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(v);
  if (!m) throw new TypeError(`not a SQLite version: ${v}`);
  return Number(m[1]) * 1_000_000 + Number(m[2]) * 1_000 + Number(m[3]);
}

export const DENYLIST = [
  { from: '3.52.0', to: '3.52.0', reason: 'withdrawn release (backward-incompatibility)' },
  {
    from: '3.7.0',
    to: '3.51.2',
    reason: 'WAL-reset race can corrupt WAL databases (fixed 3.51.3 / 3.53.0)',
  },
];

export function requireSqlite(db: Database.Database, minimum: string): string {
  const actual = db.prepare('SELECT sqlite_version()').pluck().get() as string;
  const n = versionNumber(actual);
  if (n < versionNumber(minimum))
    throw new Error(`SQLite ${actual} is older than required ${minimum}`);
  for (const d of DENYLIST) {
    if (actual === '3.44.6' || actual === '3.50.7') continue; // backports carry the WAL-reset fix
    if (n >= versionNumber(d.from) && n <= versionNumber(d.to))
      throw new Error(`SQLite ${actual} is denied: ${d.reason}`);
  }
  return actual;
}
```

Two design points matter here. Comparing integers avoids the string-compare bug in which `'3.9.0' > '3.10.0'`. The denylist is separate from the floor because a floor alone cannot express "everything from 3.7.0 to 3.51.2, except two backport releases".

---

## 4. Compile-time defaults: the hidden configuration

"Zero-configuration" means the configuration happened at build time. The table below compares the two Node bindings against an unmodified upstream build. The values come from `PRAGMA compile_options` and are asserted in the module's tests.

| Behaviour | Upstream default build | better-sqlite3 13.2.0 | node:sqlite (Node 26.15.1) | Python 3.15.3 |
| --- | --- | --- | --- | --- |
| `PRAGMA foreign_keys` at open | 0 (off) | **1** (`DEFAULT_FOREIGN_KEYS`) | **1** (constructor option `enableForeignKeyConstraints`, default `true`) | 0 |
| Double-quoted string literals (DQS) | accepted | rejected (`DQS=0`) | rejected | accepted |
| `synchronous` in WAL mode | FULL (2) | **NORMAL (1)** (`DEFAULT_WAL_SYNCHRONOUS=1`) | FULL (2) | FULL (2) |
| Page cache (`cache_size`) | −2000 (≈ 2 MiB) | −16000 (≈ 16 MiB) | −2000 | build-dependent |
| Threading | serialized | multi-thread (`THREADSAFE=2`) | serialized | serialized |
| FTS5, R*Tree, JSON, math functions, `dbstat` | JSON always; others optional | all enabled | all enabled, plus the session extension | build-dependent |
| `generate_series`, `diskused()` | CLI build only | absent | absent | absent |

Three of these rows cause real incidents.

1. **Foreign keys.** The SQLite library default is _off_, for backward compatibility with schemas written before 2009 (3.6.19). A team that develops on better-sqlite3 (FKs on) and runs migration scripts in Python (FKs off) gets different integrity guarantees from the same schema. Always set `PRAGMA foreign_keys = ON` explicitly at connection open, even if your binding already does. Run it before any `BEGIN`: inside a transaction it is silently ignored.
2. **DQS.** In a stock build, `SELECT "user_nmae" FROM users` returns the _string_ `'user_nmae'` for every row, because an unknown double-quoted identifier silently degrades to a string literal. The SQLite authors call this a [misfeature](https://www.sqlite.org/quirks.html#dblquote). The tests show Turso still accepts it while better-sqlite3 and `node:sqlite` reject it.
3. **`synchronous=NORMAL` in WAL.** better-sqlite3 trades the durability of the last few commits on power loss for speed ([Module 06](./06-wal-mode.md#5-durability-synchronousnormal-versus-full)). That is usually a sound choice, but it should be _your_ choice.

---

## 5. Then vs now: bindings and runtimes

| Topic | Then | Now | Why it changed / migration |
| --- | --- | --- | --- |
| Node built-in driver | Before Node 22.5 there was no built-in driver; `sqlite3` (async, callback-based) or better-sqlite3 was required. In Node 22.5–22.12 `node:sqlite` needed `--experimental-sqlite`. | `node:sqlite` loads without a flag (22.13 / 23.4) and is a **release candidate** (Stability 1.2) since 25.7.0. | Remove the flag from scripts. Node 26.15.1 still prints an `ExperimentalWarning` on first use (observed while building this track), so filter it in CLI tools rather than treating it as an error. API names have shifted: `StatementSync` is now a deprecated alias of `Statement` (DEP0211). |
| better-sqlite3 build | Up to 12.x it used V8/NAN APIs, so prebuilt binaries were per Node ABI and broke on every Node major upgrade. | 13.0.0 (2026-07-21) uses **Node-API**; prebuilt binaries ship inside the package. | Upgrading Node no longer forces a rebuild. 13.0 adds `db.explain()` and `statement.toString()`. |
| Python transactions | `isolation_level=""` (default) silently issued `BEGIN` before DML, and never before DDL. | Python 3.12 added `autocommit=` (`True`, `False`, or `LEGACY_TRANSACTION_CONTROL`, which is still the default). | New code should pass `autocommit=True` and issue `BEGIN IMMEDIATE` itself, or `autocommit=False` for PEP 249 semantics. Proven in [`test_python_sqlite3.py`](../examples/python/test_python_sqlite3.py). |
| `sqlite3_analyzer` | Separate binary for per-table space reports. | 3.54.0 deprecates it in favour of the CLI's `.diskused` command (built on the new `diskused()` extension). | Use `.diskused` interactively, or the `dbstat` virtual table from code ([Module 04](./04-file-format-and-b-trees.md)). |
| Release 3.52.0 | Shipped 2026-03-06. | **Withdrawn**: some new features were not fully backward-compatible (expression indexes and indexes on VIRTUAL generated columns over floating-point values derived from text or JSONB). 3.53.0 (2026-04-09) re-released its features with fixes. | Never pin 3.52.0. Prefer 3.53.0 or later, or 3.51.3 on the 3.51 line. |

---

## 6. CLI fluency

The `sqlite3` command-line shell is the fastest way to inspect a database in production. It is a separate program built from `shell.c`, so it often includes extensions (`generate_series`, `diskused()`, `.recover`) that library builds lack. The `--` notes below are explanations: do not type them, because a dot-command reads them as arguments.

```text
$ sqlite3 app.db
sqlite> .mode box            -- also: list, csv, json, line, markdown, table, qbox
sqlite> .headers on
sqlite> .timer on            -- wall/user/sys time per statement
sqlite> .eqp on              -- print EXPLAIN QUERY PLAN before each query
sqlite> .schema orders       -- CREATE statements for one table and its indexes
sqlite> .indexes orders
sqlite> .dbinfo              -- decoded header: page size, encoding, schema format
sqlite> .diskused            -- 3.54: per-table/index space report (replaces sqlite3_analyzer)
sqlite> .expert              -- suggest indexes for the next query
sqlite> .backup main snap.db -- online backup API from the shell
sqlite> .recover             -- salvage rows from a corrupted file as SQL text
sqlite> .dump                -- logical dump as SQL text
sqlite> .import --csv data.csv t
```

What changed in the 3.55 CLI, per the [3.55.0 release notes](https://www.sqlite.org/releaselog/3_55_0.html):

- `.if`, `.elseif`, `.else` and `.endif` make a script depend on a condition. The function `capable(X)` tells whether a feature or an option is compiled in.
- `.check` compares the output of a statement with an expected text and ignores differences in white space, unless you add `--exact`. `--runtests a.sql b.sql` runs such scripts and counts the failures. A schema can now have tests without any other language.
- `.safe` turns on the safe mode. The script that `.recover` writes begins with it, because the rows come from a file that you do not trust.

What changed in the 3.54 CLI, per the [3.54.0 release notes](https://www.sqlite.org/releaselog/3_54_0.html):

- Prompts accept escape sequences that show state (for example the open transaction), and the default prompt uses them. `SQLITE_PS1` and `SQLITE_PS2` seed the prompts, and `NO_COLOR` is honoured.
- Columnar modes print the header **even when the query returns no rows** (`--titles always` is the new default; `-titles on` restores the old behaviour).
- `.mode` gained `--rowcount on`, `--ifmt` and `--fpfmt` (printf-style integer and float rendering).
- A line containing only `go` or `/` no longer ends a statement, unless the shell is built with `-DSQLITE_SHELL_LEGACY_COMMAND_TERMINATOR`. Scripts ported from SQL Server or Oracle habits break here.
- On Unix, zero bytes inside unformatted BLOB output are preserved.

**When no `sqlite3` binary is installed**, Python 3.12+ ships a minimal shell: `python -m sqlite3 app.db`. It runs SQL against the interpreter's bundled library but has no dot-commands beyond `.help`, `.version` and `.quit`. This track pins Python through mise, so the shell is always available. The [README](../README.md#run-the-proofs) explains why the native CLI is not pinned.

### 6.1 URI filenames

A binding accepts `file:` URIs only when URI handling is enabled. `node:sqlite` enables it, and Python needs `uri=True`. better-sqlite3 is compiled with `SQLITE_USE_URI=0`: it treats the URI as a plain file name and creates a file with that name (proven). The parameters are part of the [documented interface](https://www.sqlite.org/uri.html):

| Parameter | Effect |
| --- | --- |
| `mode=ro` / `rw` / `rwc` / `memory` | Read-only, read-write, read-write-create, or a pure in-memory database. |
| `immutable=1` | Promise that nobody changes the file: no locking at all. Lying corrupts query results. |
| `cache=shared` | Legacy shared-cache mode. Discouraged, and omitted from better-sqlite3 (`OMIT_SHARED_CACHE`). |
| `vfs=name` | Choose a VFS, for example `unix-excl` or a browser OPFS VFS. |
| `file:/memdb1?vfs=memdb` | A named in-memory database shared by connections in one process. The name must start with `/`; without it, every connection gets its own database (proven). |

A plain `:memory:` database is private to its connection. Opening `:memory:` twice gives two unrelated databases, and the test demonstrates it. Tests that open a "second connection" to `:memory:` and expect to see the first one's tables are a classic bug.

---

## 7. Limits worth memorising

From [Limits In SQLite](https://www.sqlite.org/limits.html); the build-specific values are confirmed by `PRAGMA compile_options` in the tests.

| Limit | Default | Note |
| --- | --- | --- |
| `SQLITE_MAX_LENGTH` (string or BLOB) | 1,000,000,000 bytes | Hard implementation cap 2³¹ − 3. |
| `SQLITE_MAX_SQL_LENGTH` | 1,000,000,000 bytes | The whole statement text. |
| `SQLITE_MAX_COLUMN` | 2000 | Compile-time up to 32767. |
| `SQLITE_MAX_VARIABLE_NUMBER` | **32766** since 3.32.0 (2020-05-22); 999 before | Old tutorials that batch inserts in chunks of 999 date from before 3.32. |
| `SQLITE_MAX_ATTACHED` | 10 | Never more than 125. |
| `SQLITE_MAX_PAGE_COUNT` | 4,294,967,294 | The default since 3.45.0. |
| Maximum database size | ≈ 281 TB | 4,294,967,294 pages × 65,536 bytes; untested at that size. |
| `SQLITE_LIMIT_CTES` | see the [list of limits](https://www.sqlite.org/c3ref/c_limit_attached.html) | **New in 3.55.0.** Limits the number of common table expressions, against hostile SQL. |
| `SQLITE_LIMIT_SCHEMA` | 10,000,000 objects | **New in 3.54.0** (with `SQLITE_LIMIT_TRIGGER_STEPS`). The whole schema is parsed on the first use of a connection, so schema size is a startup cost. |

`sqlite3_limit()` changes a limit for one connection at run time, but never above the compile-time maximum. That is a defence for applications that run untrusted SQL.

---

## 8. Result codes: the error vocabulary

Every API call returns a [result code](https://www.sqlite.org/rescode.html). The low 8 bits are the **primary** code; extended codes add detail in the upper bits (`extended = primary | (n << 8)`). better-sqlite3 surfaces the extended name as `err.code` (for example `'SQLITE_BUSY_SNAPSHOT'`), `node:sqlite` exposes `errcode` (the number) and `errstr`, Python raises a subclass of `sqlite3.DatabaseError` (for example `OperationalError` or `IntegrityError`), or `DatabaseError` itself for a file that is not a database, with `sqlite_errorcode` and `sqlite_errorname` attributes, and libSQL maps them to `LibsqlError.code`.

| Primary code | Meaning | Extended codes you will meet | Typical cause in this track |
| --- | --- | --- | --- |
| `SQLITE_BUSY` (5) | Another **connection** holds a conflicting file lock. | `BUSY_SNAPSHOT`, `BUSY_RECOVERY`, `BUSY_TIMEOUT` | Two writers; a deferred transaction upgrading on a stale WAL snapshot ([Module 05](./05-transactions-locking-and-rollback-journal.md), [Module 06](./06-wal-mode.md)). |
| `SQLITE_LOCKED` (6) | A conflict **inside the same connection** (or shared cache). | `LOCKED_SHAREDCACHE` | Dropping a table while a statement on it is still active. |
| `SQLITE_CONSTRAINT` (19) | A constraint failed. | `CONSTRAINT_UNIQUE`, `_PRIMARYKEY`, `_FOREIGNKEY`, `_NOTNULL`, `_CHECK`, `_DATATYPE` (STRICT) | [Module 02](./02-type-system-and-schema.md). |
| `SQLITE_READONLY` (8) | Write attempted on a read-only handle or file. | `READONLY_DBMOVED`, `READONLY_ROLLBACK` | Opening with `readonly: true` in better-sqlite3 or `readOnly: true` in `node:sqlite`, which silently ignores the other spelling; a moved or deleted database file. |
| `SQLITE_CORRUPT` (11) | The file violates the format. | `CORRUPT_INDEX`, `CORRUPT_SEQUENCE` | [Module 10](./10-durability-backup-and-operations.md). |
| `SQLITE_FULL` (13) | Disk or page-count limit reached. | none | `max_page_count`, or a full disk during `VACUUM`. |
| `SQLITE_IOERR` (10) | The OS returned an I/O error. | about 30, e.g. `IOERR_FSYNC`, `IOERR_SHMMAP` | Failing disks, network filesystems. |

`SQLITE_BUSY` and `SQLITE_LOCKED` are the pair interviewers probe. _Busy_ is between connections and can sometimes be waited out with a busy timeout. _Locked_ is a conflict with yourself, and waiting never helps.

---

## 9. Choosing a binding for a Node or Python service

| Criterion | `node:sqlite` | better-sqlite3 | `@libsql/client` | `@tursodatabase/database` | Python `sqlite3` |
| --- | --- | --- | --- | --- | --- |
| Install cost | none (built in) | native add-on (prebuilt) | native add-on + JS client | native add-on | none |
| API | synchronous | synchronous | Promise-based | Promise-based | synchronous DB-API |
| Engine | upstream C | upstream C | libSQL fork (3.45.1 base) | Rust rewrite (0.x) | upstream C, interpreter-dependent |
| Extras | sessions/changesets, backup, tag store, defensive mode on by default | `db.explain()`, user functions, aggregates, virtual tables, backup | remote URLs, embedded replicas, vectors | MVCC `BEGIN CONCURRENT`, CDC, vectors | `backup()`, `iterdump()`, `blobopen()` |
| Maturity signal | Stability 1.2 (release candidate) | 13.x, very widely used | maintained as "legacy, battle-tested" | 0.x; API changes between minors | stdlib |

Why are the two most popular Node drivers _synchronous_? A typical SQLite statement finishes in microseconds, and the cost of crossing to a thread pool and back is comparable to the query itself. Synchronous calls also make transactions trivially correct, because no other JavaScript runs in the middle of one. The price is that a slow query blocks the event loop. [Module 09](./09-application-concurrency.md) measures that cost and shows the worker-thread pattern.

---

## 10. Testing culture: why people trust it

The [testing page](https://www.sqlite.org/testing.html) (figures as of 3.42.0) reports 155.8 KSLOC of library code against **92,053 KSLOC** of test code, about 590 times as much. Four harnesses run against every release:

- **TCL tests**: the original developer suite, 51,445 distinct cases, parameterised into millions.
- **TH3**: a proprietary C harness that reaches **100 % branch coverage and 100 % MC/DC** (modified condition/decision coverage, the avionics standard DO-178C) of the core in its as-deployed configuration.
- **SQL Logic Test**: about 7.2 million queries cross-checked against PostgreSQL, MySQL, SQL Server and Oracle.
- **dbsqlfuzz**: a libFuzzer-based fuzzer that mutates SQL and database files together.

The 2026 releases add a new chapter: 3.53.x and 3.54.0 contain "countless fixes for AI-discovered bugs" (the project's own wording in its news page). Interviewers like to ask how a project with 100 % MC/DC coverage still has bugs. Coverage proves every branch was _executed_ with each condition independently affecting the outcome. It does not prove the _specification_ was right, nor that every interleaving of concurrent processes was tried. The 15-year-old WAL-reset race (§ 11) is the textbook example.

---

## 11. Production failure modes

1. **Assuming a single SQLite version.** The tests in this module show `end of month` (new in 3.54.0) working in `node:sqlite` (3.54.1) and returning `NULL` in libSQL (3.45.1). Date functions return `NULL` for unknown modifiers instead of raising an error, so the bug ships silently. Mitigation: assert `sqlite_version()` at startup and in CI.
2. **Divergent defaults between tools.** Foreign keys are enforced by the application but not by the Python migration script; DQS is accepted by one tool and rejected by another. Mitigation: set every behaviour-defining pragma explicitly on connection open, and write strings in single quotes, because no pragma controls DQS (see the [CHEATSHEET](../CHEATSHEET.md#connection-open-checklist)).
3. **The WAL-reset bug.** A data race present from 3.7.0 (2010) through 3.51.2: two connections in different threads or processes writing or checkpointing at the same instant could skip a transaction and corrupt the database. Fixed in 3.51.3 and 3.53.0, with backports to 3.44.6 and 3.50.7. The project rates it as rarer than SSD failure and "not an emergency", but it is a reason to know your binding's version. Details are in [Module 06](./06-wal-mode.md#7-the-wal-reset-bug-20102026).
4. **Picking a withdrawn release.** 3.52.0 was withdrawn. Lock files or OS packages pinned to it should be moved.
5. **Treating the CLI as the library.** Queries that use `generate_series` work in the shell and fail in the application, because the extension exists only in the CLI build. The test proves `no such table: generate_series` in better-sqlite3.
6. **Using SQLite across a network share.** Covered in [Module 09](./09-application-concurrency.md#6-network-filesystems-and-containers). It is the single most common cause of corruption reports.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A second `:memory:` connection expects the first connection's tables**

- **Naive assumption / failure mode:** A test opens `:memory:` twice, creates a table on the first handle, and queries it on the second, assuming both point at one database.
- **Mechanism and observable signal:** A plain `:memory:` database is private to its connection, so the second connection reports `no such table` while its own schema is empty; there is no file lock or WAL to share.
- **Production practice and trade-off:** Use a temporary file on disk (or `file:/memdb1?vfs=memdb` in a binding that accepts URIs) and close all handles for cleanup; a real file gives normal locking and backup semantics at the cost of filesystem I/O and cleanup.

**Case 2: One SQLite connection shared across worker threads for "parallelism"**

- **Naive assumption / failure mode:** A service keeps one connection handle and posts work to several worker threads so queries run concurrently.
- **Mechanism and observable signal:** Serialized builds (`THREADSAFE=1`) protect the connection with a mutex, so calls only take turns, while multi-thread builds (`THREADSAFE=2`, better-sqlite3) forbid concurrent use entirely and can surface misuse or corruption; CPU profiles show no throughput gain and lock-wait latency.
- **Production practice and trade-off:** Open one connection per thread or worker and pool read connections; readers run in parallel in WAL mode, at the cost of one schema parse and one private page cache per connection.

**Case 3: `immutable=1` on a file while another process is still writing**

- **Naive assumption / failure mode:** A reporting job opens the live database with `immutable=1` because it only reads and wants to skip lock checks.
- **Mechanism and observable signal:** `immutable=1` promises SQLite that the file never changes, disabling locking and change detection; pages are read without coordination and a concurrent writer can produce stale rows, torn reads, or `SQLITE_CORRUPT` errors.
- **Production practice and trade-off:** Reserve `immutable=1` for truly static distribution files or snapshots produced with `VACUUM INTO`; use `mode=ro` for ordinary read-only access, which still takes locks and needs `-shm`/directory access in WAL mode, or open a copy when isolation from writers is mandatory.

## Expert and Niche Boundary Cases

- **Header provenance after mixed-binding writes — Trigger:** A database file is written first by better-sqlite3 13.2.0 (SQLite 3.54.1) and later modified by libSQL (SQLite 3.45.1). **Observable signal:** Bytes 96–99 change from `3054001` to `3045001` (`SQLITE_VERSION_NUMBER` of the last writer) while the magic string and page size stay constant. **Blast radius:** Support tooling that reads the header to attribute a corrupt file or assumes one engine version across writers. **Decision/containment rule:** Read offset 96 together with the change counter and treat the version as per-modification provenance; pin and assert the engine in each writing process. Proof: [`../examples/ts/01-what-sqlite-is.test.ts`](../examples/ts/01-what-sqlite-is.test.ts) › `"offset 96 holds SQLITE_VERSION_NUMBER of the last writer"` — writes with better-sqlite3, checks 3054001, reopens with libSQL, and asserts 3045001.
- **Silent date-modifier NULL across bindings — Trigger:** A query uses `date('2026-02-10','end of month')` on a host whose binding bundles SQLite 3.45.1 while another host bundles 3.54.1. **Observable signal:** The 3.54.1 binding returns `'2026-02-28'`; the 3.45.1 binding returns `NULL` with no error because unknown modifiers yield NULL. **Blast radius:** Derived billing dates and expiry columns become NULL silently on one deployment target. **Decision/containment rule:** Gate startup on the SQLite version or use the portable `start of month`/`+1 month`/`-1 day` idiom, and add a NOT NULL check on derived date columns. Proof: [`../examples/ts/01-what-sqlite-is.test.ts`](../examples/ts/01-what-sqlite-is.test.ts) › `"the same 3.54 feature exists in one binding and not in another"` — asserts node:sqlite returns `2026-02-28` and libSQL returns `null` for the same query.
- **Denylist exemption beyond the version floor — Trigger:** `requireSqlite()` runs against a withdrawn release (`3.52.0`) or an affected WAL-reset version such as `3.45.1`, both numerically above a normal minimum. **Observable signal:** The gate throws `denied: withdrawn release` or `denied: WAL-reset race...` instead of accepting the floor. **Blast radius:** A multi-process WAL deployment ships the pre-3.51.3 reset race or a backward-incompatible withdrawn release. **Decision/containment rule:** Keep the denylist check independent of the minimum-version comparison and exempt only documented backport releases (`3.44.6`, `3.50.7`). Proof: [`../examples/ts/01-what-sqlite-is.test.ts`](../examples/ts/01-what-sqlite-is.test.ts) › `"negative: denylisted versions are refused even above the floor"` — asserts `3.52.0` and `3.45.1` throw from the gate while `3.53.4` passes.

## Continuity

- **Next module:** [Module 02: Type System and Schema](02-type-system-and-schema.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — ordered route stop 1, the entry point for the full track.
- **More about the theory,** optional reading: [data-systems · Module 01 §1: Formal Foundations: Relational Algebra and Relational Calculus](../../../architecture/data-systems/modules/01-data-models-and-query-languages.md#1-formal-foundations-relational-algebra-and-relational-calculus) owns relational data models; this track adds SQLite's embedded in-process engine, bindings, defaults and result codes.

## Interview Drill

<details><summary>1. Define SQLite in one sentence an architect would accept, and justify each adjective.</summary>

An in-process, serverless, zero-configuration, transactional SQL engine that stores a database in one cross-platform file. _In-process_: statements are function calls, not network round trips. _Serverless_: each process runs the engine and coordinates through file locks, so there is no daemon to fail or to secure. _Zero-config_: there is nothing to install; behaviour comes from compile-time defaults and pragmas. _Transactional_: ACID with serializable isolation, because only one writer exists at a time. More in [1. Formal definition](#1-formal-definition).

</details>

<details><summary>2. Your Node service uses better-sqlite3 and your data-science team opens the same file with Python. What can differ?</summary>

The engine version (3.54.1 vs whatever the interpreter bundles), and therefore which functions and planner fixes exist. Compile-time defaults differ too: better-sqlite3 enables foreign keys and rejects double-quoted strings; stock Python does neither. better-sqlite3 also defaults WAL databases to `synchronous=NORMAL`. Each side should set its pragmas explicitly and log `sqlite_version()`. The file format is the same and stable, so both can read and write it. More in [4. Compile-time defaults: the hidden configuration](#4-compile-time-defaults-the-hidden-configuration).

</details>

<details><summary>3. Walk through what happens between <code>db.prepare(sql)</code> and the first row.</summary>

The tokenizer and the Lemon-generated parser build a parse tree. The code generator resolves names against the schema, applies affinity, and lets the planner choose access paths and join order. It then emits a VDBE bytecode program. `step()` runs that program: `OpenRead` opens B-tree cursors, the pager takes a SHARED lock (or a WAL read snapshot), and pages come from the cache or the file. The program stops at the first `ResultRow` and returns control to the caller. More in [2. The architecture: from SQL text to disk pages](#2-the-architecture-from-sql-text-to-disk-pages).

</details>

<details><summary>4. When would you <em>not</em> use SQLite for a server-side application?</summary>

When the data must be shared by several application servers over a network. When many writers each need long-held write transactions that cannot take turns. When the dataset approaches terabytes. And when you need features of a client/server DBMS such as per-user privileges, built-in replication or stored procedures. Moderate write rates are not a reason on their own: a commit without a sync takes microseconds and one with a sync about as long as the `fsync()` of the disk, so one writer in WAL mode with `synchronous = NORMAL` handles thousands of short transactions per second. More in [1.1 "SQLite competes with `fopen()`"](#11-sqlite-competes-with-fopen).

</details>

<details><summary>5. Why does a stock SQLite accept <code>SELECT "nmae" FROM users</code>, and how do you stop it?</summary>

For compatibility with old MySQL-style SQL, SQLite treats a double-quoted token that matches no column as a string literal (the DQS misfeature). Build with `-DSQLITE_DQS=0`, or turn it off per connection with two `sqlite3_db_config()` calls that set `SQLITE_DBCONFIG_DQS_DML` and `SQLITE_DBCONFIG_DQS_DDL` to 0. better-sqlite3 and `node:sqlite` already reject it; Turso and stock Python builds do not. Use single quotes for strings, always. More in [4. Compile-time defaults: the hidden configuration](#4-compile-time-defaults-the-hidden-configuration).

</details>

<details><summary>6. What does 100 % MC/DC coverage guarantee, and what does it not?</summary>

It guarantees every branch was taken both ways, and every condition in a decision was shown to independently change the outcome, under the as-deployed build. It does not guarantee that the specification is correct, that all thread or process interleavings were exercised, or that platform behaviour (fsync, locking) matches assumptions. The 2026 WAL-reset race and the wave of AI-found bugs in 3.53 show these limits. More in [10. Testing culture: why people trust it](#10-testing-culture-why-people-trust-it).

</details>

<details><summary>7. How can you tell, from a corrupt customer file alone, which SQLite version last wrote it?</summary>

Read bytes 96–99 of the 100-byte header: `SQLITE_VERSION_NUMBER` of the last library that modified the file, valid together with the change counter at offset 24 (offset 92 holds the counter value it is valid for). The magic string at bytes 0–15 confirms it is a SQLite file at all. More in [3.1 Four ways to ask "which SQLite is this?"](#31-four-ways-to-ask-which-sqlite-is-this).

</details>
