# Valkey exam coverage

**There is no certification for Valkey.** On 2026-12-24 neither the project's website nor the certification catalogue of the Linux Foundation listed one. The recognised substitute is the technical interview, so this track prepares for that.

| Target | Format | Version |
| --- | --- | --- |
| Technical interview for backend and platform work | A talk of 45 to 60 minutes: explain a mechanism, find the cause of a failure, design a small system | The company's own version. Ask for it, because 7.2 and 9.2 differ a lot |

Interviews have no official domains, weights or passing score. The equal weights below are our own choice: one domain for each module. The mock interview has 36 questions in 45 minutes, and its scale is also our own.

## Coverage matrix

Questions, mock interview and scoring key: [interview.md](interview.md).

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| Model and protocol | 8 % | 5 | [01](../modules/01-model-protocol-and-first-server.md) | ✅ |
| Data types | 8 % | 5 | [02](../modules/02-data-types-and-encodings.md) | ✅ |
| Memory | 8 % | 5 | [03](../modules/03-expiry-eviction-and-memory.md) | ✅ |
| Caching | 8 % | 5 | [04](../modules/04-caching.md) | ✅ |
| Transactions and scripts | 8 % | 5 | [05](../modules/05-transactions-scripts-and-functions.md) | ✅ |
| Messaging | 8 % | 5 | [06](../modules/06-pubsub-streams-and-queues.md) | ✅ |
| Coordination | 8 % | 5 | [07](../modules/07-locks-rate-limits-and-idempotency.md) | ✅ |
| Search and probabilistic types | 8 % | 5 | [08](../modules/08-json-bloom-filters-and-search.md) | ✅ |
| Persistence | 8 % | 5 | [09](../modules/09-persistence-and-snapshots.md) | ✅ |
| Replication | 8 % | 5 | [10](../modules/10-replication-and-sentinel.md) | ✅ |
| Cluster | 8 % | 5 | [11](../modules/11-cluster.md) | ✅ |
| Operations and security | 8 % | 5 | [12](../modules/12-operations-security-and-migration.md) | ✅ |

The rounded weights add up to 96 %.

## Design tasks

Interviews often end with a small design. Each of these has a worked answer in the track. Think for ten minutes first, then compare.

| Task | Answer |
| --- | --- |
| Sell 50 pieces to thousands of customers at the same moment | [The demo](../examples/demo/README.md) |
| Limit each customer to five requests per second over several servers | [Module 07](../modules/07-locks-rate-limits-and-idempotency.md) |
| Keep a page quick when its cache entry disappears under load | [Module 04](../modules/04-caching.md) |
| Hand out jobs to workers that may die | [Module 06](../modules/06-pubsub-streams-and-queues.md) |

## If the company uses Redis

Everything up to version 7.2 is the same. After that both projects went their own ways: commands with equal names can have other arguments. The [compatibility section in Module 01](../modules/01-model-protocol-and-first-server.md) shows how to tell them apart. The commercial exam of Redis Ltd. is about its own product and is not covered here.
