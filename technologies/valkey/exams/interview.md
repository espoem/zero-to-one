# Valkey Interview: Question Bank (`interview`)

60 original questions for a technical interview about Valkey. They come from the modules of this track, the official documentation and tests against a running server. There is no official exam, so nothing here copies one.

- **Question types:** `single` (one correct answer), `multi` (choose all that apply), `scenario` (a situation from production), `ordering` (put steps in order).
- **Difficulty:** 1 = you use Valkey, 2 = you run it in production, 3 = you know why it behaves like this.

## Domains

| #   | Domain                         | Weight | Questions | Status |
| --- | ------------------------------ | ------ | --------- | ------ |
| D1  | Model and protocol             | 8%     | 5         | ✅     |
| D2  | Data types                     | 8%     | 5         | ✅     |
| D3  | Memory                         | 8%     | 5         | ✅     |
| D4  | Caching                        | 8%     | 5         | ✅     |
| D5  | Transactions and scripts       | 8%     | 5         | ✅     |
| D6  | Messaging                      | 8%     | 5         | ✅     |
| D7  | Coordination                   | 8%     | 5         | ✅     |
| D8  | Search and probabilistic types | 8%     | 5         | ✅     |
| D9  | Persistence                    | 8%     | 5         | ✅     |
| D10 | Replication                    | 8%     | 5         | ✅     |
| D11 | Cluster                        | 8%     | 5         | ✅     |
| D12 | Operations and security        | 8%     | 5         | ✅     |
|     | **Total**                      | 100%   | **60**    |        |

---

## D1 · Model and protocol

### Q-VK-001 · Model and protocol · difficulty 1 · single

Several clients send `INCR visits` at the same time. Why is no increment lost?

- A) Each client locks the key first
- B) The client libraries repeat lost increments
- C) The server runs commands one after the other
- D) Increments are collected and added once per second

<details><summary>Answer</summary>

**C.** One thread runs all commands. An `INCR` reads and writes before the next command starts.

- Why not A: There are no key locks for single commands.
- Why not B: A library cannot see that an increment was lost.
- Why not D: Every command takes effect at once.
- Ref: [modules/01-model-protocol-and-first-server.md](../modules/01-model-protocol-and-first-server.md#2-the-model), https://valkey.io/topics/protocol/

</details>

### Q-VK-002 · Model and protocol · difficulty 2 · scenario

A client has a timeout of 250 ms. It sends `INCRBY balance 10` and gets a timeout error. What do you know?

- A) The server may have run it, run it later, or never got it
- B) The server did not run the command
- C) The server undid the command
- D) The server ran the command

<details><summary>Answer</summary>

**A.** The timeout ends only the waiting of the client. The command can be in a queue on the server.

- Why not B: The server does not know about the timeout and may still run it.
- Why not C: Nothing cancels or undoes a command that was sent.
- Why not D: The request may also have been lost on the way.
- Ref: [modules/01-model-protocol-and-first-server.md](../modules/01-model-protocol-and-first-server.md#6-one-slow-command-stops-everybody), https://valkey.io/topics/protocol/

</details>

### Q-VK-003 · Model and protocol · difficulty 2 · single

What is the main gain of a pipeline?

- A) The server needs less memory
- B) No other client can run a command in between
- C) The commands run in parallel on several threads
- D) The client does not wait for each reply before it sends the next command

<details><summary>Answer</summary>

**D.** A pipeline saves waiting for the network. Several commands travel together, and the replies come together.

- Why not A: The server even has to keep the replies until it has sent them.
- Why not B: Other clients can run commands between them. Only a transaction or a script prevents that.
- Why not C: The commands still run one after the other.
- Ref: [modules/01-model-protocol-and-first-server.md](../modules/01-model-protocol-and-first-server.md#5-pipelines), https://valkey.io/topics/protocol/

</details>

### Q-VK-004 · Model and protocol · difficulty 2 · scenario

Every minute, all requests of a shop stop for two seconds. `COMMANDLOG` shows `KEYS cart:*`. What do you do?

- A) Raise the timeout of the clients
- B) Add a replica for writes
- C) Increase the number of I/O threads
- D) Replace it with `SCAN` or with a set of all carts

<details><summary>Answer</summary>

**D.** `KEYS` walks through all keys while everybody waits. `SCAN` does it in small steps, and a set needs no search at all.

- Why not A: The clients would wait longer, but nothing gets faster.
- Why not B: A replica does not accept writes, and the primary would still wait.
- Why not C: I/O threads read and write the network. The commands themselves run on the main thread.
- Ref: [modules/01-model-protocol-and-first-server.md](../modules/01-model-protocol-and-first-server.md#6-one-slow-command-stops-everybody), https://valkey.io/topics/protocol/

</details>

### Q-VK-005 · Model and protocol · difficulty 3 · single

In RESP a bulk string starts with its length. What does this make possible?

- A) Encryption of the value
- B) Values that contain line breaks or any other bytes
- C) Commands without a reply
- D) Values without a size limit

<details><summary>Answer</summary>

**B.** The reader takes exactly that number of bytes, so it does not have to look for an end mark.

- Why not A: The protocol does not encrypt. TLS does that below it.
- Why not C: Each command still has a reply.
- Why not D: The size of a bulk string has a limit, 512 MB by default.
- Ref: [modules/01-model-protocol-and-first-server.md](../modules/01-model-protocol-and-first-server.md#4-what-travels-over-the-connection), https://valkey.io/topics/protocol/

</details>

## D2 · Data types

### Q-VK-006 · Data types · difficulty 1 · single

You need the ten best players and the place of one player. Which type fits?

- A) HyperLogLog
- B) Hash
- C) List
- D) Sorted set

<details><summary>Answer</summary>

**D.** A sorted set keeps its members ordered by score and answers both questions quickly.

- Why not A: A HyperLogLog only estimates how many different members there are.
- Why not B: A hash has no order.
- Why not C: A list keeps the order of insertion, so each change would need a new sort.
- Ref: [modules/02-data-types-and-encodings.md](../modules/02-data-types-and-encodings.md#4-sorted-sets), https://valkey.io/topics/data-types/

</details>

### Q-VK-007 · Data types · difficulty 2 · scenario

After a release the memory for user hashes doubles. The only change is a new field with a text of about 200 bytes. Why?

- A) Texts are stored twice
- B) The hashes changed from `listpack` to `hashtable`
- C) Fields above 100 bytes are copied to the replicas first
- D) The server created an index for the text

<details><summary>Answer</summary>

**B.** A value above 64 bytes exceeds the limit of the packed form, so the whole hash is converted.

- Why not A: The text is stored once.
- Why not C: Replication does not change the way a hash is stored.
- Why not D: Hashes have no index over their values.
- Ref: [modules/02-data-types-and-encodings.md](../modules/02-data-types-and-encodings.md#7-how-it-is-stored), https://valkey.io/topics/data-types/

</details>

### Q-VK-008 · Data types · difficulty 2 · single

How does a large sorted set find the rank of a member?

- A) It counts all members with a lower score
- B) It goes down a tree and adds the sizes of the subtrees on the left
- C) It asks a second sorted set with the ranks as scores
- D) It stores the rank next to each member

<details><summary>Answer</summary>

**B.** Each inner node of the B+ tree knows how many members are below each child.

- Why not A: That would take a time proportional to the rank.
- Why not C: There is only one sorted set with one tree and one hash table.
- Why not D: One insert at the front would change all stored ranks.
- Ref: [modules/02-data-types-and-encodings.md](../modules/02-data-types-and-encodings.md#how-the-server-finds-a-rank), https://valkey.io/topics/data-types/

</details>

### Q-VK-009 · Data types · difficulty 3 · scenario

A path hash holds rules for `app` and `app/api`. A request for `apple` gets the rule of `app`. What is wrong?

- A) Prefixes are compared by bytes, and the paths have no separator at the end
- B) The path hash must be rebuilt after each insert
- C) `PHPREFIXES` returns random entries
- D) The rule for `apple` has expired

<details><summary>Answer</summary>

**A.** `app` is a prefix of `apple`. With `app/` as the stored path and `apple/` as the query there is no match.

- Why not B: Inserts take effect at once.
- Why not C: It returns the stored prefixes of the query, the longest one first.
- Why not D: There never was a rule for `apple`, and single paths do not expire.
- Ref: [modules/02-data-types-and-encodings.md](../modules/02-data-types-and-encodings.md#5-path-hashes), https://valkey.io/topics/data-types/

</details>

### Q-VK-010 · Data types · difficulty 3 · multi

Which statements about a HyperLogLog are true? Choose all that apply.

- A) It can tell whether one visitor was there
- B) Its result has a standard error of 0.81 %
- C) It needs at most about 12 KB
- D) Two of them can be merged

<details><summary>Answer</summary>

**B, C, D.** It keeps 16,384 small counters, and merging takes the larger counter of each pair.

- Why not A: It does not store the members, so it cannot answer that.
- Ref: [modules/02-data-types-and-encodings.md](../modules/02-data-types-and-encodings.md#6-counting-and-marking), https://valkey.io/topics/data-types/

</details>

## D3 · Memory

### Q-VK-011 · Memory · difficulty 1 · single

`TTL session:7` returns −1. What does it mean?

- A) The command failed
- B) The key does not exist
- C) The key expires in this second
- D) The key has no expiry time

<details><summary>Answer</summary>

**D.** −1 means that the key exists and never expires.

- Why not A: A failed command returns an error, not a number.
- Why not B: A missing key gives −2.
- Why not C: Then the answer would be 0.
- Ref: [modules/03-expiry-eviction-and-memory.md](../modules/03-expiry-eviction-and-memory.md#1-expiry-times), https://valkey.io/topics/lru-cache/

</details>

### Q-VK-012 · Memory · difficulty 2 · scenario

Sessions are created with `EX 1800`. After some days there are millions of keys without an expiry time. What is the likely cause?

- A) The server was restarted
- B) Another part of the code updates sessions with a plain `SET`
- C) The background cycle is turned off
- D) `INCR` on a counter removed the time

<details><summary>Answer</summary>

**B.** `SET` replaces the value and removes the expiry time unless it has `KEEPTTL` or a new time.

- Why not A: The moment of expiry is saved with the data.
- Why not C: Then the keys would still have an expiry time and would not be readable.
- Why not D: `INCR` keeps the time.
- Ref: [modules/03-expiry-eviction-and-memory.md](../modules/03-expiry-eviction-and-memory.md#1-expiry-times), https://valkey.io/topics/lru-cache/

</details>

### Q-VK-013 · Memory · difficulty 2 · scenario

A server holds a cache and also locks. The policy is `allkeys-lru`. What can go wrong?

- A) Locks can be evicted while their owner still works
- B) Writes fail as soon as the memory is full
- C) Locks cannot have an expiry time any more
- D) The cache is never evicted

<details><summary>Answer</summary>

**A.** Under an `allkeys` policy every key can go, also a lock. Then a second client gets the lock.

- Why not B: That is `noeviction`. Here the server removes keys.
- Why not C: Expiry and eviction are independent.
- Why not D: The cache is evicted like all other keys.
- Ref: [modules/03-expiry-eviction-and-memory.md](../modules/03-expiry-eviction-and-memory.md#3-when-the-memory-is-full), https://valkey.io/topics/lru-cache/

</details>

### Q-VK-014 · Memory · difficulty 3 · single

Why does LFU keep popular keys during a large export, while LRU drops them?

- A) LFU uses more samples
- B) LFU compares how often keys were used, and exported keys were used once
- C) LFU ignores all keys that are read by a scan
- D) LFU never evicts keys without an expiry time

<details><summary>Answer</summary>

**B.** For LRU the exported keys are the freshest ones. For LFU their counter is near the start value.

- Why not A: Both use `maxmemory-samples`.
- Why not C: It does not know who reads a key.
- Why not D: That depends on `volatile` or `allkeys`, not on LFU.
- Ref: [modules/03-expiry-eviction-and-memory.md](../modules/03-expiry-eviction-and-memory.md#lru-or-lfu), https://valkey.io/topics/lru-cache/

</details>

### Q-VK-015 · Memory · difficulty 3 · ordering

Put the steps of one eviction in the right order: (1) take the best candidate that still exists from the pool, (2) free its memory in another thread, (3) compare the used memory with the limit, (4) sample random keys and offer them to the pool.

- A) 3, 4, 1, 2
- B) 3, 1, 4, 2
- C) 4, 3, 1, 2
- D) 1, 3, 4, 2

<details><summary>Answer</summary>

**A.** The server first checks the limit, then fills the pool with samples, takes the best one, and lets another thread free the value.

- Why not B: The pool gets new samples before the choice.
- Why not C: Without a check it would sample although there is enough memory.
- Why not D: A key is not chosen before the server knows that it needs memory.
- Ref: [modules/03-expiry-eviction-and-memory.md](../modules/03-expiry-eviction-and-memory.md#4-how-the-server-chooses), https://valkey.io/topics/lru-cache/

</details>

## D4 · Caching

### Q-VK-016 · Caching · difficulty 1 · single

In cache-aside, what does a program do after it has changed a row in the database?

- A) It waits until the key expires
- B) It clears the whole cache
- C) It removes the key after the commit
- D) It writes the new value to the cache before the commit

<details><summary>Answer</summary>

**C.** The next reader loads the present value. Removing works in any order of several writers.

- Why not A: Until then all readers get the old value.
- Why not B: That empties the cache for all other keys, too.
- Why not D: If the transaction fails, the cache holds a value that never existed.
- Ref: [modules/04-caching.md](../modules/04-caching.md#2-four-ways-to-fill-it), https://valkey.io/topics/client-side-caching/

</details>

### Q-VK-017 · Caching · difficulty 2 · scenario

A reader loads a price, then a writer changes it and removes the key, then the reader stores the old price. How do you prevent that?

- A) Remove the key before the commit
- B) Use a longer expiry time
- C) Store only if the lease of the reader is still under the key
- D) Read the price twice

<details><summary>Answer</summary>

**C.** The writer removes the lease together with the key, so `SET … IFEQ` of the slow reader fails.

- Why not A: Then a reader can load the old value between the removal and the commit.
- Why not B: The old price would then stay even longer.
- Why not D: The change can also come after the second read.
- Ref: [modules/04-caching.md](../modules/04-caching.md#3-old-values-and-the-lease), https://valkey.io/topics/client-side-caching/

</details>

### Q-VK-018 · Caching · difficulty 2 · scenario

A product page is loaded in 3 seconds and read 2,000 times per second. When its key expires, the database fails. What helps most directly?

- A) More replicas of Valkey
- B) A larger `maxmemory`
- C) `KEEPTTL` on each read
- D) A lease, so that one reader loads and the others wait or get the old copy

<details><summary>Answer</summary>

**D.** Without a lease about 6,000 requests would start the same load within 3 seconds.

- Why not A: The missing value is missing on every replica.
- Why not B: The key expired; it was not evicted.
- Why not C: A read does not change the expiry time, and `KEEPTTL` belongs to `SET`.
- Ref: [modules/04-caching.md](../modules/04-caching.md#3-old-values-and-the-lease), https://valkey.io/topics/client-side-caching/

</details>

### Q-VK-019 · Caching · difficulty 3 · single

A client with tracking in the default mode has read `user:1`. Another client changes it three times. How many messages arrive?

- A) Three
- B) None, because the client has to ask
- C) One for each client that is connected
- D) One

<details><summary>Answer</summary>

**D.** After the first message the server forgets the key for this client until the client reads it again.

- Why not A: That happens in the broadcast mode.
- Why not B: The server sends the message without being asked.
- Why not C: Only clients that have read the key get a message.
- Ref: [modules/04-caching.md](../modules/04-caching.md#6-a-cache-inside-your-program), https://valkey.io/topics/client-side-caching/

</details>

### Q-VK-020 · Caching · difficulty 3 · multi

What does `HOTKEYS GET` report? Choose all that apply.

- A) Only keys that exist
- B) The last completed window
- C) Values for the whole cluster
- D) Estimates based on a sample

<details><summary>Answer</summary>

**B, D.** It shows a finished window, and by default only 1 % of the accesses are counted and scaled up.

- Why not A: Requests for missing keys count, too.
- Why not C: Each node reports only its own traffic.
- Ref: [modules/04-caching.md](../modules/04-caching.md#7-find-the-hot-keys), https://valkey.io/topics/client-side-caching/

</details>

## D5 · Transactions and scripts

### Q-VK-021 · Transactions and scripts · difficulty 1 · single

The second of three commands in a transaction fails while it runs. What happens?

- A) The first and the third take effect
- B) All three are undone
- C) Only the first takes effect
- D) `EXEC` repeats the transaction

<details><summary>Answer</summary>

**A.** There is no rollback, and the server goes on after an error.

- Why not B: Valkey cannot undo commands.
- Why not C: The server does not stop at the error.
- Why not D: The server never repeats on its own.
- Ref: [modules/05-transactions-scripts-and-functions.md](../modules/05-transactions-scripts-and-functions.md#1-multi-and-exec), https://valkey.io/topics/transactions/

</details>

### Q-VK-022 · Transactions and scripts · difficulty 2 · single

`EXEC` returns null. What should the program do?

- A) Report an error to the user
- B) Send `EXEC` again
- C) Read the data again and start from the beginning
- D) Nothing, the transaction ran

<details><summary>Answer</summary>

**C.** A watched key changed or a condition did not hold. The decision was made with old data.

- Why not A: It is a normal result under competition.
- Why not B: The collected commands are gone, and they were based on old data.
- Why not D: Null means that no command ran.
- Ref: [modules/05-transactions-scripts-and-functions.md](../modules/05-transactions-scripts-and-functions.md#watch), https://valkey.io/topics/transactions/

</details>

### Q-VK-023 · Transactions and scripts · difficulty 2 · scenario

A web server handles 200 requests at once over one shared connection and uses `WATCH`. Sometimes a check is ignored. Why?

- A) `WATCH` needs RESP2
- B) The `EXEC` of another request on the same connection ended the watching
- C) `WATCH` works only with one key
- D) The keys are on a replica

<details><summary>Answer</summary>

**B.** Watched keys belong to the connection, not to the request.

- Why not A: It works with both versions of the protocol.
- Why not C: It accepts any number of keys.
- Why not D: A write to a replica would fail instead of being ignored.
- Ref: [modules/05-transactions-scripts-and-functions.md](../modules/05-transactions-scripts-and-functions.md#watch), https://valkey.io/topics/transactions/

</details>

### Q-VK-024 · Transactions and scripts · difficulty 3 · multi

Which statements about functions are true? Choose all that apply.

- A) They run beside other commands on a second thread
- B) They are saved together with the data
- C) A failed function undoes its writes
- D) With `no-writes` they can run on a replica

<details><summary>Answer</summary>

**B, D.** The server saves and replicates libraries. The flag promises that the function only reads.

- Why not A: They run on the main thread, and everybody waits.
- Why not C: Writes before the error stay.
- Ref: [modules/05-transactions-scripts-and-functions.md](../modules/05-transactions-scripts-and-functions.md#4-functions), https://valkey.io/topics/transactions/

</details>

### Q-VK-025 · Transactions and scripts · difficulty 3 · scenario

A script loops over two million keys and deletes some. `SCRIPT KILL` answers `UNKILLABLE`. What is left?

- A) `CLIENT KILL` for the caller
- B) A failover makes the script stop and keeps all data
- C) Wait until it ends, or `SHUTDOWN NOSAVE` with a loss of data
- D) `FLUSHALL`

<details><summary>Answer</summary>

**C.** A script that has written something cannot be stopped without leaving half of its work.

- Why not A: The script goes on without its caller.
- Why not B: The replica takes over, but writes that did not reach it are lost.
- Why not D: It gets `BUSY` like all normal commands.
- Ref: [modules/05-transactions-scripts-and-functions.md](../modules/05-transactions-scripts-and-functions.md#5-do-not-stop-the-server), https://valkey.io/topics/transactions/

</details>

## D6 · Messaging

### Q-VK-026 · Messaging · difficulty 1 · single

A service publishes a message with `PUBLISH`, and the reply is 0. What does this mean?

- A) Nobody listened, and the message is gone
- B) The message was sent to all replicas
- C) The message waits for the next listener
- D) The server refused the message

<details><summary>Answer</summary>

**A.** The reply is the number of receivers, and the server keeps nothing.

- Why not B: The number counts clients of this server, not replicas.
- Why not C: Pub/Sub has no storage.
- Why not D: Then the reply would be an error.
- Ref: [modules/06-pubsub-streams-and-queues.md](../modules/06-pubsub-streams-and-queues.md#2-pubsub), https://valkey.io/topics/streams-intro/

</details>

### Q-VK-027 · Messaging · difficulty 2 · ordering

A worker dies with an unconfirmed entry. Put the next steps in order: (1) another worker calls `XAUTOCLAIM`, (2) the idle time passes, (3) the entry is confirmed, (4) the counter of the entry goes from 1 to 2.

- A) 4, 2, 1, 3
- B) 2, 4, 1, 3
- C) 2, 1, 4, 3
- D) 1, 2, 3, 4

<details><summary>Answer</summary>

**C.** Only entries that were idle long enough are handed over. The handover raises the counter, and the new owner confirms after the work.

- Why not A: The death of a worker changes nothing in the group.
- Why not B: The counter changes with the handover, not before.
- Why not D: Before the idle time `XAUTOCLAIM` returns nothing.
- Ref: [modules/06-pubsub-streams-and-queues.md](../modules/06-pubsub-streams-and-queues.md#4-consumer-groups), https://valkey.io/topics/streams-intro/

</details>

### Q-VK-028 · Messaging · difficulty 2 · scenario

Two groups read one stream. The group `mail` calls `XACKDEL s mail ACKED IDS 1 id` and gets 2. What happened?

- A) The entry was deleted for both groups
- B) The entry was not pending
- C) Two entries were deleted
- D) The entry is confirmed for `mail` and stays, because the other group needs it

<details><summary>Answer</summary>

**D.** With `ACKED` the server deletes only when no group needs the entry.

- Why not A: Then the reply would be 1.
- Why not B: Then the reply would be −1.
- Why not C: The reply holds one code for each ID, not a number of entries.
- Ref: [modules/06-pubsub-streams-and-queues.md](../modules/06-pubsub-streams-and-queues.md#5-keep-the-stream-short), https://valkey.io/topics/streams-intro/

</details>

### Q-VK-029 · Messaging · difficulty 3 · scenario

A stream has `MAXLEN ~ 10000`. All workers were off for two days, and 80,000 entries were added. What do you expect?

- A) Only about the newest 10,000 entries are left, and the others are lost
- B) The server moved old entries to disk
- C) `XADD` failed as soon as 10,000 entries waited
- D) All entries are still there, because they are not confirmed

<details><summary>Answer</summary>

**A.** Trimming does not look at groups or confirmations.

- Why not B: A stream is only in memory.
- Why not C: `XADD` succeeds and removes the oldest entries.
- Why not D: The limit also removes entries that nobody has read.
- Ref: [modules/06-pubsub-streams-and-queues.md](../modules/06-pubsub-streams-and-queues.md#5-keep-the-stream-short), https://valkey.io/topics/streams-intro/

</details>

### Q-VK-030 · Messaging · difficulty 3 · scenario

Jobs take up to 90 seconds. The workers use `XAUTOCLAIM` with 60,000 ms. Which problem appears?

- A) Jobs are lost
- B) Long jobs are done twice
- C) `XACK` fails for all jobs
- D) The stream blocks new entries

<details><summary>Answer</summary>

**B.** After 60 seconds another worker takes the entry over while the first one still works.

- Why not A: Unconfirmed entries stay in the list.
- Why not C: The confirmation works; it does not matter who sends it.
- Why not D: Adding does not depend on the workers.
- Ref: [modules/06-pubsub-streams-and-queues.md](../modules/06-pubsub-streams-and-queues.md#4-consumer-groups), https://valkey.io/topics/streams-intro/

</details>

## D7 · Coordination

### Q-VK-031 · Coordination · difficulty 1 · single

Why should a client not release a lock with `DEL`?

- A) It could delete the lock that another client has taken in the meantime
- B) `DEL` does not work on keys with an end
- C) `DEL` is not sent to replicas
- D) `DEL` is slower than `DELIFEQ`

<details><summary>Answer</summary>

**A.** The own lock may have expired. `DELIFEQ` compares the value first.

- Why not B: It deletes any key.
- Why not C: Every write goes to the replicas.
- Why not D: The speed is about the same.
- Ref: [modules/07-locks-rate-limits-and-idempotency.md](../modules/07-locks-rate-limits-and-idempotency.md#1-a-lock), https://valkey.io/topics/distlock/

</details>

### Q-VK-032 · Coordination · difficulty 2 · single

What makes a fencing token effective?

- A) The data refuses a write with a lower token than the highest one it has seen
- B) The client checks the token before it writes
- C) The token is a random value
- D) The token expires with the lock

<details><summary>Answer</summary>

**A.** Only the place of the write can stop a client that does not know it is late.

- Why not B: The client can stand still after the check.
- Why not C: Random values have no order, so nobody can say which one is older.
- Why not D: The end of the lock does not reach a sleeping client.
- Ref: [modules/07-locks-rate-limits-and-idempotency.md](../modules/07-locks-rate-limits-and-idempotency.md#2-the-holder-that-sleeps), https://valkey.io/topics/distlock/

</details>

### Q-VK-033 · Coordination · difficulty 2 · scenario

`INCREX limit:ada EX 60 ENX UBOUND 100` returns `[100, 0]`. What does it mean?

- A) The first request of a new window
- B) The counter was reset
- C) The request is refused, and the window keeps its end
- D) The request is allowed as number 100

<details><summary>Answer</summary>

**C.** Nothing was added, because the limit is reached. A refused call does not change the end.

- Why not A: Then the reply would be `[1, 1]`.
- Why not B: Then the value would be small again.
- Why not D: Then the second number would be 1.
- Ref: [modules/07-locks-rate-limits-and-idempotency.md](../modules/07-locks-rate-limits-and-idempotency.md#fixed-window), https://valkey.io/topics/distlock/

</details>

### Q-VK-034 · Coordination · difficulty 3 · scenario

GCRA runs with an interval of 200 ms and a burst of 3. An idle caller sends five requests at once. What happens?

- A) Three are allowed, and the others learn that they have to wait 200 ms
- B) Five are refused
- C) One is allowed
- D) All five are allowed

<details><summary>Answer</summary>

**A.** The burst is three. The next one is allowed 200 ms after the first.

- Why not B: An idle caller always has its full burst.
- Why not C: That would be a burst of one.
- Why not D: That would need a burst of five.
- Ref: [modules/07-locks-rate-limits-and-idempotency.md](../modules/07-locks-rate-limits-and-idempotency.md#gcra), https://valkey.io/topics/distlock/

</details>

### Q-VK-035 · Coordination · difficulty 3 · multi

A server uses an idempotency key in Valkey. The effect is a payment at a provider or a row in its own database. The server dies after the effect and before it stores the answer. Which measures prevent a second effect? Choose all that apply.

- A) For the payment: sending the same key to the provider
- B) A longer time for the stored answer
- C) Redlock on five servers
- D) For the row: storing the key with a unique index in the same transaction

<details><summary>Answer</summary>

**A, D.** The place of the effect must recognize the repetition.

- Why not B: There is no answer that could live longer.
- Why not C: The lock ends or is freed, and then the repetition runs.
- Ref: [modules/07-locks-rate-limits-and-idempotency.md](../modules/07-locks-rate-limits-and-idempotency.md#5-do-it-once), https://valkey.io/topics/distlock/

</details>

## D8 · Search and probabilistic types

### Q-VK-036 · Search and probabilistic types · difficulty 1 · single

A Bloom filter answers "no" for an ID. What do you know?

- A) The filter is full
- B) The ID was deleted
- C) The ID was surely not added
- D) The ID was probably not added

<details><summary>Answer</summary>

**C.** Adding sets bits that never go back. A missing bit proves that the item was not added.

- Why not A: A full filter says yes too often.
- Why not B: Items cannot be deleted.
- Why not D: "Probably" belongs to the answer yes.
- Ref: [modules/08-json-bloom-filters-and-search.md](../modules/08-json-bloom-filters-and-search.md#2-bloom-filters), https://valkey.io/topics/search/

</details>

### Q-VK-037 · Search and probabilistic types · difficulty 2 · scenario

Right after `FT.CREATE` on two million existing keys, a search returns only a few results and no error. Why?

- A) The keys are on a replica
- B) Search needs a restart
- C) The index still reads the old keys in the background
- D) The prefix is wrong

<details><summary>Answer</summary>

**C.** The backfill runs after the command returns. `FT.INFO` shows its state.

- Why not A: Each server indexes its own keys.
- Why not B: The index works at once.
- Why not D: Then there would be no results at all.
- Ref: [modules/08-json-bloom-filters-and-search.md](../modules/08-json-bloom-filters-and-search.md#3-an-index-over-your-keys), https://valkey.io/topics/search/

</details>

### Q-VK-038 · Search and probabilistic types · difficulty 2 · single

Which field type fits an order number such as `A-1042`?

- A) `NUMERIC`
- B) `VECTOR`
- C) `TAG`
- D) `TEXT`

<details><summary>Answer</summary>

**C.** A tag is compared as a whole.

- Why not A: It is not a number.
- Why not B: There is no meaning to compare.
- Why not D: It would be split at the hyphen.
- Ref: [modules/08-json-bloom-filters-and-search.md](../modules/08-json-bloom-filters-and-search.md#3-an-index-over-your-keys), https://valkey.io/topics/search/

</details>

### Q-VK-039 · Search and probabilistic types · difficulty 3 · scenario

An `HNSW` index answers fast, but the team suspects that good results are missing. What is the best next step?

- A) Change the metric to `L2`
- B) Raise `EF_RUNTIME` to the maximum
- C) Restart the server
- D) Compare its results with an exact search over a sample

<details><summary>Answer</summary>

**D.** First measure the recall. Then change the search width and measure again.

- Why not A: The metric must fit the model, not the index.
- Why not B: It makes every query slower without knowing whether it was the reason.
- Why not C: The graph is the same after a restart.
- Ref: [modules/08-json-bloom-filters-and-search.md](../modules/08-json-bloom-filters-and-search.md#4-vectors), https://valkey.io/topics/search/

</details>

### Q-VK-040 · Search and probabilistic types · difficulty 3 · single

With `c` = 60, document X is on place 1 of one list only. Document Y is on place 10 of both lists. Which one wins after reciprocal rank fusion?

- A) X, because it is first
- B) Both are equal
- C) Y, because 2/70 is more than 1/61
- D) It depends on the scores of the searches

<details><summary>Answer</summary>

**C.** 1/61 is about 0.0164 and 2/70 about 0.0286.

- Why not A: One first place gives only 1/61.
- Why not B: The sums differ.
- Why not D: The method ignores the scores.
- Ref: [modules/08-json-bloom-filters-and-search.md](../modules/08-json-bloom-filters-and-search.md#words-and-vectors-together), https://valkey.io/topics/search/

</details>

## D9 · Persistence

### Q-VK-041 · Persistence · difficulty 1 · single

A server uses only the default snapshots. It crashes. What is lost?

- A) All changes since the last snapshot
- B) All data
- C) Nothing
- D) At most one second

<details><summary>Answer</summary>

**A.** Between two snapshots changes exist only in memory.

- Why not B: The last file is still there.
- Why not C: That needs a log.
- Why not D: That is about the log with `everysec`, not about snapshots.
- Ref: [modules/09-persistence-and-snapshots.md](../modules/09-persistence-and-snapshots.md#1-what-can-you-lose), https://valkey.io/topics/persistence/

</details>

### Q-VK-042 · Persistence · difficulty 2 · scenario

You add `appendonly yes` to the configuration file of a server that has only a snapshot, and restart it. What happens?

- A) It starts empty
- B) It loads the snapshot and starts a log
- C) It loads the snapshot and ignores the setting
- D) It refuses to start

<details><summary>Answer</summary>

**A.** With the log turned on, the server looks only for the log. There is none.

- Why not B: This happens only with `CONFIG SET` on the running server.
- Why not C: The setting decides what is loaded.
- Why not D: A missing log is not an error.
- Ref: [modules/09-persistence-and-snapshots.md](../modules/09-persistence-and-snapshots.md#turn-on-the-log-without-losing-everything), https://valkey.io/topics/persistence/

</details>

### Q-VK-043 · Persistence · difficulty 2 · single

All writes fail with `MISCONF`, reading works. What is the usual reason?

- A) The server is a replica
- B) `maxmemory` is reached
- C) The last background save failed, for example because the disk is full
- D) A script runs

<details><summary>Answer</summary>

**C.** The server refuses writes so that somebody notices the missing snapshot.

- Why not A: That error starts with `READONLY`.
- Why not B: That error starts with `OOM`.
- Why not D: That error starts with `BUSY`.
- Ref: [modules/09-persistence-and-snapshots.md](../modules/09-persistence-and-snapshots.md#2-the-snapshot-rdb), https://valkey.io/topics/persistence/

</details>

### Q-VK-044 · Persistence · difficulty 3 · multi

Which statements about forkless snapshots are true? Choose all that apply.

- A) The rewrite of the log also works without `fork()`
- B) They are on by default in 9.2
- C) A write to a key that is not saved yet can wait
- D) A module without support makes the server use `fork()`

<details><summary>Answer</summary>

**C, D.** The old value must be saved first. And every loaded module must declare its support.

- Why not A: It still uses `fork()`.
- Why not B: Two settings are needed, one of them at the start.
- Ref: [modules/09-persistence-and-snapshots.md](../modules/09-persistence-and-snapshots.md#without-a-copy-since-92), https://valkey.io/topics/persistence/

</details>

### Q-VK-045 · Persistence · difficulty 3 · ordering

Put the rewrite of the log in order: (1) base and list of files are replaced in one step, (2) a new file for changes is opened, (3) the new base is written in the background, (4) the present file is synced.

- A) 4, 2, 3, 1
- B) 3, 2, 4, 1
- C) 2, 4, 1, 3
- D) 4, 3, 1, 2

<details><summary>Answer</summary>

**A.** Changes must have a new place before the base is written, and the old files stay valid until the end.

- Why not B: Changes during the writing of the base would be in the base and in the old file, or in neither.
- Why not C: The switch cannot come before the base exists.
- Why not D: The new file must exist before the switch.
- Ref: [modules/09-persistence-and-snapshots.md](../modules/09-persistence-and-snapshots.md#4-the-append-only-file), https://valkey.io/topics/persistence/

</details>

## D10 · Replication

### Q-VK-046 · Replication · difficulty 1 · single

A client writes to a replica with default settings. What happens?

- A) The write stays only on the replica
- B) The replica sends the write to the primary
- C) The replica becomes the primary
- D) The replica answers `READONLY`

<details><summary>Answer</summary>

**D.** A replica accepts only reads by default.

- Why not A: This would need `replica-read-only no`, which you should not set.
- Why not B: Valkey does not forward writes.
- Why not C: Only a command or a failover does that.
- Ref: [modules/10-replication-and-sentinel.md](../modules/10-replication-and-sentinel.md#1-one-writes-the-others-copy), https://valkey.io/topics/replication/

</details>

### Q-VK-047 · Replication · difficulty 2 · scenario

`WAIT 1 200` returns 0. What is the state of the write before it?

- A) It is on the primary, but no replica has confirmed it in time
- B) It was undone
- C) It is lost
- D) It is on all replicas

<details><summary>Answer</summary>

**A.** `WAIT` only reports. It never takes a write back.

- Why not B: There is no rollback.
- Why not C: It is lost only if the primary dies now.
- Why not D: Nobody knows this. A reply of 0 says only that no confirmation came in time.
- Ref: [modules/10-replication-and-sentinel.md](../modules/10-replication-and-sentinel.md#3-which-writes-can-be-lost), https://valkey.io/topics/replication/

</details>

### Q-VK-048 · Replication · difficulty 2 · single

Five Sentinels, quorum 2. Two of them are cut off together with the primary, which has crashed. What do these two do?

- A) They see the primary as down, but cannot carry out a failover
- B) They stop
- C) They raise the quorum
- D) They promote a replica

<details><summary>Answer</summary>

**A.** Two are enough to agree that it is down. For the failover three of five are needed.

- Why not B: They go on watching.
- Why not C: The quorum is a fixed setting.
- Why not D: A minority can never do that.
- Ref: [modules/10-replication-and-sentinel.md](../modules/10-replication-and-sentinel.md#4-sentinel), https://valkey.io/topics/replication/

</details>

### Q-VK-049 · Replication · difficulty 3 · scenario

A primary runs without persistence and with an automatic restart. It crashes and is back after one second. Which result is the most dangerous?

- A) The clients wait for one second
- B) The replicas refuse the connection
- C) The replicas copy the empty data
- D) Sentinel promotes a replica

<details><summary>Answer</summary>

**C.** The restarted server is a primary without data, and the replicas follow it.

- Why not A: This is harmless.
- Why not B: They connect again at once.
- Why not D: This would save the data, but the break can be too short to be noticed.
- Ref: [modules/10-replication-and-sentinel.md](../modules/10-replication-and-sentinel.md#the-empty-primary), https://valkey.io/topics/replication/

</details>

### Q-VK-050 · Replication · difficulty 3 · scenario

Writes are 5 MB per second. Replicas lose their connection for up to a minute. `repl-backlog-size` is 10 MB. What do you see after such a break?

- A) Partial synchronization
- B) No synchronization
- C) A full copy, because the missing part is larger than the backlog
- D) A failover

<details><summary>Answer</summary>

**C.** 300 MB are missing, and only 10 MB are kept.

- Why not A: It works only for breaks of about two seconds here.
- Why not B: The replica always catches up.
- Why not D: The primary is healthy.
- Ref: [modules/10-replication-and-sentinel.md](../modules/10-replication-and-sentinel.md#2-how-a-replica-catches-up), https://valkey.io/topics/replication/

</details>

## D11 · Cluster

### Q-VK-051 · Cluster · difficulty 1 · single

Which two keys are surely in the same slot?

- A) `cart{1}` and `cart{2}`
- B) `{user:1}:cart` and `{user:1}:profile`
- C) `user:1` and `user:2`
- D) `a{}1` and `a{}2`

<details><summary>Answer</summary>

**B.** Only the part in braces is used, and it is the same.

- Why not A: The tags 1 and 2 differ.
- Why not C: Without braces the whole key counts.
- Why not D: An empty tag does not count, so the whole keys are used.
- Ref: [modules/11-cluster.md](../modules/11-cluster.md#2-keys-that-belong-together), https://valkey.io/topics/cluster-spec/

</details>

### Q-VK-052 · Cluster · difficulty 2 · single

What does the answer `MOVED 3999 10.0.0.2:6379` ask the client to do?

- A) Repeat only this request there and keep the old map
- B) Send the request there and remember the new owner of the slot
- C) Wait until the move is done
- D) Report an error to the user

<details><summary>Answer</summary>

**B.** The slot has a new owner for good, so the map must change.

- Why not A: This is the meaning of `ASK`.
- Why not C: The move is already done.
- Why not D: A cluster client handles this itself.
- Ref: [modules/11-cluster.md](../modules/11-cluster.md#3-how-a-client-finds-the-server), https://valkey.io/topics/cluster-spec/

</details>

### Q-VK-053 · Cluster · difficulty 2 · multi

Which of these fail or change in a cluster? Choose all that apply.

- A) `SCAN` as a way to see all keys
- B) A script that uses only `{42}:a` and `{42}:b`
- C) `INCR` on one key
- D) A transaction over `order:1` and `stock:7`

<details><summary>Answer</summary>

**A, D.** Transactions need one slot. `SCAN` shows only the server that you ask.

- Why not B: Both keys have the same tag.
- Why not C: A command with one key works as before.
- Ref: [modules/11-cluster.md](../modules/11-cluster.md#2-keys-that-belong-together), https://valkey.io/topics/cluster-spec/

</details>

### Q-VK-054 · Cluster · difficulty 3 · scenario

A cluster with six primaries is slow. One of them is at 100 % CPU, and most of its load comes from one key. What helps?

- A) Moving the slot to an empty server
- B) Six more primaries
- C) A hash tag for this key
- D) Keeping the key in the memory of the programs for a short time

<details><summary>Answer</summary>

**D.** The load itself must become smaller or be split. A key always lives on one server.

- Why not A: Then the new server is overloaded.
- Why not B: The key stays on one server.
- Why not C: A tag only chooses the slot.
- Ref: [modules/11-cluster.md](../modules/11-cluster.md#6-hot-slots-and-hot-keys), https://valkey.io/topics/cluster-spec/

</details>

### Q-VK-055 · Cluster · difficulty 3 · scenario

`cluster_state` is `ok`. A new replica was added a second ago. Its primary dies, and nobody takes over. Why?

- A) The replica had not finished its first copy
- B) Replicas never take over by themselves
- C) There are too many primaries
- D) The timeout is too short

<details><summary>Answer</summary>

**A.** A replica that was never connected with complete data is too old to become primary.

- Why not B: They do, with the votes of the primaries.
- Why not C: More primaries make the vote safer.
- Why not D: A short timeout makes the detection faster.
- Ref: [modules/11-cluster.md](../modules/11-cluster.md#5-when-a-server-dies), https://valkey.io/topics/cluster-spec/

</details>

## D12 · Operations and security

### Q-VK-056 · Operations and security · difficulty 1 · single

A user has the rules `~cart:* +@all -@dangerous`. What happens with `FLUSHALL`?

- A) It deletes only `cart:*`
- B) It is refused
- C) It asks for a password
- D) It works, because of `+@all`

<details><summary>Answer</summary>

**B.** The last fitting rule wins, and `FLUSHALL` is in `@dangerous`.

- Why not A: `FLUSHALL` knows no key patterns.
- Why not C: The user is already logged in.
- Why not D: A later rule takes the command away.
- Ref: [modules/12-operations-security-and-migration.md](../modules/12-operations-security-and-migration.md#2-users-and-roles), https://valkey.io/topics/security/

</details>

### Q-VK-057 · Operations and security · difficulty 2 · scenario

Role A has `~shop:* +@read`. Role B has `~cart:* +@write`. A user has both. What does `SET shop:1 x` give?

- A) OK, but only for new keys
- B) An error, because no single role allows the command with this key
- C) An error, because a user can have only one role
- D) OK, because write and `shop:*` are both allowed

<details><summary>Answer</summary>

**B.** Each set of rules is checked alone.

- Why not A: There is no such rule.
- Why not C: Several roles are possible.
- Why not D: Parts of two sets are not combined.
- Ref: [modules/12-operations-security-and-migration.md](../modules/12-operations-security-and-migration.md#2-users-and-roles), https://valkey.io/topics/security/

</details>

### Q-VK-058 · Operations and security · difficulty 2 · single

`COMMANDLOG GET 10 slow` is empty, but the program measures 200 ms per request. What does this tell you?

- A) The log is broken
- B) The commands themselves are quick, so the time is lost before or after them
- C) The keys are too large
- D) The program measures wrongly

<details><summary>Answer</summary>

**B.** The log has only the time of the command. Look at the queue, the machine, the network and the client.

- Why not A: An empty log is normal if no command is above the limit.
- Why not C: Large replies have their own log.
- Why not D: It measures what the user feels.
- Ref: [modules/12-operations-security-and-migration.md](../modules/12-operations-security-and-migration.md#5-finding-the-cause), https://valkey.io/topics/security/

</details>

### Q-VK-059 · Operations and security · difficulty 2 · multi

Which sources can Valkey 9.2 take over by replication? Choose all that apply.

- A) Redis 8.0
- B) Valkey 8.1
- C) Redis OSS 7.2
- D) Redis OSS 6.2

<details><summary>Answer</summary>

**B, C, D.** Valkey continues Redis OSS 7.2 and reads the formats up to it.

- Why not A: Redis changed its data format from 7.4 on.
- Ref: [modules/12-operations-security-and-migration.md](../modules/12-operations-security-and-migration.md#6-a-new-version), https://valkey.io/topics/security/

</details>

### Q-VK-060 · Operations and security · difficulty 3 · scenario

You updated to 9.2 over a replica. After two days you want to go back to 7.2. What decides whether replication back works?

- A) Whether the old server has the same address
- B) The size of the replication buffer
- C) Whether a key uses something that the old format does not know
- D) The number of keys

<details><summary>Answer</summary>

**C.** The primary writes the copy in the older format, and stops at a key that does not fit.

- Why not A: The address does not matter.
- Why not B: It decides between a full and a partial copy.
- Why not D: The number only changes the time.
- Ref: [modules/12-operations-security-and-migration.md](../modules/12-operations-security-and-migration.md#6-a-new-version), https://valkey.io/topics/security/

</details>

## Mock interview (45 minutes)

36 questions, three from each domain. Answer aloud first, then open the answer. Real interviews have no fixed length and no official passing score; the time and the scale below are our own suggestion.

1. [Q-VK-002](#q-vk-002--model-and-protocol--difficulty-2--scenario) · D1 · Timeout after a write
2. [Q-VK-003](#q-vk-003--model-and-protocol--difficulty-2--single) · D1 · What a pipeline saves
3. [Q-VK-004](#q-vk-004--model-and-protocol--difficulty-2--scenario) · D1 · `KEYS` in production
4. [Q-VK-007](#q-vk-007--data-types--difficulty-2--scenario) · D2 · Price of one long field
5. [Q-VK-008](#q-vk-008--data-types--difficulty-2--single) · D2 · Rank in a B+ tree
6. [Q-VK-009](#q-vk-009--data-types--difficulty-3--scenario) · D2 · Prefix without a separator
7. [Q-VK-012](#q-vk-012--memory--difficulty-2--scenario) · D3 · Lost expiry time
8. [Q-VK-013](#q-vk-013--memory--difficulty-2--scenario) · D3 · Locks in a cache
9. [Q-VK-014](#q-vk-014--memory--difficulty-3--single) · D3 · Scan resistance
10. [Q-VK-017](#q-vk-017--caching--difficulty-2--scenario) · D4 · Lease against old values
11. [Q-VK-018](#q-vk-018--caching--difficulty-2--scenario) · D4 · Stampede on one key
12. [Q-VK-019](#q-vk-019--caching--difficulty-3--single) · D4 · Messages of tracking
13. [Q-VK-022](#q-vk-022--transactions-and-scripts--difficulty-2--single) · D5 · Null from `EXEC`
14. [Q-VK-023](#q-vk-023--transactions-and-scripts--difficulty-2--scenario) · D5 · `WATCH` on a shared connection
15. [Q-VK-024](#q-vk-024--transactions-and-scripts--difficulty-3--multi) · D5 · Properties of functions
16. [Q-VK-027](#q-vk-027--messaging--difficulty-2--ordering) · D6 · Taking over an entry
17. [Q-VK-028](#q-vk-028--messaging--difficulty-2--scenario) · D6 · Codes of `XACKDEL`
18. [Q-VK-029](#q-vk-029--messaging--difficulty-3--scenario) · D6 · Trimming unread work
19. [Q-VK-032](#q-vk-032--coordination--difficulty-2--single) · D7 · Where the token is checked
20. [Q-VK-033](#q-vk-033--coordination--difficulty-2--scenario) · D7 · Reply of `INCREX`
21. [Q-VK-034](#q-vk-034--coordination--difficulty-3--scenario) · D7 · Burst in GCRA
22. [Q-VK-037](#q-vk-037--search-and-probabilistic-types--difficulty-2--scenario) · D8 · Backfill
23. [Q-VK-038](#q-vk-038--search-and-probabilistic-types--difficulty-2--single) · D8 · Field type for an ID
24. [Q-VK-039](#q-vk-039--search-and-probabilistic-types--difficulty-3--scenario) · D8 · Measuring recall
25. [Q-VK-042](#q-vk-042--persistence--difficulty-2--scenario) · D9 · Turning on the log
26. [Q-VK-043](#q-vk-043--persistence--difficulty-2--single) · D9 · `MISCONF`
27. [Q-VK-044](#q-vk-044--persistence--difficulty-3--multi) · D9 · Forkless snapshots
28. [Q-VK-047](#q-vk-047--replication--difficulty-2--scenario) · D10 · `WAIT` returns 0
29. [Q-VK-048](#q-vk-048--replication--difficulty-2--single) · D10 · Quorum and majority
30. [Q-VK-049](#q-vk-049--replication--difficulty-3--scenario) · D10 · Empty primary
31. [Q-VK-052](#q-vk-052--cluster--difficulty-2--single) · D11 · `MOVED`
32. [Q-VK-053](#q-vk-053--cluster--difficulty-2--multi) · D11 · What changes
33. [Q-VK-054](#q-vk-054--cluster--difficulty-3--scenario) · D11 · Hot key
34. [Q-VK-057](#q-vk-057--operations-and-security--difficulty-2--scenario) · D12 · Two roles
35. [Q-VK-058](#q-vk-058--operations-and-security--difficulty-2--single) · D12 · Empty log
36. [Q-VK-059](#q-vk-059--operations-and-security--difficulty-2--multi) · D12 · Sources

Score one point for each question that you can also explain. 30 or more: ready. 22 to 29: read the modules of the wrong answers again. Below 22: work through the track once more.

## Scoring key

| Question ID | Domain | Type | Difficulty | Correct answer | Target module |
| --- | --- | --- | --- | --- | --- |
| Q-VK-001 | Model and protocol | single | 1 | C | Module 01 |
| Q-VK-002 | Model and protocol | scenario | 2 | A | Module 01 |
| Q-VK-003 | Model and protocol | single | 2 | D | Module 01 |
| Q-VK-004 | Model and protocol | scenario | 2 | D | Module 01 |
| Q-VK-005 | Model and protocol | single | 3 | B | Module 01 |
| Q-VK-006 | Data types | single | 1 | D | Module 02 |
| Q-VK-007 | Data types | scenario | 2 | B | Module 02 |
| Q-VK-008 | Data types | single | 2 | B | Module 02 |
| Q-VK-009 | Data types | scenario | 3 | A | Module 02 |
| Q-VK-010 | Data types | multi | 3 | B, C, D | Module 02 |
| Q-VK-011 | Memory | single | 1 | D | Module 03 |
| Q-VK-012 | Memory | scenario | 2 | B | Module 03 |
| Q-VK-013 | Memory | scenario | 2 | A | Module 03 |
| Q-VK-014 | Memory | single | 3 | B | Module 03 |
| Q-VK-015 | Memory | ordering | 3 | A | Module 03 |
| Q-VK-016 | Caching | single | 1 | C | Module 04 |
| Q-VK-017 | Caching | scenario | 2 | C | Module 04 |
| Q-VK-018 | Caching | scenario | 2 | D | Module 04 |
| Q-VK-019 | Caching | single | 3 | D | Module 04 |
| Q-VK-020 | Caching | multi | 3 | B, D | Module 04 |
| Q-VK-021 | Transactions and scripts | single | 1 | A | Module 05 |
| Q-VK-022 | Transactions and scripts | single | 2 | C | Module 05 |
| Q-VK-023 | Transactions and scripts | scenario | 2 | B | Module 05 |
| Q-VK-024 | Transactions and scripts | multi | 3 | B, D | Module 05 |
| Q-VK-025 | Transactions and scripts | scenario | 3 | C | Module 05 |
| Q-VK-026 | Messaging | single | 1 | A | Module 06 |
| Q-VK-027 | Messaging | ordering | 2 | C | Module 06 |
| Q-VK-028 | Messaging | scenario | 2 | D | Module 06 |
| Q-VK-029 | Messaging | scenario | 3 | A | Module 06 |
| Q-VK-030 | Messaging | scenario | 3 | B | Module 06 |
| Q-VK-031 | Coordination | single | 1 | A | Module 07 |
| Q-VK-032 | Coordination | single | 2 | A | Module 07 |
| Q-VK-033 | Coordination | scenario | 2 | C | Module 07 |
| Q-VK-034 | Coordination | scenario | 3 | A | Module 07 |
| Q-VK-035 | Coordination | multi | 3 | A, D | Module 07 |
| Q-VK-036 | Search and probabilistic types | single | 1 | C | Module 08 |
| Q-VK-037 | Search and probabilistic types | scenario | 2 | C | Module 08 |
| Q-VK-038 | Search and probabilistic types | single | 2 | C | Module 08 |
| Q-VK-039 | Search and probabilistic types | scenario | 3 | D | Module 08 |
| Q-VK-040 | Search and probabilistic types | single | 3 | C | Module 08 |
| Q-VK-041 | Persistence | single | 1 | A | Module 09 |
| Q-VK-042 | Persistence | scenario | 2 | A | Module 09 |
| Q-VK-043 | Persistence | single | 2 | C | Module 09 |
| Q-VK-044 | Persistence | multi | 3 | C, D | Module 09 |
| Q-VK-045 | Persistence | ordering | 3 | A | Module 09 |
| Q-VK-046 | Replication | single | 1 | D | Module 10 |
| Q-VK-047 | Replication | scenario | 2 | A | Module 10 |
| Q-VK-048 | Replication | single | 2 | A | Module 10 |
| Q-VK-049 | Replication | scenario | 3 | C | Module 10 |
| Q-VK-050 | Replication | scenario | 3 | C | Module 10 |
| Q-VK-051 | Cluster | single | 1 | B | Module 11 |
| Q-VK-052 | Cluster | single | 2 | B | Module 11 |
| Q-VK-053 | Cluster | multi | 2 | A, D | Module 11 |
| Q-VK-054 | Cluster | scenario | 3 | D | Module 11 |
| Q-VK-055 | Cluster | scenario | 3 | A | Module 11 |
| Q-VK-056 | Operations and security | single | 1 | B | Module 12 |
| Q-VK-057 | Operations and security | scenario | 2 | B | Module 12 |
| Q-VK-058 | Operations and security | single | 2 | B | Module 12 |
| Q-VK-059 | Operations and security | multi | 2 | B, C, D | Module 12 |
| Q-VK-060 | Operations and security | scenario | 3 | C | Module 12 |
