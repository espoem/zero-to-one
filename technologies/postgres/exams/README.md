# PostgreSQL Certification & Exam Coverage Matrix

This directory contains the certification preparation question bank, exam domain mapping, and full mock examination. The EDB exams cover PostgreSQL 18, this track teaches 19; section 3 lists the differences.

---

## 1. Targeted Certifications & Industry Standards

PostgreSQL is an open-source project without a single vendor-neutral foundation certification. Professional certification and hiring evaluation are anchored in:

1. **EDB Essentials for PostgreSQL** and **EDB Advanced for PostgreSQL**:
   - **Vendor**: EnterpriseDB (EDB)
   - **Official Exam Guide**: [EDB certification exam catalog](https://www.enterprisedb.com/training/certification-exams), checked on 2026-12-24
   - **Status and versions**: active. Essentials is offered for versions 18, 16 and 14, Advanced for 18 and 16. No exam covers PostgreSQL 19 yet.
   - **Format**: the public catalog states neither an exam code nor the number of questions, the time limit or the passing score. The values in the mock exam are the choice of this track.
2. **Database Reliability Engineer / PostgreSQL DBA Technical Interview Loop**:
   - Anchored in CMU 15-445/645 (Database Systems), Kleppmann's _Designing Data-Intensive Applications_ (DDIA), and production post-mortems from high-throughput deployments.

---

## 2. Exam Domain Coverage Matrix

_(Note: EnterpriseDB does not publish official percentage weights for each domain; the weights below represent normalized track allocations totaling 100% across the 65-question syllabus.)_

| Domain # | Domain / Objective | Weight | Primary Module | Executable Proof | Status |
| :-: | :-- | :-: | :-- | :-- | :-: |
| **01** | Architecture, Process Engine & Shared Memory | 7% | [01-architecture-process-memory-and-storage.md](../modules/01-architecture-process-memory-and-storage.md) | [01-architecture-and-storage.ts](../examples/01-architecture-and-storage.ts) | ✅ Full |
| **02** | Relational Modeling, Types, TOAST & Constraints | 8% | [02-relational-modeling-types-and-constraints.md](../modules/02-relational-modeling-types-and-constraints.md) | [02-relational-modeling-and-constraints.ts](../examples/02-relational-modeling-and-constraints.ts) | ✅ Full |
| **03** | SQL Querying, Joins, 3VL & Mutations | 8% | [03-sql-querying-filtering-and-joins.md](../modules/03-sql-querying-filtering-and-joins.md) | [03-sql-querying-and-joins.ts](../examples/03-sql-querying-and-joins.ts) | ✅ Full |
| **04** | Advanced SQL, CTEs, Window Functions & Analytics | 7% | [04-advanced-sql-ctes-and-window-functions.md](../modules/04-advanced-sql-ctes-and-window-functions.md) | [04-advanced-sql-ctes-and-window-functions.ts](../examples/04-advanced-sql-ctes-and-window-functions.ts) | ✅ Full |
| **05** | Semi-Structured Data, JSONB & Full-Text Search | 7% | [05-json-jsonb-and-full-text-search.md](../modules/05-json-jsonb-and-full-text-search.md) | [05-jsonb-and-full-text-search.ts](../examples/05-jsonb-and-full-text-search.ts) | ✅ Full |
| **06** | Indexing Strategies, Access Methods & Storage | 8% | [06-indexing-in-depth.md](../modules/06-indexing-in-depth.md) | [06-indexing-in-depth.ts](../examples/06-indexing-in-depth.ts) | ✅ Full |
| **07** | Query Optimization, Cost Model, EXPLAIN & Tuning | 8% | [07-query-planning-cost-model-and-tuning.md](../modules/07-query-planning-cost-model-and-tuning.md) | [07-query-planning-and-tuning.ts](../examples/07-query-planning-and-tuning.ts) | ✅ Full |
| **08** | Concurrency Control, MVCC Internals & Locking | 8% | [08-concurrency-mvcc-and-isolation.md](../modules/08-concurrency-mvcc-and-isolation.md) | [08-concurrency-mvcc-and-locking.ts](../examples/08-concurrency-mvcc-and-locking.ts) | ✅ Full |
| **09** | Vacuum Internals, Freezing & Bloat Mitigation | 8% | [09-vacuum-freezing-and-bloat.md](../modules/09-vacuum-freezing-and-bloat.md) | [09-vacuum-freezing-and-bloat.ts](../examples/09-vacuum-freezing-and-bloat.ts) | ✅ Full |
| **10** | Server Programming, RBAC & Security Architecture | 7% | [10-server-programming-and-security.md](../modules/10-server-programming-and-security.md) | [10-server-programming-and-security.ts](../examples/10-server-programming-and-security.ts) | ✅ Full |
| **11** | Partitioning, Connection Architecture & Pooling | 8% | [11-partitioning-connections-and-application-integration.md](../modules/11-partitioning-connections-and-application-integration.md) | [11-partitioning-and-connections.ts](../examples/11-partitioning-and-connections.ts) | ✅ Full |
| **12** | Durability, WAL, Backup & PITR | 8% | [12-durability-backup-and-pitr.md](../modules/12-durability-backup-and-pitr.md) | [12-durability-backup-and-pitr.ts](../examples/12-durability-backup-and-pitr.ts) | ✅ Full |
| **13** | High Availability, Replication, Extensions & Telemetry | 8% | [13-high-availability-replication-and-extensions.md](../modules/13-high-availability-replication-and-extensions.md) | [13-replication-ha-and-extensions.ts](../examples/13-replication-ha-and-extensions.ts) | ✅ Full |

---

## 3. Exam Deltas & Version Callouts

### PostgreSQL 17 vs. PostgreSQL 18 Exam Deltas

- **Synchronized Failover Slots**: Older study guides often mislabel synchronized failover slots as a PostgreSQL 18 feature. **Failover slots and `sync_replication_slots` arrived in PostgreSQL 17**. PostgreSQL 19 adds statistics on skipped synchronizations.
- **UUID Generation**: `gen_random_uuid()` (version 4) is in core since 13. PostgreSQL 18 adds `uuidv7()` from RFC 9562 and the alias `uuidv4()`.
- **Generated Columns**: PostgreSQL $\le$ 17 supported only `STORED` generated columns. PostgreSQL 18 adds `VIRTUAL` generated columns.
- **Data Checksums**: PostgreSQL 18 enables cluster data block checksums by default in `initdb`.
- **Authentication**: PostgreSQL 18 officially deprecates MD5 password hashing and warns when such a password is set. It also adds the `oauth` method, which needs a validator module on the server.
- **Upgrades**: `pg_upgrade` keeps most optimizer statistics; extended statistics must be collected again.

### Exam Delta: What a Version 18 Exam Expects and What Version 19 Does

| Topic | Expected answer for 18 | PostgreSQL 19 | Module |
| :-- | :-- | :-- | :-- |
| Rebuilding a bloated table | `VACUUM FULL` or `CLUSTER`, both block the table; `pg_repack` as an extension | `REPACK`, and `REPACK (CONCURRENTLY)` with a short lock at the end | [09](../modules/09-vacuum-freezing-and-bloat.md#7-postgresql-18--19-maintenance-evolution) |
| Reading your own writes on a standby | `remote_apply`, or polling the replay position | `WAIT FOR LSN` | [13](../modules/13-high-availability-replication-and-extensions.md#reading-your-own-writes-from-a-standby-wait-for-lsn) |
| Holding a plan | Extension `pg_hint_plan` | `pg_plan_advice`, `pg_stash_advice` | [07](../modules/07-query-planning-cost-model-and-tuning.md#8-plan-advice-in-postgresql-19) |
| `jit` | `on` | `off` | [07](../modules/07-query-planning-cost-model-and-tuning.md#7-just-in-time-jit-compilation-benefits--oltp-hazard) |
| `default_toast_compression` | `pglz` | `lz4` | [02](../modules/02-relational-modeling-types-and-constraints.md#3-toast-physical-storage--compression-strategies) |
| `log_lock_waits` | `off` | `on` | [08](../modules/08-concurrency-mvcc-and-isolation.md#8-then-vs-now-concurrency--locking) |
| `max_locks_per_transaction` | 64 | 128, counted differently | [12](../modules/12-durability-backup-and-pitr.md#before-an-upgrade-to-postgresql-19) |
| I/O workers | `io_workers` | `io_min_workers`, `io_max_workers` | [01](../modules/01-architecture-process-memory-and-storage.md#6-postgresql-18--19-io-evolution) |
| Sequences in logical replication | Not replicated | Copied on command (`REFRESH SEQUENCES`) | [13](../modules/13-high-availability-replication-and-extensions.md#changes-in-postgresql-19) |

---

## 4. Question Bank Navigation

The complete preparation question bank, categorized by domain and difficulty (1–3), is available in:

- [edb-postgres-associate-professional.md](./edb-postgres-associate-professional.md) — 65 rigorous examination questions with detailed explanations, distractor analysis, and a full mock exam.
