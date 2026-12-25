# Review: postgres · author Opus (primary) · branch track/postgres

## Hand-off (primary author, 2026-10-30) — ready for challenger/verifier

**Status:** brief delivered. Restructured from 10 modules to 13 deep modules conforming to repository standards:

- All 13 modules rewritten/authored conforming to `AGENTS.md`, unwrapped paragraphs, PG17/18/19 deltas, and comprehensive Interview Drills with collapsible `<details>` blocks.
- 13 hermetic PGlite test suites in `examples/01-*.ts` through `examples/13-*.ts` verifying storage, relational modeling, advanced SQL/CTEs, JSONB/FTS, indexing (B-Tree, GIN, GiST, BRIN), CBO query plans, MVCC/isolation, autovacuum/freezing, server programming/RLS, declarative partitioning/pipeline mode, ARIES WAL durability, and streaming replication/pgvector.
- 1 Docker integration test suite `examples/integration-test.ts` (skips cleanly with informative message when Docker is unreachable).
- `exams/README.md` (EDB PostgreSQL Associate & Professional 13-domain matrix, 100% full coverage, 0 gaps) and `exams/edb-postgres-associate-professional.md` (65 original questions across difficulty levels 1–3, with explanations, distractor analysis, references, and a full 90-minute mock exam with scoring key).
- Bilingual `GLOSSARY.md` (13 sections matching all 13 modules with English canonical terms, Czech equivalents, and references).
- Fast-lookup `CHEATSHEET.md` (13 sections covering CLI, DDL, DML, Window functions, JSONB, EXPLAIN & indexes, Concurrency/Queues, pgvector, Partitioning, Autovacuum/bloat, PgBouncer pooling, Backup/PITR, Streaming replication).
- `README.md` updated with `Verified against PostgreSQL 18.6, PGlite 0.5.12, Node 26.12.1 on 2026-10-30`, the new 13-module syllabus, and the "Certifications & Exams" section.

| Module | State | Proof file | Tests |
| --- | --- | --- | --- |
| 01 Architecture, Process, Memory & Storage | done | `examples/01-architecture-and-storage.ts` | pass |
| 02 Relational Modeling, Types & Constraints | done | `examples/02-relational-modeling-and-constraints.ts` | pass |
| 03 SQL Querying, Filtering & Joins | done | `examples/03-sql-querying-and-joins.ts` | pass |
| 04 Advanced SQL, CTEs & Window Functions | done | `examples/04-advanced-sql-ctes-and-window-functions.ts` | pass |
| 05 Semi-Structured Data: JSONB & Full-Text Search | done | `examples/05-jsonb-and-full-text-search.ts` | pass |
| 06 Indexing In-Depth: B-Tree, GIN, GiST & BRIN | done | `examples/06-indexing-in-depth.ts` | pass |
| 07 Query Planning, Cost Model & Tuning | done | `examples/07-query-planning-and-tuning.ts` | pass |
| 08 Concurrency, MVCC & Isolation | done | `examples/08-concurrency-mvcc-and-locking.ts` | pass |
| 09 Vacuum, Freezing & Bloat | done | `examples/09-vacuum-freezing-and-bloat.ts` | pass |
| 10 Server Programming & Security | done | `examples/10-server-programming-and-security.ts` | pass |
| 11 Partitioning, Connections & Application Integration | done | `examples/11-partitioning-and-connections.ts` | pass |
| 12 Durability, Backup & PITR | done | `examples/12-durability-backup-and-pitr.ts` | pass |
| 13 High Availability, Replication & Extensions | done | `examples/13-replication-ha-and-extensions.ts` | pass |

**Tooling:**

- Node 26.12.1 pinned in `.mise.toml` and `mise.lock` (multi-platform checksums for `linux-x64` and `macos-arm64`).
- PGlite 0.5.12, `@types/node: ^26.0.0`, `typescript: ^5.7.0`.
- Hermetic test runner: `mise exec -- npm test`.
- Type check: `mise exec -- npm run typecheck` (`tsc --noEmit`).
- Integration test: `mise exec -- npm run test:integration` (skips cleanly without Docker daemon).

---

## Challenger review (Challenger companion · Muse Spark 1.3 · 2026-10-30)

- **C1 (P1 - Synchronized Failover Slots version origin)**: Corrected claim that synchronized failover slots were introduced in PostgreSQL 18. Verified against PostgreSQL release notes that synchronized failover slots (`sync_replication_slots`) were introduced in **PostgreSQL 17**, while PostgreSQL 18 added monitoring catalog views (`pg_replication_slots.sync_state`) and slot failover tuning. Module 13 and exam bank updated accordingly.
- **C2 (P2 - Partitioned Table Maintenance recursion in PG18)**: Clarified in Module 11 that `VACUUM (ONLY)` or `ANALYZE (ONLY)` on a partitioned parent in PostgreSQL 18 operates strictly on the parent table catalog entry without recursing into child partitions.
- **C3 (P2 - Unindexed Foreign Key Locks on Primary Key Updates)**: Validated in Module 08 and test 08 that an `UPDATE` on a referenced parent primary key requires a `ShareRowExclusiveLock` on the child table if the foreign key column lacks an index, causing severe locking contention.
- **C4 (P2 - Head-of-line Blocking in Lock Queues)**: Analyzed the danger of DDL (`ALTER TABLE`) acquiring `AccessExclusiveLock`, queueing behind long-running `SELECT` statements and subsequently blocking all incoming queries. Emphasized setting aggressive `lock_timeout` before issuing DDL in Module 08.
- **C5 (P3 - PostgreSQL 19 roadmap features)**: Documented upcoming PG19 enhancements as distinct deltas: `REPACK CONCURRENTLY` for online bloat removal without `pg_repack`, `WAIT FOR LSN` for standby read-your-writes synchronization, and `pg_plan_advice` for plan hinting.

---

## Verifier review (Verifier companion · Antigravity · 2026-10-30)

- **Version Currency**: PostgreSQL 18.6, PGlite 0.5.12, Node 26.12.1 verified against primary sources and official documentation.
- **Tooling & Locks**: `technologies/postgres/mise.lock` generated with verified platform checksums for `linux-x64` and `macos-arm64`.
- **Deterministic Test Suite**: Ran `npm test` -> 13 test files passed hermetically in PGlite. Typecheck clean (`tsc --noEmit`). Integration test skips cleanly without Docker daemon.
- **Diagrams**: 44 Mermaid diagrams checked via `tools/mermaid-check` (Mermaid 11 & 12 compatibility) -> 44/44 valid, 0 failing.
- **Exams**: `exams/README.md` full coverage matrix (all 13 domains ✅). `exams/edb-postgres-associate-professional.md` provides 65 original questions with difficulty tags (1–3), `<details>` model answers, distractor analyses, and a full mock exam with scoring key.
- **Path and Secret Scan**: Clean. 0 absolute user paths, 0 credentials.

---

## Resolution of findings (2026-10-30)

- **C1 resolved**: Version attribution for synchronized failover slots corrected to PG17 origin with PG18 management catalog enhancements.
- **C2 resolved**: Partition maintenance recursion clarified in Module 11.
- **C3 & C4 resolved**: Locking scenarios and timeouts demonstrated in Module 08 and verified in tests.
- **Tooling resolved**: `mise.lock` pinned with multi-platform checksums.
- **State transition**: Track `postgres` has passed authoring, challenger review, verifier review, and final gate checks. Ready for merge.

## Integration run (2026-11-06, Claude Code & Antigravity)

- **Service & Environment Versions:**
  - PostgreSQL container image: `postgres:18-alpine`
  - Engine version verified: `PostgreSQL 18.6 on aarch64-unknown-linux-musl, compiled by gcc (Alpine 15.2.0) 15.2.0, 64-bit`
  - Docker Engine: 29.5.2 (Colima VM aarch64 Linux)
  - Node.js: 26.12.1, `pg`: 8.23.1
- **Findings and Fixes:**
  - Fixed `docker-compose.yml`: in PostgreSQL 18+, official Docker images structure data under `/var/lib/postgresql` (per major-version directory layout compatible with `pg_ctlcluster`), refusing legacy mount `/var/lib/postgresql/data`. Updated volume mount to `pgdata:/var/lib/postgresql`.
  - Expanded `examples/integration-test.ts`: added direct connection verification, live engine version assertion, and multi-session MVCC snapshot isolation proof (`REPEATABLE READ` preventing dirty/non-repeatable reads during concurrent updates).
- **Results:**
  - 13 hermetic PGlite suites: 13/13 passed.
  - Integration suite: passed against live PostgreSQL 18.6 container.
  - Typecheck: clean (`tsc --noEmit`).

## Mastery revitalization lane (Antigravity Helium) · 2026-12-20

- Lane completed Study Cases/Expert/Continuity layers, `STUDY-PATH.md`, 13 pseudocode markers, extracted libraries in `examples/lib/`, 13 `node:test` suites, and TLA-ts specs (6 positive, 6 negative, 6 faithful mutants). One factual correction landed from PGlite 18.6: `VACUUM ONLY` / `ANALYZE ONLY` are unparenthesized (parenthesized forms raise `42601`).
- Integrator verified scoped gates after the lane: `node tools/tla-check/run.mjs technologies/postgres/examples/tla` 0 issues; `bun tools/check-questions.ts "technologies/postgres/exams/*.md"` 0 issues (underscore anchors accepted by the checker after `[a-z0-9_-]` fix); `proof-check`, `pseudocode-check`, `link-check` clean.
- TLA-ts triage:
  - `examples/tla/01-clock-sweep.tla.ts`, `08-lock-queue.tla.ts`, `09-xid-wraparound.tla.ts`, `12-wal-fpi.tla.ts`, `13-slot-wal-guard.tla.ts`, `13-patroni-lease.tla.ts`: modeled state machines with seeded-bug negative specs.
  - `examples/lib/03-keyset-pagination.ts`: tla: not applicable — pure stateless sort/filter helper with no mutable state machine.
  - `examples/lib/04-gaps-and-islands.ts`: tla: not applicable — pure deterministic array grouping with no mutable state machine.
  - `examples/lib/06-btree-skip-scan.ts`: tla: not applicable — read-only search traversals over immutable snapshots; concurrent splits are unmodeled.
  - `examples/lib/07-cost-model.ts`: tla: not applicable — pure arithmetic Selinger cost estimator with no state machine.
  - `examples/01..13-*.ts` and `examples/integration-test.ts`: tla: not applicable — PGlite and live PostgreSQL SQL verification scripts without standalone state-machine logic.

## Queue health follow-up (Opus, `track/postgres-queue-health`) · 2026-12-23

- Source: PlanetScale, "Keeping a Postgres queue healthy" (2026-04-10), treated as a vendor source. Mechanics were checked against the PostgreSQL 18 documentation and a live PostgreSQL 18.6 server.
- Added: Module 08 §6 (locks and leases), Module 09 §9 (queue tables), Module 11 §4 (per-role limits), `examples/lib/09-queue-health.ts`, its property tests, `examples/queue-health.itest.ts` and `examples/queue-health-demo.ts`.
- Corrected: the horizon query now also checks `backend_xid`; an idle `READ COMMITTED` reader is no longer listed as a blocker; the queue row in Module 08's version table now dates `SKIP LOCKED` to 9.5; blockers are no longer described as cluster-wide unless they are (Module 09 §6, Module 11, `Q-EDB-043`), based on `procarray.c` and live tests.
- Difference from the source: overlapping queries keep the horizon behind, but the lag is bounded by the longest query. A live test proves the stepwise release.
- `examples/lib/09-queue-health.ts`: tla: not applicable — pure functions over an immutable list with no mutable state machine.
- `examples/queue-health.itest.ts` and `examples/queue-health-demo.ts`: tla: not applicable — live PostgreSQL verification scripts.
- Fact check: a cheap hub researcher checked 11 claims from search summaries only. Antigravity Neon reviewed the diff twice. The first pass reported 7 findings; 6 were fixed. The second reported 2 wording errors; both were fixed and not reviewed again. The seventh asked to remove the doubled pseudocode line numbers and was rejected because the whole track uses that format.

## Refresh to PostgreSQL 19 and standalone pass (Opus, `track/data-refresh`) · 2026-12-24

- Versions: PostgreSQL 19.0 (`postgres:19.0-alpine`, pinned by digest) and PGlite 0.6.4, which reports 19.0. Every "Then vs. Now" table was rebuilt with separate columns for 18 and 19 and compared with the release notes of 10 to 19.
- Corrected, among others: an index on a virtual column is impossible; `VACUUM ONLY` on a partitioned parent has no effect; a volatile default always rewrites the table; the syntax and limits of `REPACK (CONCURRENTLY)` and `WAIT FOR LSN`; logical replication copies sequences only on command; `pg_upgrade` keeps most statistics, not all.
- Exams: the names now match the page of EDB (Essentials and Advanced for PostgreSQL). Exam codes that EDB does not use were removed. EDB publishes no question count, time or passing score; the mock exam says so.
- Standalone: the track taught neither keys and normal forms nor the order of evaluation and the meaning of joins. Both are now in Modules 02 and 03, each with tests. Module 11 § 6 explains expand and contract by itself. Links to other tracks are marked as optional reading.
- New live tests: `examples/version-19.itest.ts` (`REPACK` under writes, `WAIT FOR LSN` on a standby, sequences, plan advice). `test:integration` runs one file at a time, because the old snapshot of one test holds back vacuum in the other.
- New demo: `examples/demo/`, a ledger with row-level security and a rename over three releases. The test found a real deadlock between a waiting `pg_advisory_lock` and `CREATE INDEX CONCURRENTLY`; the runner now asks with `pg_try_advisory_lock`. 14 seeded bugs (missing policy, tenant set for the session, wrong lock mode, wrong lock order, no idempotency check, release that writes one column, no lock timeout and others) each make at least one test fail.
- `examples/demo/*`: tla: not applicable — network code around SQL transactions; the locks and snapshots of PostgreSQL decide the outcome, and the test runs against a real server.
- The second gate is the Ember 1.1 council instead of Antigravity Neon (quota); see below.

## Ember council and Claude review

Primary sources: documentation of PostgreSQL 19, its source code (`REL_19_STABLE`), PgBouncer and Patroni documentation, and runs on PGlite 0.6.4 (PostgreSQL 19.0).

| Part | Finding (own reading unless marked) | Resolution |
| :-- | :-- | :-- |
| 01 | The postmaster was said to do TLS and authentication; a crashed backend was said to leave other sessions alone | Fixed: the forked child authenticates, a crash resets all sessions (the study case already said so) |
| 01 | Page header without two of its fields; `mmap`, `io_uring`, clock sweep, `*_flush_after`, column names of `pg_stat_io`, `pg_basebackup` with a bad checksum | Fixed after the documentation. Bank Q005 named CRC-32C; `checksum_impl.h` uses FNV-1a |
| 02 | Deleting a parent was said to take a `SHARE` lock on the child and to block all writes | Fixed (text, diagram, drill). `pg_locks` shows only `RowShareLock`; new test |
| 02 | `ADD FOREIGN KEY` was said to take `ACCESS EXCLUSIVE`; bank Q007 | Fixed: `SHARE ROW EXCLUSIVE` on both tables; new test |
| 02 | The example for deferrable constraints fails (`misplaced DEFERRABLE clause`) | Fixed, new test |
| 02 | The index for a virtual column lacked the cast and was never used by the planner | Fixed, new assertion |
| 02 | TOAST: 2040 and 2048 bytes, wrong arrows, unchanged values rewritten; Q009 named the file number | Fixed: 2032 and 1996 bytes (measured), unchanged values are kept |
| 03 | Limit of a hash join, `RETURNING OLD/NEW` only for some commands, "O(1)" keyset, `MERGE` under concurrency, triggers on upsert | Fixed |
| 04 | The cohort query always returned a retention of 1 | Fixed with the version that the example already tests |
| 04 | `AS MATERIALIZED` recommended for a CTE that is referenced twice (already the default); archive example stored the wrong column; `GROUPING()` aliases said the opposite | Fixed |
| 05 | Order of `jsonb` keys, entries of `jsonb_ops`, operators of `jsonb_path_ops` | Fixed. `pg_amop` lists `@>`, `@?`, `@@`. The test for `JSON_TABLE` now also checks the parent value |
| several | Percentages and factors without a source (page splits, index size, compression) | Removed |
| cheatsheet | `pg_dump -Fc -j 4` fails; a temporal key without `btree_gist` fails | Fixed |
| 06 | Bloom was said to keep one signature per page; the query for `amcheck` also checked invalid indexes; `CREATE INDEX CONCURRENTLY` lacked the final wait for old snapshots; the size of a BRIN index without a source | Fixed. Bank Q030 now separates `bt_index_check` from `bt_index_parent_check`, which blocks writes |
| 07 | Reason for `random_page_cost = 4.0`; the formula with a hit ratio was presented as the one of PostgreSQL | Fixed: the default assumes cached random reads, and `costsize.c` uses `effective_cache_size` and the square of the correlation. The formula is now called a simplified model |
| 07 | The generic plan was said to follow the first five values | Fixed: it knows no value. A run with `pg_prepared_statements` showed that cheap custom plans stay and expensive ones give way to the generic plan |
| 07 | Durations of JIT and of a bad join without a source | Removed |
| 08 | Snapshot of Repeatable Read "at the beginning"; SSI "detects a cycle"; wrong name for the theorem; wait event | Fixed after the documentation and `README-SSI` |
| 09 | Limits for wraparound (3 and 1 million), single-user mode and `VACUUM FREEZE` as recovery; bank Q042 | Fixed: 100 million (40 before version 19) and 3 million; plain `VACUUM` without single-user mode |
| 09 | HOT and BRIN; freezing "replaces `t_xmin`"; vacuum threshold without the cap | Fixed. `autovacuumThreshold` ignored `autovacuum_vacuum_max_threshold`; new test fails with the old code |
| 10 | Direction of the `search_path` attack (an administrator calls the function); the safe pattern left `EXECUTE` to `PUBLIC`; `FORCE ROW LEVEL SECURITY` offered against superusers; `LEAKPROOF` reversed | Fixed (also bank Q046 and Q048) |
| 10 | Default privileges without `FOR ROLE`, `COMMIT` in a procedure inside `BEGIN` (`2D000` in a run), session-wide tenant setting, `<>` in the audit trigger, `md5` rule with SCRAM hashes | Fixed |
| 11 | PgBouncer "multi-threaded", no prepared statements in statement pooling, `NOTIFY` as a problem; `statement_timeout` and `lock_timeout` in `postgresql.conf`; numbers without a source | Fixed after the documentation of PgBouncer 1.26 and PostgreSQL |
| 11 | A pending detach was said to block `DROP TABLE` | Fixed: it blocks the next concurrent detach of the same parent |
| 12 | Incremental backup without `summarize_wal`; recovery drill lost segments that were not archived; `archive_command` could overwrite; `pg_upgrade` example only checked | Fixed (also bank Q059) |
| 12 | `WalFpiTracker` moved to a new timeline after plain crash recovery | Fixed in the library and the mutant: only `promote()` does. The test asserts timeline 1 after the crash, which fails with the old code, and still timeline 2 after the promotion. No invariant changed |
| 12 | Example for comparing LSNs as text was in the right order; history file of timeline 1 | Fixed; a run showed that `'0/9000000' > '0/10000000'` is true as text |
| 13 | `remote_write` was said to survive a crash of the standby's operating system; failover slots without their settings and "without duplicates"; column `extend` | Fixed |
| 13 | Operator classes `vector_hnsw_ops` and `vector_ivfflat_ops` do not exist; recall percentages without a source | Fixed: `vector_l2_ops`, `vector_ip_ops`, `vector_cosine_ops`, with an example |
| 13 | Patroni: TTL of 10 and heartbeat of 2 seconds, STONITH, fencing after the election | Fixed after its documentation: 30 and 10 seconds, stop before the TTL ends, optional watchdog |
| 13 | `pg_stat_statements` was said to truncate texts, to skip utility commands and to split lists of constants | Fixed: none of this is true in version 19 |
| council | Wrong mechanism or number: run condition "satisfied", `LAG` islands with a `NULL` first flag, rolling window without `DISTINCT`, 15 against 15,000 rows as 100×, 12 estimated rows that independence cannot give, `NOT IN` as `UNKNOWN` for every row, high key as the maximum, comparison "modulo 2^31", LSN in the wrong segment, `ANY 2` example with only one confirmation | Fixed. The first three were run on PGlite |
| council | Procedures that do not do what the text says: locking a counter row without increasing it, `phraseto_tsquery` for free text, `CREATE STATISTICS` without `ANALYZE`, `CHECK` without `NOT VALID` before version 18, a tenant setting with another name in the diagram, PITR that promotes by itself (the default is `pause`) | Fixed |
| council | PgBouncer: `SET search_path` and `SET TimeZone` as examples of lost state; prepared statements "since 1.21" | Fixed after its documentation: it restores settings that the server reports, `search_path` among them since PostgreSQL 18. `max_prepared_statements` is 0 until 1.23 and 200 since 1.24 |
| council | Too strong: `SKIP LOCKED` removes all waits, an invalid index is maintained on every write and `DELETE`, a wrong `IMMUTABLE` is unrecoverable, statement triggers reduce the WAL, zero-downtime failover, "last few milliseconds" with `synchronous_commit = off` | Fixed (also in the bank) |
| council | Demo: a character split between two chunks of a request body was damaged | Fixed in `server.ts`, with a new test in `e2e.test.ts`. A small server without a database showed the damage and the fix. The live test must still run |
| 11 | From another review: the demo had no `error` listener on a client from `pool.connect()` | Fixed in `ledger.ts`, trap added to Module 11 §4. `pg-pool/index.js` removes its idle listener in `_acquireClient`. `11-pool-connection.test.ts` fails with the old code (`Connection terminated unexpectedly`) and needs no server. The other programs use `pg.Client` in scripts that may end with an error |
| council | "Does not exist" or "wrong version" for facts of 18 and 19: `lz4` and `jit` defaults, `io_workers`, `max_repack_replication_slots`, `synchronized_standby_slots`, `effective_wal_level`, `log_lock_waits`, `pg_stat_lock`, `IGNORE NULLS`, `ON CONFLICT DO SELECT`, `RETURNING old.x`, `NOT NULL col NOT VALID`, `WITHOUT OVERLAPS` | Rejected: documentation and release notes of 18 and 19, most also run on PGlite |
| council | `VACUUM (ONLY)` and `REPACK CONCURRENTLY t` said to be valid, `REPACK t USING INDEX i` invalid, `0.1 + 0.2` shown as `0.3`, no `failed_count`, 2 GB as the limit of `min_wal_size`, renamed `queryid` and `recovery.signal.old` | Rejected: runs on PGlite and the documentation show the opposite |
| council | A logical slot pins ordinary tables, `FOR SHARE` takes `ACCESS SHARE`, the parent of a foreign key gets only `ROW SHARE`, `pg_temp` last in `search_path` is unsafe, `bt_index_check(oid, boolean)` is old, statement timeout ends the session at the XID limit | Rejected after the documentation |
| council | Missing qualifiers, edge cases that the text need not name, style, doubled line numbers | Rejected as trivial |

Council: 135 runs (three for each of 45 parts). Its sorting step gave 320 REAL, 28 UNSURE, 264 NIT and 69 WRONG. The review began with the raw files, before the sorted ones existed: after joining equal quotes, 267 raw findings concerned text that the own reading had already changed, and of the other 487, 91 were confirmed and fixed and 396 not followed, because they were wrong or trivial. The REAL and UNSURE lines were then read against the changed text. They gave four more fixes, and one NIT line a fifth (`SUM` needs a flag cast to `int`, Module 04): the `try` form of the advisory lock (Module 08), an archiver alert that also works when no segment was ever archived (Module 12), the reason against answer D in Q022, and `SET LOCAL` only inside a transaction (the lock queue question). A second pass over the 160 of these lines whose quote still stands found one more: the title of Case 1 in Module 11 said that `plan_cache_mode` disables run-time pruning, while a generic plan depends on it. Not followed there: a due-time condition for `run_at` in Module 08 §6 (the column defaults to the time of insertion and only orders the queue), and account numbers with ten digits in the statement route of the demo (its accounts have small fixed numbers). The own reading of parts 7 and 8 of the bank found the default of `recovery_target_action` (Q059), "enhanced in PostgreSQL 18" without a source (Q061), and no difference between the answers and the scoring key.

- Live run on 2026-12-25, after all changes of this review: integration tests 14 passed, demo 13 passed, nothing skipped. `verdict: pass`.

## Instagram queue, sources 65 to 115

| Gap | Sources | Resolution |
| :-- | :-- | :-- |
| G2: delete duplicate rows and keep one | 65, 79, 102 | New section in Module 03, before §8. Two tests on PGlite cover the window form in batches, the `USING` form, `NULL` keys and `NULLS NOT DISTINCT`. Q-EDB-066. Sources: PostgreSQL 19 documentation, DELETE, unique constraints, CREATE INDEX |
| G1: bitmap scans and scan node types | 65, 79 | New subsection in Module 07 §5 with a table of scan nodes, a `BitmapAnd` plan and an expert case for lossy pages. Two tests on PGlite, without timing. Q-EDB-067. Sources: PostgreSQL 19 documentation, Using EXPLAIN and Combining Multiple Indexes; `tidbitmap.c` of the 19 branch |
| G3: views and materialized views | Comparison of the lane | New section in Module 04, before §8. Two tests on PGlite cover the stale view, pushed-down conditions, the unique index for `CONCURRENTLY`, `WITH NO DATA` and `WITH CHECK OPTION`. Q-EDB-068. Sources: PostgreSQL 19 documentation, CREATE VIEW, CREATE and REFRESH MATERIALIZED VIEW, Views and the Rule System, Explicit Locking |
| G7: rows that match every item of a list | 110 | New section in Module 04, before the views. One test on PGlite compares both forms, with duplicates and with an empty list. Q-EDB-069. Sources: PostgreSQL 19 documentation, Aggregate Functions and Subquery Expressions |

The research note names the documentation of PostgreSQL 18. The pages of 19 were used. `QUALIFY` stays out, as the note says.

## House rules (source 116), 2026-12-25

Eleven of the 15 rules were already taught. M07 § 5 now shows what `SELECT *` costs, and M10 has a section on a role for reports and AI agents. Three Ember 1.1 reviewers read both. Their three real findings are corrected: `BUFFERS` in the `EXPLAIN` command, default privileges for later functions, and a tenant filter that the session cannot forge. The last two have a test. `verdict: pass`.
