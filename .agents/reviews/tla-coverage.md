# Review: coverage of the TLA-ts models

The operator said on 2026-12-25 that many models look incomplete. The number of lines is a bad measure, because the logic lives in the imported class. This review measures instead which public methods of a modelled class no action calls, and whether any model checks liveness.

On 2026-12-26, 112 of 327 positive models did not call at least one public method, and no model checked liveness. Many of these methods are getters. The first batch takes methods that change the state and can break the invariant of the model.

## First batch (2026-12-26)

| Model | What was missing | Result |
| :-- | :-- | :-- |
| data-systems `06-aries-recovery` | `checkpoint`, a free order of the steps | **Found a bug** in all three languages and in the pseudocode: a transaction that was open at the checkpoint and wrote nothing after it was not rolled back. The checkpoint now stores the table of open transactions |
| distributed-systems `07-raft-log-replication` (new) | `handleAppendEntries` was called by no model | **Found two bugs** in all three languages: a follower committed entries that the leader had not verified, and a candidate did not step down for the leader of its own term. The oracles of the property tests in Python and Scala and one Scala assertion expected the wrong commit index. They now follow Figure 2 of the Raft paper |
| distributed-systems `13-pbft-node`, `13-pbft-equivocation` (new) | `handlePrePrepare` stored nothing, and the caller gave the expected digest | **Found a bug** in all three languages: a prepare of the primary counted as one of the 2f prepares, so a faulty primary could make two replicas prepared for different digests. A node was also committed without being prepared, and two tests expected that |
| aws `09-sqs-batch` (new) | batches larger than one, `redriveDlq` with the clock of the model | **Found a bug**: a message that did not fit into the batch was hidden for the whole visibility timeout although nobody had received it |
| cloudflare `06-durable-object-transaction`, `06-durable-object-alarm` | another request during a transaction, a handler that throws | **Found two bugs**: a rollback restored a copy of the whole storage and removed the commit of another request, and a failed alarm was forgotten although the module says that the platform retries it |
| azure `09-keyvault-vault-name` (new) | `deleteVault`, `recreateVault`, `recoverVault` | **Found a bug**: without purge protection, a new vault took the name of the soft-deleted one and got its secrets. A vault can now also be purged and expires after the retention window |
| aws `07-aurora-gossip` (new) | `peerGossipRepair` | **Found a bug**: the repair copied records from nodes that were offline |
| system-design `24-wallet-event-replication` (new) | `applyReplicatedEvents` | A follower accepted events after a gap and could then skip the missing ones. The cluster of the example never makes a gap. The follower now refuses it |
| data-systems `05-mvcc-snapshot` | `abort`, a later reader | New invariant and seeded bug |
| data-systems `03-mini-lsm` | `flush` | Holds |
| containers `03-memory-cgroup-limit` | The model made a new group for each step, so no state was checked; `free` | Rewritten, with a second invariant |
| redis `04-near-cache`, `04-write-behind`, `07-idempotency` | loss of the connection, `crash`, `abort` | New actions and seeded bugs |
| terraform `06-state-lock-cas` | `forceUnlock` | New action and seeded bug |
| azure `06-servicebus-lock` | `complete`, also after the lock ended | New invariant and seeded bug |

New models check liveness: redis `06-stream-recovery` (an entry of a crashed consumer is handled), azure `06-servicebus-settles` (a message does not circulate forever), and github-actions `10-group-drains` (no run waits forever). Each names its fairness assumption.

## Second batch (2026-12-26)

| Model | What was missing | Result |
| :-- | :-- | :-- |
| distributed-systems `05-abd-write` (new) | `write` | Holds |
| redis `03-scan-resize` (new) | `resize`, `insert`, `remove` during a pass | Holds |
| valkey `06-stream-trim` (new) | `trim`, `acknowledge` | Holds |
| system-design `19-hotel-cdc-cache` (new) | `flushCdcToCache`, `confirmPayment` | Holds |
| azure `09-keyvault-vault-name` | A purged vault was in the same state as a live one, so its secrets API answered. The second reader found it | **Bug fixed**: a vault is now live, deleted or gone. New invariant and seeded bug |

The second reader (Antigravity Neon, medium effort) checked the changes of both batches. Three findings about the merged changes were confirmed and corrected: the state of the purged vault, a sentence in the Raft module that let the commit index go back, and the Durable Object module, which did not say that another request can commit only during an asynchronous transaction. The review of the second batch found that `deleteVault` accepted a vault that did not exist, and that the hotel model tested a late payment only directly after the cancellation. Both are corrected.

## Third batch (2026-12-26)

This batch takes all methods that change the state and had no model after the second batch.

| Model | What was missing | Result |
| :-- | :-- | :-- |
| data-systems `05-ssi-pivot` (new) | `recordRwEdge` | **Found a bug** in all three languages: a pivot was missed when its incoming edge came first, because only the writer of the new edge was checked |
| cloudflare `06-durable-object-gates` (new) | `executeWithGates` | **Found a bug**: a request whose external I/O failed counted as active for ever |
| containers `02-pid1-namespace` (new) | `sendSignal`, `exit` of PID 1 | **Found three bugs**: processes lived on after the end of PID 1, `SIGKILL` changed the exit code of ended processes, and tini sent the signal also to adopted orphans. Checked against `pid_namespaces(7)` and the source of tini |
| containers `06-oci-delete` (new) | `delete` | **Found two bugs**: a container could be deleted twice and while it was being created. Checked against the OCI runtime specification |
| system-design `23-friend-removal` (new) | `removeFriend`, a new connection | **Found a bug**: a new session kept the subscriptions of the old one, so a friend removed while offline stayed visible |
| system-design `21-leaderboard-increments`, `25-hitl-queue`, `26-tenant-credit`, `31-doc-properties` (new) | `incrementScore`; `drainHitlQueue`, `recordHumanAuditOutcome`; `credit`; `setProperty` | Hold |
| networking `05-udp-receive-queue` (new) | `read` | Holds |
| cloudflare `08-r2-put-during-upload` (new), `05-kv-edge-cache`, `06-durable-object-alarm` | `put`; `delete`; `deleteAlarm` | Hold |
| mongodb `09-chunk-move` | `split` during a move | Holds |
| nodejs `02-mini-loop-phases` (new) | `completeIo`, `setImmediate`, `onClose` | Holds |
| terraform `01-dag-edge-removal` (new) | `removeEdge` | Holds |
| kubernetes `02-etcd-quota` | `compact` did nothing, `defrag` freed a fixed share and ended the alarm | **Fixed**: compaction frees versions, defragmentation shrinks the file, and only `disarmAlarm` ends the alarm. Deletes work during the alarm. Checked against the etcd maintenance guide |

## State after the third batch

A public method counts here if its body looks like a change of state (an assignment to a field, or a call such as `push` or `set`) and no model that imports the class calls it. There were 69 before the first batch, 46 after the second and 27 after the third. The search uses text patterns, so it also finds methods that only fill a local list. The remaining 27 need no model of their own:

- `RaftServer.replicateCommand`: the replication model gives the leader a fixed log.
- `ServiceBusQueue.lockHead`, `RollbackLockManager.setState`, `EventSourcedWalletMachineCore.processShardLegCommand`, and `performMicrotaskCheckpoint`, `pickTask` and `updateTheRendering` of `EventLoopModel`: other methods call them, and the models call those.
- `WalFpiTracker.promote` only counts.
- `FakeClock.set` is a helper. `readNaive`, `rpop`, `unfencedWrite` and `queryNaiveRawCoordinates` show a wrong design on purpose.
- The rest only reads and fills a local list, for example `getTopK`, `queryPrefix`, `mgetActiveLocations`, `subgraphForTargets` and `toMermaid`.
