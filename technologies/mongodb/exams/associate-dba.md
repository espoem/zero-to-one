# MongoDB Associate Database Administrator: Question Bank (`associate-dba`)

66 original questions. They follow the public description of the exam, the official documentation and tests against a running server. MongoDB shows its list of topics and their weights only after a sign-in, so the domains and weights below are our own.

- **Question types:** `single` (one correct answer), `multi` (choose all that apply), `scenario` (a situation from production), `ordering` (put steps in order).
- **Difficulty:** 1 = you use it, 2 = you run it in production, 3 = you know why it behaves like this.

## Domains

| #   | Domain                     | Weight | Questions | Status |
| --- | -------------------------- | ------ | --------- | ------ |
| D1  | Server and storage         | 12%    | 8         | ✅     |
| D2  | Indexes and performance    | 23%    | 15        | ✅     |
| D3  | Guarantees and replication | 24%    | 16        | ✅     |
| D4  | Sharding                   | 14%    | 9         | ✅     |
| D5  | Security                   | 14%    | 9         | ✅     |
| D6  | Operations and backup      | 14%    | 9         | ✅     |
|     | **Total**                  | 100%   | **66**    |        |

---

## D1 · Server and storage

### Q-MDBA-001 · Server and storage · difficulty 1 · single

What is the maximum size of one document?

- A) 16 MiB
- B) There is no limit
- C) 1 MiB
- D) 64 MiB

<details><summary>Answer</summary>

**A.** A BSON document can have at most 16 MiB. Larger files need GridFS or a file store.

- Why not B: The server refuses larger documents.
- Why not C: The limit is higher.
- Why not D: The limit is lower.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#2-the-model), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-002 · Server and storage · difficulty 2 · scenario

Three `mongod` processes run on one machine with 16 GB and default settings. The machine runs out of memory. What is the first correction?

- A) Turn off compression
- B) Turn off the journal
- C) Shorten the time between checkpoints
- D) Set a smaller WiredTiger cache for each process

<details><summary>Answer</summary>

**D.** Each process takes about half of (RAM − 1 GB) by default. Three of them ask for more than the machine has.

- Why not A: Without compression the files grow and the file cache holds less.
- Why not B: The journal protects the data and is not the cause.
- Why not C: Checkpoints do not set the size of the cache.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#7-what-happens-inside-the-server), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-003 · Server and storage · difficulty 2 · single

A server crashes 40 seconds after the last checkpoint. How does it get back the later changes?

- A) It reads them from the journal
- B) They are lost
- C) It copies them from the clients
- D) It reads them from the indexes

<details><summary>Answer</summary>

**A.** The journal contains the changes since the last checkpoint. The server repeats them at the start.

- Why not B: Only changes that had not reached the journal can be lost.
- Why not C: Clients do not keep written data for the server.
- Why not D: Index files belong to the same checkpoint as the data.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#7-what-happens-inside-the-server), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-004 · Server and storage · difficulty 1 · single

How often does WiredTiger write a checkpoint by default?

- A) Every 60 seconds
- B) Every second
- C) Every 100 milliseconds
- D) Only at a clean shutdown

<details><summary>Answer</summary>

**A.** The checkpoint writes a consistent state to the data files every 60 seconds.

- Why not B: There is no such interval for checkpoints.
- Why not C: This is the interval of the journal.
- Why not D: A clean shutdown writes one too, but it is not the only time.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#7-what-happens-inside-the-server), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-005 · Server and storage · difficulty 2 · single

Which part of the memory contains collection data without compression?

- A) The file cache of the operating system
- B) The WiredTiger cache
- C) The connection pool
- D) The journal buffer

<details><summary>Answer</summary>

**B.** Pages in the WiredTiger cache are not compressed. The file cache holds the compressed blocks as they are on disk.

- Why not A: It holds the same bytes as the files, so they are compressed.
- Why not C: It holds connections, not data.
- Why not D: It holds changes on their way to the journal.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#7-what-happens-inside-the-server), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-006 · Server and storage · difficulty 3 · scenario

After the upgrade from 6.0 to a current version, a dashboard shows far fewer available read tickets, but response times are normal. What do you do?

- A) Watch the number of waiting operations instead
- B) Raise the number of tickets to 128
- C) Roll back the upgrade
- D) Add more replica set members

<details><summary>Answer</summary>

**A.** Since 7.0 the server adjusts the number of parallel operations by itself and starts low. Waiting operations show overload.

- Why not B: 128 is only an upper limit. A fixed value removes no real problem here.
- Why not C: The behaviour is expected.
- Why not D: There is no overload to spread.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#9-then-vs-now), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-007 · Server and storage · difficulty 2 · multi

Which statements about database and collection names are true? Choose two.

- A) A database name can have up to 255 characters
- B) Database names that differ only in upper and lower case can exist side by side
- C) A collection name cannot contain `$`
- D) A collection name cannot start with `system.`

<details><summary>Answer</summary>

**C, D.** The dollar sign and the prefix `system.` are reserved.

- Why not A: A database name must be shorter than 64 bytes.
- Why not B: The server refuses a name that differs from an existing one only by case.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#2-the-model), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

### Q-MDBA-008 · Server and storage · difficulty 2 · single

Why does a long field name cost less on disk than in memory?

- A) The index contains the names
- B) Names above 16 bytes are cut on disk
- C) Block compression removes most of the repetition
- D) The server stores field names once per collection

<details><summary>Answer</summary>

**C.** Each document contains all its names. Compressed blocks store repeated text only once, but the cache holds pages without compression.

- Why not A: Index entries contain values, not the names of the fields.
- Why not B: Names are never cut.
- Why not D: BSON repeats the names in every document.
- Ref: [modules/01-document-model-bson-and-first-server.md](../modules/01-document-model-bson-and-first-server.md#4-what-a-document-looks-like-as-bytes), https://www.mongodb.com/docs/manual/reference/bson-types/

</details>

## D2 · Indexes and performance

### Q-MDBA-009 · Indexes and performance · difficulty 1 · single

What does hiding an index do?

- A) Queries do not use it, but the server keeps it up to date
- B) It removes the index from the disk
- C) It stops updates of the index
- D) Only administrators can use it

<details><summary>Answer</summary>

**A.** So the index is usable at once when you show it again.

- Why not B: This is `dropIndex`.
- Why not C: Then it would have to be built again.
- Why not D: No query uses it, and a hint for it fails.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#7-build-and-remove), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-010 · Indexes and performance · difficulty 2 · scenario

`$indexStats` on the primary shows zero uses of an index. What do you do before you drop it?

- A) Restart the primary
- B) Build it again
- C) Check the other members and hide the index for some time
- D) Nothing, it is not used

<details><summary>Answer</summary>

**C.** A report can use it on a secondary only, and the counter starts at zero with each start of the server.

- Why not A: This sets the counter to zero.
- Why not B: This does not say who uses it.
- Why not D: The number belongs to one member.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#7-build-and-remove), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-011 · Indexes and performance · difficulty 2 · single

How does an index build affect reads and writes of the collection in a current version?

- A) They are blocked during the whole build
- B) Only writes are blocked during the whole build
- C) They are blocked only briefly at the start and at the end
- D) They fail with an error

<details><summary>Answer</summary>

**C.** Between the two short locks the build lets other operations run.

- Why not A: This was the foreground build before 4.2.
- Why not B: Writes go on, and the build adds them.
- Why not D: The operations wait for the short locks.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#7-build-and-remove), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-012 · Indexes and performance · difficulty 3 · scenario

An index build in a replica set with three members does not finish. One secondary is switched off. Why?

- A) By default the primary waits for all members that vote and hold data
- B) The build needs all disks of the set
- C) The build waits for the balancer
- D) Indexes can be built only on secondaries

<details><summary>Answer</summary>

**A.** The commit quorum is `votingMembers` by default. The build ends when the member is back, or when you change the quorum.

- Why not B: Each member builds on its own disk.
- Why not C: The balancer belongs to sharded clusters.
- Why not D: All members build at the same time.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#7-build-and-remove), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-013 · Indexes and performance · difficulty 3 · ordering

You want a unique rule on a field of a large collection that may contain duplicates. Put the steps in order: (1) `collMod` with `unique: true`, (2) create a normal index, (3) repair the duplicates, (4) `collMod` with `prepareUnique: true`.

- A) 4, 2, 3, 1
- B) 2, 3, 4, 1
- C) 2, 4, 3, 1
- D) 3, 2, 1, 4

<details><summary>Answer</summary>

**C.** After step 4 no new duplicates can appear, so the repair comes to an end.

- Why not A: `prepareUnique` needs an existing index.
- Why not B: New duplicates can appear between the repair and the preparation.
- Why not D: The preparation comes too late.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#7-build-and-remove), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-014 · Indexes and performance · difficulty 2 · multi

What does each additional index cost? Choose all that apply.

- A) Memory in the cache
- B) Work for each insert and delete
- C) A longer election
- D) Space on the disk

<details><summary>Answer</summary>

**A, B, D.** An index is a second sorted copy that must follow every change.

- Why not C: Elections do not depend on indexes.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#1-what-an-index-is), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-015 · Indexes and performance · difficulty 2 · scenario

A unique index on `phone` refuses many new users with `dup key: { phone: null }`. The field is optional. Which change helps?

- A) A higher write concern
- B) A hidden index
- C) A hashed index
- D) A partial index with `{ phone: { $type: "string" } }`

<details><summary>Answer</summary>

**D.** Only documents with a real number are in the index, so the rule does not touch the others.

- Why not A: This does not change the rule.
- Why not B: It still checks the rule.
- Why not C: A hashed index cannot be unique.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#6-rules-and-special-indexes), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-016 · Indexes and performance · difficulty 2 · single

`totalKeysExamined` is 50,000 and `nReturned` is 20. The plan uses an index. What is the most likely cause?

- A) The server has too little memory
- B) The first field of the index has a range, and exact fields come later or are missing
- C) The index is damaged
- D) The collection has no `_id` index

<details><summary>Answer</summary>

**B.** The server reads all entries in the range, although only a few fit the other conditions.

- Why not A: Memory changes the time, not the number of keys.
- Why not C: A damaged index gives errors or wrong results.
- Why not D: The plan already uses an index, and a missing index on `_id` would not change its range.
- Ref: [modules/04-indexes.md](../modules/04-indexes.md#3-equality-sort-range), https://www.mongodb.com/docs/manual/indexes/

</details>

### Q-MDBA-017 · Indexes and performance · difficulty 2 · scenario

A query of a third-party program brings production down. You cannot change the program. What helps at once?

- A) A restart of all members
- B) Query settings with `reject: true` for the shape
- C) A new release
- D) A larger pool

<details><summary>Answer</summary>

**B.** The server refuses this shape for all programs, and other queries go on.

- Why not A: The query comes back after the restart.
- Why not C: The program belongs to somebody else.
- Why not D: More connections bring more load.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#4-choose-the-plan-yourself), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDBA-018 · Indexes and performance · difficulty 1 · single

Which operations does the server write into its log by default?

- A) Only failed operations
- B) Operations with more than 100 ms of work
- C) All operations
- D) Only collection scans

<details><summary>Answer</summary>

**B.** `slowms` is 100 by default. Since 8.0 only the time of work counts (`workingMillis`), not the time of waiting.

- Why not A: Slow successful operations are logged too.
- Why not C: This would fill the disk.
- Why not D: The time decides, not the plan.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#6-find-the-expensive-queries), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDBA-019 · Indexes and performance · difficulty 2 · scenario

A log line shows `durationMillis: 4000` and `workingMillis: 150`. What is the most likely cause?

- A) A sort on the disk
- B) A result that is too large
- C) The operation waited, for example for a lock
- D) A missing index

<details><summary>Answer</summary>

**C.** The server worked for 150 ms only. The rest was waiting.

- Why not A: This is work too.
- Why not B: Building it is work too.
- Why not D: This would raise the working time.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#6-find-the-expensive-queries), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDBA-020 · Indexes and performance · difficulty 2 · multi

Which events empty the plan cache of a collection on a member? Choose all that apply.

- A) Creating an index
- B) A restart
- C) Hiding an index
- D) A `find` with a hint

<details><summary>Answer</summary>

**A, B, C.** The cache is in memory, and each change of the indexes makes old choices worthless.

- Why not D: A hint only influences its own query.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#3-the-plan-cache), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDBA-021 · Indexes and performance · difficulty 3 · scenario

`pages read into cache` rises strongly after a release. The amount of data is unchanged. What do you check first?

- A) The number of members
- B) The size of the disk
- C) The write concern
- D) New query shapes that examine many documents

<details><summary>Answer</summary>

**D.** A new collection scan pushes the working set out of the cache.

- Why not A: The members have the same data.
- Why not B: It does not change what is read.
- Why not C: It concerns confirmations of writes.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#7-memory-and-connections), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDBA-022 · Indexes and performance · difficulty 2 · single

Why do you not leave the profiler at level 2 in production?

- A) It stops writes
- B) It needs a restart
- C) It works on secondaries only
- D) It records every operation, which costs time and disk work

<details><summary>Answer</summary>

**D.** Each operation causes one more write into `system.profile`.

- Why not A: It slows them but does not stop them.
- Why not B: The level can be changed at any time.
- Why not C: It works on each member.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#6-find-the-expensive-queries), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

### Q-MDBA-023 · Indexes and performance · difficulty 3 · single

What is true about index hints in query settings?

- A) They force exactly one index
- B) They work on a standalone server
- C) They win over the hint of the program, but the server may still choose a collection scan
- D) They are lost after a restart

<details><summary>Answer</summary>

**C.** They limit the set of indexes for the planner.

- Why not A: The list can hold several, and no use of an index is guaranteed.
- Why not B: They need a replica set or a sharded cluster.
- Why not D: They are stored in the cluster.
- Ref: [modules/05-query-plans-and-performance.md](../modules/05-query-plans-and-performance.md#4-choose-the-plan-yourself), https://www.mongodb.com/docs/manual/core/query-plans/

</details>

## D3 · Guarantees and replication

### Q-MDBA-024 · Guarantees and replication · difficulty 1 · single

What is the default write concern of a replica set with three data servers?

- A) `w: 3`
- B) `w: 1`
- C) `w: "majority"`
- D) `w: 0`

<details><summary>Answer</summary>

**C.** It is the default since version 5.0.

- Why not A: One missing server would stop all writes.
- Why not B: This is the default only in some sets with arbiters.
- Why not D: The client would not see errors.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#4-how-safe-is-a-write), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-025 · Guarantees and replication · difficulty 2 · single

A replica set has two data servers and one arbiter. What is the default write concern?

- A) `w: 2`
- B) `w: 0`
- C) `w: "majority"`
- D) `w: 1`

<details><summary>Answer</summary>

**D.** The number of data servers is not larger than the majority, so the server chooses `w: 1`.

- Why not A: The default is either `majority` or `w: 1`.
- Why not B: The client would not see errors.
- Why not C: It is the default if more data servers than the majority exist.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#4-how-safe-is-a-write), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-026 · Guarantees and replication · difficulty 2 · scenario

A write with `w: "majority"` and `wtimeout: 1000` returns a write concern error. What is true?

- A) The write was undone
- B) The document is locked
- C) The primary has stepped down
- D) The write is on the primary and may still reach the others

<details><summary>Answer</summary>

**D.** The time limit ends the waiting only.

- Why not A: Nothing is undone because of the timeout.
- Why not B: No lock remains.
- Why not C: The primary itself returns this error when too few members confirm in time.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#4-how-safe-is-a-write), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-027 · Guarantees and replication · difficulty 3 · scenario

An index creation starts while one transaction on the same collection has been open for 40 seconds. New transactions on this collection fail. Why?

- A) Transactions are not allowed on collections with an index
- B) The oplog is full
- C) The index is already too large
- D) They wait behind the index creation for a lock and give up after 5 ms

<details><summary>Answer</summary>

**D.** The index creation waits for the open transaction, and the new ones wait behind it.

- Why not A: Indexes and transactions work together.
- Why not B: The size of the oplog is not involved.
- Why not C: The creation has not started its work yet.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#7-limits-in-production), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-028 · Guarantees and replication · difficulty 2 · single

What ends a transaction that a client has forgotten?

- A) Nothing, a restart is needed
- B) The limit `transactionLifetimeLimitSeconds`, 60 seconds by default
- C) The next election only
- D) The write concern

<details><summary>Answer</summary>

**B.** A cleanup process of the server ends expired transactions.

- Why not A: The server does it itself.
- Why not C: An election ends it too, but it is not needed.
- Why not D: It is used at the commit.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#7-limits-in-production), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-029 · Guarantees and replication · difficulty 2 · single

Which default limit for open transactions on one server is new in 9.0?

- A) 10,000
- B) 1,000
- C) There is none
- D) 100

<details><summary>Answer</summary>

**A.** More transactions get the error `TooManyOpenTransactions`.

- Why not B: Too low; the default is larger.
- Why not C: This was true before 9.0.
- Why not D: Too low; the default is larger.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#7-limits-in-production), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-030 · Guarantees and replication · difficulty 2 · single

Which read concern waits for other servers before it answers?

- A) `available`
- B) `local`
- C) `majority`
- D) `linearizable`

<details><summary>Answer</summary>

**D.** It confirms that the server is still the primary.

- Why not A: It uses the data of this server.
- Why not B: It uses the data of this server.
- Why not C: It uses the last confirmed state that this server already knows.
- Ref: [modules/07-transactions-and-guarantees.md](../modules/07-transactions-and-guarantees.md#5-how-current-is-a-read), https://www.mongodb.com/docs/manual/core/transactions/

</details>

### Q-MDBA-031 · Guarantees and replication · difficulty 1 · single

How many of five voting members may fail so that a primary can still be chosen?

- A) 3
- B) 4
- C) 2
- D) 1

<details><summary>Answer</summary>

**C.** Three of five votes are more than half.

- Why not A: Two votes are left, and three are needed.
- Why not B: One vote is never enough here.
- Why not D: This is the number for three or four members.
- Ref: [modules/08-replication.md](../modules/08-replication.md#1-the-members), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-032 · Guarantees and replication · difficulty 2 · scenario

A company adds a fourth voting member to three members. What is true now?

- A) The set survives two failures
- B) The set still survives one failure
- C) All writes become faster
- D) The set can no longer choose a primary

<details><summary>Answer</summary>

**B.** Four members need three votes.

- Why not A: Two votes of four are not more than half.
- Why not C: More members do not make writes faster.
- Why not D: Three votes are still possible.
- Ref: [modules/08-replication.md](../modules/08-replication.md#1-the-members), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-033 · Guarantees and replication · difficulty 2 · scenario

A member was away for 50 hours. The oplog of the others covers 40 hours. What must happen?

- A) It needs an initial sync
- B) It continues by itself
- C) The primary must step down
- D) It becomes an arbiter

<details><summary>Answer</summary>

**A.** The entries that it needs are gone.

- Why not B: It would miss ten hours of changes.
- Why not C: This does not bring back the entries.
- Why not D: The role does not change by itself.
- Ref: [modules/08-replication.md](../modules/08-replication.md#2-the-log), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-034 · Guarantees and replication · difficulty 2 · single

How is `{ $inc: { n: 2 } }` stored in the oplog if `n` was 5?

- A) As `$inc` with 2
- B) As the whole old document
- C) It is not stored
- D) As the new value 7

<details><summary>Answer</summary>

**D.** The entry can then be applied twice without a wrong result.

- Why not A: Applied twice it would give 9.
- Why not B: The old state is not needed for copying.
- Why not C: Every change is stored.
- Ref: [modules/08-replication.md](../modules/08-replication.md#2-the-log), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-035 · Guarantees and replication · difficulty 3 · multi

Which rules make sure that a confirmed `majority` write survives an election? Choose all that apply.

- A) A member refuses a candidate with an older log
- B) The member with the lowest `_id` wins
- C) A member votes once in a term
- D) A candidate needs more than half of all votes

<details><summary>Answer</summary>

**A, C, D.** Together they make sure that the winner has all confirmed writes and that a term has one primary.

- Why not B: The `_id` of a member plays no role.
- Ref: [modules/08-replication.md](../modules/08-replication.md#3-elections), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-036 · Guarantees and replication · difficulty 2 · scenario

A primary crashes. After its return, documents are missing that were written with `w: 1`. Where can the administrator find them?

- A) In the profiler
- B) In the oplog of the new primary
- C) Nowhere
- D) In the `rollback` directory of the returned member

<details><summary>Answer</summary>

**D.** The removed documents are written into files there.

- Why not A: It stores slow operations.
- Why not B: The new primary never had them.
- Why not C: By default the files are created.
- Ref: [modules/08-replication.md](../modules/08-replication.md#4-writes-that-disappear), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-037 · Guarantees and replication · difficulty 2 · single

What is the smallest allowed value of `maxStalenessSeconds`?

- A) 10
- B) 1
- C) 30
- D) 90

<details><summary>Answer</summary>

**D.** The driver knows the delay only roughly, so smaller values are refused.

- Why not A: The driver cannot measure this well.
- Why not B: The driver cannot measure this.
- Why not C: It is still below the minimum.
- Ref: [modules/08-replication.md](../modules/08-replication.md#5-read-from-other-members), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-038 · Guarantees and replication · difficulty 3 · scenario

Writes are slow. The primary has free CPU and disk. One secondary has a broken disk and is far behind, another one is offline. What is the most likely reason?

- A) An election is running all the time
- B) `majority` writes and flow control wait for the slow secondary
- C) The balancer is running
- D) The oplog is too large

<details><summary>Answer</summary>

**B.** Only the slow member can complete the majority.

- Why not A: Then writes would fail, not be slow.
- Why not C: It exists only in a sharded cluster.
- Why not D: A large log does not slow down writes.
- Ref: [modules/08-replication.md](../modules/08-replication.md#7-when-a-secondary-falls-behind), https://www.mongodb.com/docs/manual/replication/

</details>

### Q-MDBA-039 · Guarantees and replication · difficulty 2 · ordering

Put the steps for a server update of a replica set in order: 1. `rs.stepDown()` on the primary, 2. update the secondaries one by one, 3. update the old primary, 4. check that all members are healthy.

- A) 2, 4, 3, 1
- B) 3, 1, 2, 4
- C) 1, 3, 2, 4
- D) 4, 2, 1, 3

<details><summary>Answer</summary>

**D.** First check, then the secondaries, then change the primary and update the last member.

- Why not A: The primary would be stopped without a planned change.
- Why not B: The primary would be stopped first.
- Why not C: The primary would change earlier than needed, and nobody has checked the set.
- Ref: [modules/08-replication.md](../modules/08-replication.md#8-change-the-set), https://www.mongodb.com/docs/manual/replication/

</details>

## D4 · Sharding

### Q-MDBA-040 · Sharding · difficulty 1 · single

To which process does a program connect in a sharded cluster?

- A) `mongos`
- B) The config servers
- C) The primary of the first shard
- D) The balancer

<details><summary>Answer</summary>

**A.** The router knows where the data is.

- Why not B: They store the map for the routers.
- Why not C: It has only a part of the data.
- Why not D: It moves chunks in the background.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#2-the-parts), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-041 · Sharding · difficulty 2 · scenario

A collection has the shard key `{ customer: 1, _id: 1 }`. Which query asks all shards?

- A) `{ _id: 5 }`
- B) `{ customer: 7, _id: 5 }`
- C) `{ customer: { $in: [7] } }`
- D) `{ customer: 7 }`

<details><summary>Answer</summary>

**A.** It does not contain the first field of the key.

- Why not B: The complete key leads to one shard.
- Why not C: It contains the first field.
- Why not D: The first field is enough to find the chunks.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#3-the-map), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-042 · Sharding · difficulty 2 · scenario

A collection is sharded by an increasing order number. One shard has nearly all inserts. Which change keeps single lookups by number fast and distributes the inserts?

- A) A smaller chunk size
- B) A secondary in each shard
- C) More `mongos` processes
- D) A hashed key on the order number

<details><summary>Answer</summary>

**D.** The hash distributes neighbours, and an exact number still leads to one shard.

- Why not A: New numbers still go to the last chunk.
- Why not B: It does not take writes.
- Why not C: The router is not the limit.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#4-choose-the-key), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-043 · Sharding · difficulty 2 · multi

Which properties make a shard key bad? Choose all that apply.

- A) One value has 60 % of the documents
- B) Only five different values
- C) Values that only grow
- D) It is part of the most frequent query

<details><summary>Answer</summary>

**A, B, C.** Each of them brings much data or load to one shard.

- Why not D: This is a good property: such queries ask one shard.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#4-choose-the-key), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-044 · Sharding · difficulty 3 · scenario

The key is `{ tenant: 1 }`. One tenant has a jumbo chunk of 800 GB. What is the smallest change that helps?

- A) Add a config server
- B) Turn off the balancer
- C) Increase the chunk size to 1 TB
- D) Refine the key to `{ tenant: 1, _id: 1 }`

<details><summary>Answer</summary>

**D.** Then the chunk has more than one key value and can be divided.

- Why not A: It has nothing to do with the data of a tenant.
- Why not B: The data stays where it is.
- Why not C: It hides the problem.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#6-change-the-key), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-045 · Sharding · difficulty 2 · single

What does the balancer compare?

- A) CPU load of the shards
- B) Number of indexes
- C) Number of queries
- D) Amount of data of a collection on each shard

<details><summary>Answer</summary>

**D.** It starts when the difference is at least three times the chunk size.

- Why not A: The load has no influence.
- Why not B: Indexes are the same on all shards.
- Why not C: The load has no influence.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#5-chunks-move), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-046 · Sharding · difficulty 3 · scenario

After several moves `estimatedDocumentCount()` returns more documents than `countDocuments()`. Why?

- A) Documents were inserted twice
- B) The first number includes orphans
- C) The oplog is counted too
- D) The router has an old map

<details><summary>Answer</summary>

**B.** The old shard deletes moved documents some time later, and the fast count includes them.

- Why not A: A document exists once for all queries.
- Why not C: It is another collection.
- Why not D: A shard would refuse a request with an old map.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#5-chunks-move), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-047 · Sharding · difficulty 3 · scenario

A collection has 2 TB of data and 400 GB of indexes on four shards. How much free disk does each shard need for resharding?

- A) 1.2 TB
- B) 0.6 TB
- C) 2.4 TB
- D) 4.8 TB

<details><summary>Answer</summary>

**A.** (2 + 0.4) × 2 / 4 = 1.2 TB.

- Why not B: The factor two is missing.
- Why not C: This is the size of data and indexes together.
- Why not D: It must be divided by the number of shards.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#6-change-the-key), https://www.mongodb.com/docs/manual/sharding/

</details>

### Q-MDBA-048 · Sharding · difficulty 2 · single

Which unique index is allowed on a collection with the shard key `{ customer: 1 }`?

- A) `{ email: 1, customer: 1 }`
- B) `{ customer: 1, email: 1 }`
- C) `{ email: 1 }`
- D) None

<details><summary>Answer</summary>

**B.** A unique index must begin with the complete shard key.

- Why not A: The shard key is not at the start.
- Why not C: Each shard could check only its own documents.
- Why not D: Such an index is possible with the key at the start.
- Ref: [modules/09-sharding.md](../modules/09-sharding.md#4-choose-the-key), https://www.mongodb.com/docs/manual/sharding/

</details>

## D5 · Security

### Q-MDBA-049 · Security · difficulty 1 · single

Who can read data on a self-managed server with the default settings, if the port can be reached?

- A) Everybody
- B) Nobody before a role exists
- C) Only the user `root`
- D) Only members of the replica set

<details><summary>Answer</summary>

**A.** Access control is off until you turn it on.

- Why not B: Roles have an effect only with access control.
- Why not C: Without access control no login is needed.
- Why not D: The set does not limit clients.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#1-the-order-of-the-doors), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-050 · Security · difficulty 2 · single

Access control is on, and no user exists. How do you create the first one?

- A) With a connection from the same machine
- B) With the shared key file
- C) By editing the data files
- D) With the user `admin` and an empty password

<details><summary>Answer</summary>

**A.** This is the localhost exception; it ends with the first user.

- Why not B: It is for the members.
- Why not C: This is never supported.
- Why not D: There is no such user.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#2-who-is-there), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-051 · Security · difficulty 2 · scenario

A program gets "Authentication failed". Name and password work in `mongosh` with `--authenticationDatabase shop`. What is missing in the program?

- A) `retryWrites`
- B) `replicaSet`
- C) `authSource=shop`
- D) `tls=true`

<details><summary>Answer</summary>

**C.** The user was created in `shop`, and the default is another database.

- Why not A: It has nothing to do with the login.
- Why not B: This would give an error about finding a server.
- Why not D: The connection already reaches the login.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#2-who-is-there), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-052 · Security · difficulty 2 · scenario

A user has `readWriteAnyDatabase` and gets the role `read` for `shop`. What may the user do in `shop`?

- A) Nothing, because the roles conflict
- B) Read and write
- C) Read, and write after a new login
- D) Only read

<details><summary>Answer</summary>

**B.** Rights are added; no role takes rights away.

- Why not A: There is no conflict of roles.
- Why not C: A new login changes nothing.
- Why not D: A narrow role does not limit a wide one.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#3-what-it-may-do), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-053 · Security · difficulty 2 · single

Support may see orders without the card number. What is the right solution?

- A) A role with a list of fields
- B) `read` on the database and an instruction
- C) An index without the field
- D) A view without the field, and `find` only on the view

<details><summary>Answer</summary>

**D.** Rights end at the collection, and a view counts as one.

- Why not A: Roles have no fields.
- Why not B: The user could still read the number.
- Why not C: An index does not limit access.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#3-what-it-may-do), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-054 · Security · difficulty 2 · multi

Which of these protect against an administrator of the database who wants to read a field? Choose all that apply.

- A) TLS
- B) CSFLE
- C) Encryption of the data files
- D) Queryable Encryption

<details><summary>Answer</summary>

**B, D.** The server has only encrypted values, and the keys are with the program.

- Why not A: It protects the network.
- Why not C: The server decrypts for everybody who may read the collection.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#5-encryption-three-places), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-055 · Security · difficulty 3 · scenario

A national ID number is encrypted. The program must search for it, and equal values must not be visible in a stolen copy. What do you choose?

- A) CSFLE with the random form
- B) CSFLE with the deterministic form
- C) A hash in a normal field
- D) Queryable Encryption with `queryType: 'equality'`

<details><summary>Answer</summary>

**D.** Equal values look different, and the server still finds them.

- Why not A: The field cannot be searched.
- Why not B: Equal values have equal bytes.
- Why not C: There are few possible numbers, so all hashes can be tried.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#6-search-in-encrypted-fields), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-056 · Security · difficulty 3 · multi

What is true for a collection with Queryable Encryption? Choose all that apply.

- A) An encrypted field cannot be the shard key
- B) The query type of a field can be changed later
- C) Reads from secondaries are not supported
- D) Its slow queries are missing in the profiler

<details><summary>Answer</summary>

**A, C, D.** These are documented limits; the query type is fixed when the collection is created.

- Why not B: You must build the collection again.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#6-search-in-encrypted-fields), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

### Q-MDBA-057 · Security · difficulty 2 · ordering

Put the steps for a new shared key file without a stop in order: 1. restart the members one by one with only the new key, 2. write a file with the old and the new key, 3. restart the members one by one with both keys.

- A) 2, 3, 1
- B) 1, 2, 3
- C) 2, 1, 3
- D) 3, 2, 1

<details><summary>Answer</summary>

**A.** For a time every member accepts both keys.

- Why not B: Members with different keys refuse each other.
- Why not C: The members never had both keys.
- Why not D: There is no file with both keys yet.
- Ref: [modules/12-security-and-encryption.md](../modules/12-security-and-encryption.md#2-who-is-there), https://www.mongodb.com/docs/manual/administration/security-checklist/

</details>

## D6 · Operations and backup

### Q-MDBA-058 · Operations and backup · difficulty 1 · single

Somebody runs `deleteMany({})` on the wrong collection. Why does the replica set not help?

- A) The set stops after such a command
- B) The oplog is empty
- C) The secondaries also delete the documents
- D) Only the primary has the data

<details><summary>Answer</summary>

**C.** Every change is copied to all members.

- Why not A: The set continues normally.
- Why not B: The oplog contains the deletion.
- Why not D: All data members have a copy.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#1-which-backup), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-059 · Operations and backup · difficulty 2 · single

A database has 3 TB. The restore must be finished in two hours. Which way fits best?

- A) A member with more votes
- B) `mongodump` each night
- C) `mongoexport` to JSON
- D) Snapshots of the disk

<details><summary>Answer</summary>

**D.** The files, including the indexes, are ready at once.

- Why not A: Votes do not protect data.
- Why not B: All documents must be loaded and all indexes built.
- Why not C: JSON loses types, and it is even slower.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#1-which-backup), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-060 · Operations and backup · difficulty 2 · scenario

Data files and journal are on different volumes. What is needed for a correct snapshot?

- A) A higher write concern
- B) `db.fsyncLock()` before and `db.fsyncUnlock()` after
- C) `rs.stepDown()`
- D) Nothing, both snapshots are enough

<details><summary>Answer</summary>

**B.** Both volumes must show the same moment, so writes must wait.

- Why not A: It does not stop writes.
- Why not C: It only changes the primary.
- Why not D: The two volumes would show different moments.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#1-which-backup), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-061 · Operations and backup · difficulty 2 · single

What does `mongodump --oplog` add?

- A) The indexes
- B) The changes that happen during the dump
- C) A lock on all collections
- D) All entries of the oplog

<details><summary>Answer</summary>

**B.** With them the restore shows one moment for all collections.

- Why not A: Their definitions are always included.
- Why not C: The server stays in use.
- Why not D: Only the entries of the time of the dump.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#2-back-to-the-moment-before-the-mistake), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-062 · Operations and backup · difficulty 3 · scenario

At 10:00 somebody deleted documents by mistake. There are copies that ended at 02:00 and at 10:30, and the whole oplog since yesterday. What do you do?

- A) Restore the copy of 02:00 and apply the oplog up to just before 10:00
- B) Restore the copy of 10:30 and apply the oplog backwards
- C) Apply the oplog to the running system
- D) Restore the copy of 10:30 and remove the mistake

<details><summary>Answer</summary>

**A.** A copy can only go forward in time.

- Why not B: The oplog can only be applied forwards.
- Why not C: The entries of the mistake would be applied again.
- Why not D: The deleted documents are not in this copy.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#2-back-to-the-moment-before-the-mistake), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-063 · Operations and backup · difficulty 2 · single

`queues.execution` shows few free tickets, and no operation waits. What does it mean?

- A) The server is overloaded
- B) This is normal since 7.0
- C) The set has no primary
- D) The disk is full

<details><summary>Answer</summary>

**B.** The server chooses the number itself; only waiting operations are a bad sign.

- Why not A: Then operations would wait.
- Why not C: Then writes would fail.
- Why not D: This is another number.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#3-what-to-watch), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-064 · Operations and backup · difficulty 2 · ordering

Put the steps of an update in order: 1. change the data format, 2. update the secondaries one by one, 3. step down the primary and update it, 4. watch for some days.

- A) 2, 3, 4, 1
- B) 2, 3, 1, 4
- C) 3, 2, 1, 4
- D) 1, 2, 3, 4

<details><summary>Answer</summary>

**A.** The way back stays open until the data format changes.

- Why not B: The time to watch must be before the change of the format.
- Why not C: The primary should be the last one.
- Why not D: The old members would not understand the new format.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#4-a-new-version), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-065 · Operations and backup · difficulty 2 · single

A cluster has version 7.0. What is the supported way to 9.0?

- A) To 8.3 and then to 9.0
- B) To 8.0 with its data format, then to 9.0
- C) Only with `mongodump` and `mongorestore`
- D) Directly, if the data format is 7.0

<details><summary>Answer</summary>

**B.** No major version can be skipped.

- Why not A: From 7.0 the next step is 8.0.
- Why not C: It is possible, but not necessary.
- Why not D: 9.0 accepts only 8.0 and 8.3.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#4-a-new-version), https://www.mongodb.com/docs/manual/core/backups/

</details>

### Q-MDBA-066 · Operations and backup · difficulty 3 · multi

Which of these are possible while all members run 9.0 and the data format is still 8.3? Choose all that apply.

- A) Start of a member with 8.3
- B) Normal reads and writes
- C) Use of all new functions of 9.0
- D) Return to the program 8.3

<details><summary>Answer</summary>

**A, B, D.** The data format is what an older program must understand.

- Why not C: Functions that need the new format are not available yet.
- Ref: [modules/13-operations-backup-and-versions.md](../modules/13-operations-backup-and-versions.md#4-a-new-version), https://www.mongodb.com/docs/manual/core/backups/

</details>

## Mock exam (66 questions, 90 minutes)

The real exam also has 66 questions and 90 minutes. Close all documents and answer first, then compare with the scoring key.

1. [Q-MDBA-001](#q-mdba-001--server-and-storage--difficulty-1--single) · D1 · Largest document
2. [Q-MDBA-002](#q-mdba-002--server-and-storage--difficulty-2--scenario) · D1 · Cache size on a shared machine
3. [Q-MDBA-003](#q-mdba-003--server-and-storage--difficulty-2--single) · D1 · Crash after a checkpoint
4. [Q-MDBA-004](#q-mdba-004--server-and-storage--difficulty-1--single) · D1 · Checkpoint interval
5. [Q-MDBA-005](#q-mdba-005--server-and-storage--difficulty-2--single) · D1 · Data in memory
6. [Q-MDBA-006](#q-mdba-006--server-and-storage--difficulty-3--scenario) · D1 · Fewer tickets after an upgrade
7. [Q-MDBA-007](#q-mdba-007--server-and-storage--difficulty-2--multi) · D1 · Names
8. [Q-MDBA-008](#q-mdba-008--server-and-storage--difficulty-2--single) · D1 · Long field names
9. [Q-MDBA-009](#q-mdba-009--indexes-and-performance--difficulty-1--single) · D2 · Hidden index
10. [Q-MDBA-010](#q-mdba-010--indexes-and-performance--difficulty-2--scenario) · D2 · Unused index
11. [Q-MDBA-011](#q-mdba-011--indexes-and-performance--difficulty-2--single) · D2 · Locks of a build
12. [Q-MDBA-012](#q-mdba-012--indexes-and-performance--difficulty-3--scenario) · D2 · Waiting build
13. [Q-MDBA-013](#q-mdba-013--indexes-and-performance--difficulty-3--ordering) · D2 · Unique rule on old data
14. [Q-MDBA-014](#q-mdba-014--indexes-and-performance--difficulty-2--multi) · D2 · Price of an index
15. [Q-MDBA-015](#q-mdba-015--indexes-and-performance--difficulty-2--scenario) · D2 · Null in a unique index
16. [Q-MDBA-016](#q-mdba-016--indexes-and-performance--difficulty-2--single) · D2 · Many keys, few results
17. [Q-MDBA-017](#q-mdba-017--indexes-and-performance--difficulty-2--scenario) · D2 · Reject a query
18. [Q-MDBA-018](#q-mdba-018--indexes-and-performance--difficulty-1--single) · D2 · Slow log
19. [Q-MDBA-019](#q-mdba-019--indexes-and-performance--difficulty-2--scenario) · D2 · Waiting operation
20. [Q-MDBA-020](#q-mdba-020--indexes-and-performance--difficulty-2--multi) · D2 · Empty plan cache
21. [Q-MDBA-021](#q-mdba-021--indexes-and-performance--difficulty-3--scenario) · D2 · Cache after a release
22. [Q-MDBA-022](#q-mdba-022--indexes-and-performance--difficulty-2--single) · D2 · Price of the profiler
23. [Q-MDBA-023](#q-mdba-023--indexes-and-performance--difficulty-3--single) · D2 · Index hints in settings
24. [Q-MDBA-024](#q-mdba-024--guarantees-and-replication--difficulty-1--single) · D3 · Default write concern
25. [Q-MDBA-025](#q-mdba-025--guarantees-and-replication--difficulty-2--single) · D3 · Arbiter and default
26. [Q-MDBA-026](#q-mdba-026--guarantees-and-replication--difficulty-2--scenario) · D3 · wtimeout
27. [Q-MDBA-027](#q-mdba-027--guarantees-and-replication--difficulty-3--scenario) · D3 · Lock queue
28. [Q-MDBA-028](#q-mdba-028--guarantees-and-replication--difficulty-2--single) · D3 · Forgotten transaction
29. [Q-MDBA-029](#q-mdba-029--guarantees-and-replication--difficulty-2--single) · D3 · Open transactions
30. [Q-MDBA-030](#q-mdba-030--guarantees-and-replication--difficulty-2--single) · D3 · Slow read concern
31. [Q-MDBA-031](#q-mdba-031--guarantees-and-replication--difficulty-1--single) · D3 · Five members
32. [Q-MDBA-032](#q-mdba-032--guarantees-and-replication--difficulty-2--scenario) · D3 · Fourth member
33. [Q-MDBA-033](#q-mdba-033--guarantees-and-replication--difficulty-2--scenario) · D3 · Too stale
34. [Q-MDBA-034](#q-mdba-034--guarantees-and-replication--difficulty-2--single) · D3 · Repeatable entries
35. [Q-MDBA-035](#q-mdba-035--guarantees-and-replication--difficulty-3--multi) · D3 · Safe election
36. [Q-MDBA-036](#q-mdba-036--guarantees-and-replication--difficulty-2--scenario) · D3 · Rollback files
37. [Q-MDBA-037](#q-mdba-037--guarantees-and-replication--difficulty-2--single) · D3 · maxStalenessSeconds
38. [Q-MDBA-038](#q-mdba-038--guarantees-and-replication--difficulty-3--scenario) · D3 · Slow majority
39. [Q-MDBA-039](#q-mdba-039--guarantees-and-replication--difficulty-2--ordering) · D3 · Update without a break
40. [Q-MDBA-040](#q-mdba-040--sharding--difficulty-1--single) · D4 · Router
41. [Q-MDBA-041](#q-mdba-041--sharding--difficulty-2--scenario) · D4 · All shards
42. [Q-MDBA-042](#q-mdba-042--sharding--difficulty-2--scenario) · D4 · Growing key
43. [Q-MDBA-043](#q-mdba-043--sharding--difficulty-2--multi) · D4 · Bad keys
44. [Q-MDBA-044](#q-mdba-044--sharding--difficulty-3--scenario) · D4 · Refine
45. [Q-MDBA-045](#q-mdba-045--sharding--difficulty-2--single) · D4 · Balancer
46. [Q-MDBA-046](#q-mdba-046--sharding--difficulty-3--scenario) · D4 · Orphans
47. [Q-MDBA-047](#q-mdba-047--sharding--difficulty-3--scenario) · D4 · Disk for resharding
48. [Q-MDBA-048](#q-mdba-048--sharding--difficulty-2--single) · D4 · Unique index
49. [Q-MDBA-049](#q-mdba-049--security--difficulty-1--single) · D5 · Default access
50. [Q-MDBA-050](#q-mdba-050--security--difficulty-2--single) · D5 · First user
51. [Q-MDBA-051](#q-mdba-051--security--difficulty-2--scenario) · D5 · authSource
52. [Q-MDBA-052](#q-mdba-052--security--difficulty-2--scenario) · D5 · Roles add rights
53. [Q-MDBA-053](#q-mdba-053--security--difficulty-2--single) · D5 · Hide a field
54. [Q-MDBA-054](#q-mdba-054--security--difficulty-2--multi) · D5 · Kinds of encryption
55. [Q-MDBA-055](#q-mdba-055--security--difficulty-3--scenario) · D5 · Searchable encryption
56. [Q-MDBA-056](#q-mdba-056--security--difficulty-3--multi) · D5 · Limits
57. [Q-MDBA-057](#q-mdba-057--security--difficulty-2--ordering) · D5 · Key rotation
58. [Q-MDBA-058](#q-mdba-058--operations-and-backup--difficulty-1--single) · D6 · Copy or backup
59. [Q-MDBA-059](#q-mdba-059--operations-and-backup--difficulty-2--single) · D6 · Fast restore
60. [Q-MDBA-060](#q-mdba-060--operations-and-backup--difficulty-2--scenario) · D6 · Two volumes
61. [Q-MDBA-061](#q-mdba-061--operations-and-backup--difficulty-2--single) · D6 · Dump with oplog
62. [Q-MDBA-062](#q-mdba-062--operations-and-backup--difficulty-3--scenario) · D6 · Choose the copy
63. [Q-MDBA-063](#q-mdba-063--operations-and-backup--difficulty-2--single) · D6 · Tickets
64. [Q-MDBA-064](#q-mdba-064--operations-and-backup--difficulty-2--ordering) · D6 · Order of an update
65. [Q-MDBA-065](#q-mdba-065--operations-and-backup--difficulty-2--single) · D6 · Upgrade path
66. [Q-MDBA-066](#q-mdba-066--operations-and-backup--difficulty-3--multi) · D6 · Old data format

Score one point for each right answer. MongoDB does not publish the passing score. Our own scale: 52 or more is a good sign, below 46 read the modules of the wrong answers again.

## Scoring key

| Question ID | Domain | Type | Difficulty | Correct answer | Target module |
| --- | --- | --- | --- | --- | --- |
| Q-MDBA-001 | Server and storage | single | 1 | A | Module 01 |
| Q-MDBA-002 | Server and storage | scenario | 2 | D | Module 01 |
| Q-MDBA-003 | Server and storage | single | 2 | A | Module 01 |
| Q-MDBA-004 | Server and storage | single | 1 | A | Module 01 |
| Q-MDBA-005 | Server and storage | single | 2 | B | Module 01 |
| Q-MDBA-006 | Server and storage | scenario | 3 | A | Module 01 |
| Q-MDBA-007 | Server and storage | multi | 2 | C, D | Module 01 |
| Q-MDBA-008 | Server and storage | single | 2 | C | Module 01 |
| Q-MDBA-009 | Indexes and performance | single | 1 | A | Module 04 |
| Q-MDBA-010 | Indexes and performance | scenario | 2 | C | Module 04 |
| Q-MDBA-011 | Indexes and performance | single | 2 | C | Module 04 |
| Q-MDBA-012 | Indexes and performance | scenario | 3 | A | Module 04 |
| Q-MDBA-013 | Indexes and performance | ordering | 3 | C | Module 04 |
| Q-MDBA-014 | Indexes and performance | multi | 2 | A, B, D | Module 04 |
| Q-MDBA-015 | Indexes and performance | scenario | 2 | D | Module 04 |
| Q-MDBA-016 | Indexes and performance | single | 2 | B | Module 04 |
| Q-MDBA-017 | Indexes and performance | scenario | 2 | B | Module 05 |
| Q-MDBA-018 | Indexes and performance | single | 1 | B | Module 05 |
| Q-MDBA-019 | Indexes and performance | scenario | 2 | C | Module 05 |
| Q-MDBA-020 | Indexes and performance | multi | 2 | A, B, C | Module 05 |
| Q-MDBA-021 | Indexes and performance | scenario | 3 | D | Module 05 |
| Q-MDBA-022 | Indexes and performance | single | 2 | D | Module 05 |
| Q-MDBA-023 | Indexes and performance | single | 3 | C | Module 05 |
| Q-MDBA-024 | Guarantees and replication | single | 1 | C | Module 07 |
| Q-MDBA-025 | Guarantees and replication | single | 2 | D | Module 07 |
| Q-MDBA-026 | Guarantees and replication | scenario | 2 | D | Module 07 |
| Q-MDBA-027 | Guarantees and replication | scenario | 3 | D | Module 07 |
| Q-MDBA-028 | Guarantees and replication | single | 2 | B | Module 07 |
| Q-MDBA-029 | Guarantees and replication | single | 2 | A | Module 07 |
| Q-MDBA-030 | Guarantees and replication | single | 2 | D | Module 07 |
| Q-MDBA-031 | Guarantees and replication | single | 1 | C | Module 08 |
| Q-MDBA-032 | Guarantees and replication | scenario | 2 | B | Module 08 |
| Q-MDBA-033 | Guarantees and replication | scenario | 2 | A | Module 08 |
| Q-MDBA-034 | Guarantees and replication | single | 2 | D | Module 08 |
| Q-MDBA-035 | Guarantees and replication | multi | 3 | A, C, D | Module 08 |
| Q-MDBA-036 | Guarantees and replication | scenario | 2 | D | Module 08 |
| Q-MDBA-037 | Guarantees and replication | single | 2 | D | Module 08 |
| Q-MDBA-038 | Guarantees and replication | scenario | 3 | B | Module 08 |
| Q-MDBA-039 | Guarantees and replication | ordering | 2 | D | Module 08 |
| Q-MDBA-040 | Sharding | single | 1 | A | Module 09 |
| Q-MDBA-041 | Sharding | scenario | 2 | A | Module 09 |
| Q-MDBA-042 | Sharding | scenario | 2 | D | Module 09 |
| Q-MDBA-043 | Sharding | multi | 2 | A, B, C | Module 09 |
| Q-MDBA-044 | Sharding | scenario | 3 | D | Module 09 |
| Q-MDBA-045 | Sharding | single | 2 | D | Module 09 |
| Q-MDBA-046 | Sharding | scenario | 3 | B | Module 09 |
| Q-MDBA-047 | Sharding | scenario | 3 | A | Module 09 |
| Q-MDBA-048 | Sharding | single | 2 | B | Module 09 |
| Q-MDBA-049 | Security | single | 1 | A | Module 12 |
| Q-MDBA-050 | Security | single | 2 | A | Module 12 |
| Q-MDBA-051 | Security | scenario | 2 | C | Module 12 |
| Q-MDBA-052 | Security | scenario | 2 | B | Module 12 |
| Q-MDBA-053 | Security | single | 2 | D | Module 12 |
| Q-MDBA-054 | Security | multi | 2 | B, D | Module 12 |
| Q-MDBA-055 | Security | scenario | 3 | D | Module 12 |
| Q-MDBA-056 | Security | multi | 3 | A, C, D | Module 12 |
| Q-MDBA-057 | Security | ordering | 2 | A | Module 12 |
| Q-MDBA-058 | Operations and backup | single | 1 | C | Module 13 |
| Q-MDBA-059 | Operations and backup | single | 2 | D | Module 13 |
| Q-MDBA-060 | Operations and backup | scenario | 2 | B | Module 13 |
| Q-MDBA-061 | Operations and backup | single | 2 | B | Module 13 |
| Q-MDBA-062 | Operations and backup | scenario | 3 | A | Module 13 |
| Q-MDBA-063 | Operations and backup | single | 2 | B | Module 13 |
| Q-MDBA-064 | Operations and backup | ordering | 2 | A | Module 13 |
| Q-MDBA-065 | Operations and backup | single | 2 | B | Module 13 |
| Q-MDBA-066 | Operations and backup | multi | 3 | A, B, D | Module 13 |
