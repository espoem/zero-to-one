# MongoDB exam coverage

MongoDB offers four exams under the name MongoDB Certified. This track prepares for two of them.

| Exam | Format | Version | Status | Bank |
| --- | --- | --- | --- | --- |
| [Associate Developer](https://learn.mongodb.com/pages/mongodb-associate-developer-exam) | 53 questions, 75 minutes, 150 US dollars, with one programming language of your choice | Not stated in public | Active | [associate-developer.md](associate-developer.md) |
| [Associate Database Administrator](https://learn.mongodb.com/pages/mongodb-associate-dba-exam) | 66 questions, 90 minutes, 150 US dollars | Not stated in public | Active | [associate-dba.md](associate-dba.md) |

Checked on 2026-12-24. The passing score is not public. The study guides with topics and weights need a free account at MongoDB University, so the domains and weights below are **our own**. Before you book an exam, sign in and compare them with the current guide.

**Not covered:** Associate Atlas Administrator, because it is about the pages and settings of the cloud service, and Associate Data Modeler. [Module 03](../modules/03-data-modeling.md) is a good base for the second one, but this track has no questions for it.

> [!IMPORTANT]
> **Exam delta.** The public pages do not name the version of the server. An exam can be older than 9.0. The version history in [Module 13](../modules/13-operations-backup-and-versions.md#version-history) shows what is new. Be careful with these: `$rankFusion` (8.0), `$scoreFusion` (8.3), `validationLevel: 'constraint'` (9.0), search in parts of encrypted texts (9.0).

## Associate Developer (question IDs `Q-MDEV`)

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| Documents and types | 11 % | 7 | [01](../modules/01-document-model-bson-and-first-server.md) | ✅ |
| Reading and writing | 11 % | 7 | [02](../modules/02-reading-and-writing.md) | ✅ |
| Data modeling | 11 % | 7 | [03](../modules/03-data-modeling.md) | ✅ |
| Indexes and plans | 22 % | 14 | [04](../modules/04-indexes.md), [05](../modules/05-query-plans-and-performance.md) | ✅ |
| Aggregation | 11 % | 7 | [06](../modules/06-aggregation.md) | ✅ |
| Transactions and drivers | 11 % | 7 | [07](../modules/07-transactions-and-guarantees.md) | ✅ |
| Change streams and search | 23 % | 15 | [10](../modules/10-change-streams-and-time-series.md), [11](../modules/11-search-and-vector-search.md) | ✅ |

## Associate Database Administrator (question IDs `Q-MDBA`)

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| Server and storage | 12 % | 8 | [01](../modules/01-document-model-bson-and-first-server.md) | ✅ |
| Indexes and performance | 23 % | 15 | [04](../modules/04-indexes.md), [05](../modules/05-query-plans-and-performance.md) | ✅ |
| Guarantees and replication | 24 % | 16 | [07](../modules/07-transactions-and-guarantees.md), [08](../modules/08-replication.md) | ✅ |
| Sharding | 14 % | 9 | [09](../modules/09-sharding.md) | ✅ |
| Security | 14 % | 9 | [12](../modules/12-security-and-encryption.md) | ✅ |
| Operations and backup | 14 % | 9 | [13](../modules/13-operations-backup-and-versions.md) | ✅ |

Rounded weights can add up to 99 % or 101 %.

## Practical tasks

The exams have only questions with answers to choose. In the work after them you need your hands. Do these tasks without looking, then compare.

| Task | Compare with |
| --- | --- |
| Design the documents of a shop with variants, and give a reason for each embedded part | [The demo](../examples/demo/README.md) |
| Write an index for a filter, a sort and a range, and prove with `explain` that nothing is sorted in memory | [Module 04](../modules/04-indexes.md) |
| Stop the primary while a program writes, and show that no confirmed order is missing | [Module 08](../modules/08-replication.md) |
| Delete a collection, and bring it back to the moment before | [Module 13](../modules/13-operations-backup-and-versions.md#2-back-to-the-moment-before-the-mistake) |
| Create a user that can read orders without the card number | [Module 12](../modules/12-security-and-encryption.md#3-what-it-may-do) |
