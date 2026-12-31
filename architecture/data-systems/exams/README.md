# Data Systems Architecture: Academic & Technical Interview Coverage Matrix

This directory contains the examination and technical interview preparation question bank, curriculum domain mapping, and a full mock examination for foundational data systems architecture and storage engine engineering.

---

## 1. Targeted Examinations & Industry Standards

Data systems architecture is a vendor-neutral computer systems discipline. There is no single proprietary certification that encapsulates foundational storage engine internals, formal transaction theory, and distributed consistency. Evaluation in this field is anchored in two industry standards:

1. **Academic Computer Science Rigor (CMU 15-445/645 & MIT 6.5840)**:
   - **Institutions**: Carnegie Mellon University (_Database Systems_ & _Advanced Database Systems_) and MIT (_Distributed Systems_).
   - **Foundational Texts**: Kleppmann's _Designing Data-Intensive Applications_ (DDIA), Hellerstein, Stonebraker & Hamilton's _Readings in Database Systems_ (Red Book 5th ed.), and Ramakrishnan & Gehrke's _Database Management Systems_.
   - **Target Competency**: Deep operational and mathematical mechanics of data models, access methods, buffer pools, ARIES recovery, concurrency control anomaly hierarchies (Berenson / Adya), and distributed consensus.
2. **Staff / Principal Storage & Distributed Systems Technical Interview Loop**:
   - **Format**: Staff/Principal engineering loops across tier-1 infrastructure providers (AWS DynamoDB/Aurora, Google Cloud Spanner/Bigtable, Meta, Databricks, Snowflake, CockroachDB).
   - **Structure**: Rigorous architectural deep-dives, anomaly counterexamples, quantitative storage sizing, concurrency analysis, and live hands-on algorithmic implementations (e.g. B+Tree splits, mini-LSM compaction, MVCC snapshot visibility, consistent hashing).

---

## 2. Exam & Interview Domain Coverage Matrix

| Domain # | Domain / Objective | Weight | Primary Module | Executable Proof | Status |
| :-: | :-- | :-: | :-- | :-- | :-: |
| **01** | Data Models, Relational Algebra & Schema Design | 8% | [01-data-models-and-query-languages.md](../modules/01-data-models-and-query-languages.md) | [normal-forms.test.ts](../examples/normal-forms.test.ts), algebraic equivalence (Codd 1970) | ✅ Full |
| **02** | Storage Engines: Slotted Pages, B-Trees & LSM-Trees | 9% | [02-storage-engines-b-trees-and-lsm.md](../modules/02-storage-engines-b-trees-and-lsm.md) | [slotted-page.test.ts](../examples/slotted-page.test.ts), [bplus-tree.test.ts](../examples/bplus-tree.test.ts), [mini-lsm.test.ts](../examples/mini-lsm.test.ts) | ✅ Full |
| **03** | Indexing Theory, Inverted Indexes & Vector ANN | 8% | [03-indexing-theory-and-vector-search.md](../modules/03-indexing-theory-and-vector-search.md) | [vector-ann-hnsw.test.ts](../examples/vector-ann-hnsw.test.ts) | ✅ Full |
| **04** | Buffer Management, OS Paging & Direct I/O | 8% | [04-buffer-management-and-operating-system-io.md](../modules/04-buffer-management-and-operating-system-io.md) | [buffer-pool.test.ts](../examples/buffer-pool.test.ts) | ✅ Full |
| **05** | Transactions, ACID & Isolation Anomaly Hierarchy | 9% | [05-transactions-acid-and-isolation-levels.md](../modules/05-transactions-acid-and-isolation-levels.md) | [mvcc-transaction-manager.test.ts](../examples/mvcc-transaction-manager.test.ts) | ✅ Full |
| **06** | Durability, Write-Ahead Logging & ARIES Crash Recovery | 8% | [06-durability-wal-and-crash-recovery.md](../modules/06-durability-wal-and-crash-recovery.md) | [aries-wal-recovery.test.ts](../examples/aries-wal-recovery.test.ts) | ✅ Full |
| **07** | Replication Mechanics, Consistency & Quorums | 8% | [07-replication-mechanics-and-consensus.md](../modules/07-replication-mechanics-and-consensus.md) | [replication-quorum.test.ts](../examples/replication-quorum.test.ts) | ✅ Full |
| **08** | Partitioning, Consistent Hashing & Routing | 7% | [08-partitioning-sharding-and-routing.md](../modules/08-partitioning-sharding-and-routing.md) | [consistent-hashing.test.ts](../examples/consistent-hashing.test.ts) | ✅ Full |
| **09** | Caching Theory, Cache Stampedes & Invalidation | 8% | [09-caching-theory-and-consistency.md](../modules/09-caching-theory-and-consistency.md) | [cache-xfetch.test.ts](../examples/cache-xfetch.test.ts) | ✅ Full |
| **10** | Encoding, Binary Serialization & Schema Evolution | 7% | [10-encoding-serialization-and-schema-evolution.md](../modules/10-encoding-serialization-and-schema-evolution.md) | [schema-evolution.test.ts](../examples/schema-evolution.test.ts) | ✅ Full |
| **11** | Stream Processing, Event Logs & Compaction | 7% | [11-stream-processing-and-event-logs.md](../modules/11-stream-processing-and-event-logs.md) | [stream-table-duality.test.ts](../examples/stream-table-duality.test.ts) | ✅ Full |
| **12** | Architectural Decision Matrix, CAP/PACELC & Polyglot | 7% | [12-architectural-decision-matrix-and-polyglot-persistence.md](../modules/12-architectural-decision-matrix-and-polyglot-persistence.md) | All Examples (01–12) | ✅ Full |
| **13** | Analytical Modelling, Table Formats, Data Contracts, dbt & Pipeline Runs | 6% | [13-analytical-modelling-table-formats-and-dbt.md](../modules/13-analytical-modelling-table-formats-and-dbt.md) | [dimension-history.test.ts](../examples/dimension-history.test.ts), [table-format-commit.test.ts](../examples/table-format-commit.test.ts), [partition-pipeline.test.ts](../examples/partition-pipeline.test.ts), [test_project.py](../examples/dbt/test_project.py), [test_table_formats.py](../examples/table-formats/test_table_formats.py) | ✅ Full |

---

## 3. Question Bank Navigation

The complete preparation question bank, categorized by domain and difficulty (1–3), is available in:

- [interview.md](./interview.md) — 60+ rigorous questions spanning single-choice, multiple-select, scenario analysis, ordering, and hands-on algorithmic tasks, complete with comprehensive explanations, distractor analysis, cross-module citations, and a 60-minute mock examination with scoring key.
