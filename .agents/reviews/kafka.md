# Review: technologies/kafka

State: all 14 modules, both question banks and the demo project are written. Antigravity Neon: `verdict: pass` for all modules, banks and the demo, except one sentence of module 14 that was corrected after its verdict. Opus: `verdict: pass`, based on the checks below. The operator's review is open.

## Who produced what

| Part | Author | Checked by |
| --- | --- | --- |
| Modules, TypeScript code, tests, TLA-ts specs, compose files | Opus | hermetic tests, live tests, Neon |
| Question banks | drafts by Gemini Helium from the text of the modules; Opus selected, corrected and assembled them | schema check, Neon |
| Python and Scala ports of the algorithms | cheap tier through the agent hub; for modules 10 to 14 Gemini Helium printed the code, because the hub worker could not write to this worktree | Opus read every file and reran pytest, mypy, ruff, the Scala tests and scalafmt |

## Neon findings

| Module | Verdict | Resolution |
| --- | --- | --- |
| 01 | changes needed, 8 findings | 7 applied. Rejected: "Node autocommit defaults to false"; the live test shows it is on. No second verdict yet. |
| 02 | changes needed twice | All findings of both rounds applied. The second round of the first half timed out. |
| 03 | changes needed | Applied. Rejected: "an unknown producer must start at sequence 0"; `ProducerAppendInfo` allows an exception, which now has a test. No second verdict yet. |
| 04 | changes needed, 20 findings in four parts | Applied. Rejected: "`stream.process` does not exist"; it is in the type definitions of the pinned version. No second verdict yet. |
| 05 | changes needed, 22 findings in four parts | Applied, except its repeated claim that `min.insync.replicas` does not hold back the high watermark. `maybeIncrementLeaderHW` in the broker source stops below the minimum, and the failover test shows it. No second verdict yet. |
| 06 | changes needed, 25 findings in five parts | Applied. Rejected: "all clients default to `read_uncommitted`" (librdkafka and `@platformatic/kafka` default to `read_committed`), and findings about sections that were only missing from the excerpt. No second verdict yet. |
| 07 | changes needed, 20 findings in four parts | Applied; the wrong course of events in Case 2 was a real error. Rejected: "`share.delivery.count.limit` is not a group setting"; the 4.4 group reference lists it and the live test sets it. No second verdict yet. |
| 08 | changes needed, 25 findings in five parts | Applied. Notable: a renamed field passes the check when both names have defaults. No second verdict yet. |
| 09 | changes needed, 44 findings in six parts | Applied, among them wrong claims about the size of large values, the version of offset changes and the pseudocode for deleted rows. No second verdict yet. |
| 10 | changes needed, 39 findings in six parts | Applied, except: "a shared `KGroupedStream` always creates two repartition topics" (only without a name, now a test), "`max.task.idle.ms=0` does not wait for records already on the broker" (the 4.4 configuration reference says it does), and input checks in the teaching class. Neon was right that `ensure.explicit.internal.resource.naming` had no effect in our application, but its fix `build(config)` does not work either; `TopologyConfig` does, and a test shows it. No second verdict yet. |
| 11 | changes needed, 47 findings in six parts | Applied, except four that the source refutes: "a limit of 0 ignores the end of a token" (`SaslServerAuthenticator` uses the token's end without a limit), "Kafka normalizes SCRAM passwords with NFKC" (`ScramFormatter.normalize` only encodes UTF-8), "`Broker requires TLS` does not exist" (the text of the Node.js client), "the audit logger defaults to `WARN`" (`INFO` in the 4.4 `log4j2.yaml`). Second round: changes needed, 23 findings, applied except "clients without re-authentication are never disconnected" (the session end is set for every client) and "the same keystore path is ignored" (the controller writes the record even if the value is unchanged). Also rejected: "allowed Produce and Fetch requests are logged only at `TRACE`"; the 4.4 `AuthHelper.filterByAuthorized` passes `logIfAllowed=true`, so they appear at `DEBUG`. No passing verdict yet. |
| 12 | changes needed, 41 findings in six parts | Applied, among them a rule for restarts that allowed a second stop too early, and a lag state that called one sample `stuck`. Rejected: "`SampledStat` keeps 11 samples and expires them by their start" (the 4.4.0 source keeps `config.samples() + 1` and uses `lastEventMs`; our delays equal Kafka's for random input), and "dynamic passwords are encrypted with `password.encoder.secret`" (the 4.4 source has no such setting, see below). A group that reached the end within the window counts as `ok` on purpose. No second verdict yet. |
| 13 | changes needed, 46 findings in six parts | Applied, among them a placement rule that gave all leaders of a nine-broker cluster to three brokers, a calculation that filled disks at the peak speed, and a missing wait for the positions of groups before a move. Rejected: "`remote.log.metadata.topic.min.isr` does not exist" (it is defined in `TopicBasedRemoteLogMetadataManagerConfig` 4.4.0). Second and third round: **pass** in all six parts. |
| 14 | changes needed, 20 findings in three parts | Applied, among them a retry that could not continue after a repair (`resume` was added), a way to test late write errors that did not work, and the claim that tiered storage keeps data longer. Rejected: "KRaft clusters before 3.3 have no way to 3.9"; the 4.4 upgrade notes recommend exactly that way. |
| Question banks | changes needed, 20 findings in 120 questions | Applied; one question was replaced. Two questions of the drafts were dropped before, one of them because its answer was wrong. Rejected: "the high watermark ignores `min.insync.replicas`" and "only some changes of `min.insync.replicas` clear the eligible leader replicas"; the 4.4 page on eligible leader replicas says the opposite in both cases. |

## Findings of our own checks

- The model checker found an error in the first version of `05-replicated-partition`: a new leader counted records that a follower had copied from the old leader. 2,000 property runs had missed it. Fixed and covered by a named test.
- After a leader crash, the admin client of `@platformatic/kafka` kept sending `listOffsets` to the dead broker even after a forced metadata refresh. The failover test avoids this with a fixed replica assignment. Not described in the module, because it was seen once and not traced in the client.

- `@platformatic/kafka` 2.24 sends its `timeout` option (5 s) as the transaction timeout. Seen with `kafka-transactions.sh describe` and in the client source; described in module 06.
- The first failover test gave up after 10 seconds of retries, before a new leader existed. The retry budget is now 30 seconds, and module 05 explains why.
- Karapace 6.2.4 never answered a write that arrived before its primary was elected (45 s observed), while reads worked. The health check of the compose file now waits for `/master_available`.
- `avsc` 5.7.9 encodes −4503599627370497 as a different number. The property test found it; module 08 describes it.
- Kafka Connect ignores `value.converter.*` settings of a connector that does not set `value.converter`. The live sink test failed for this reason; confirmed in `Plugins.newConverter` and described in module 09.
- Our first text said that a connector created again without its slot silently misses changes. The live test showed a failed task instead. Text and test corrected.
- The live retention test of module 02 failed once in a full run: the segment expired after one second, before the test had looked at it. It now expires after five.
- The first crash test of module 10 used order times from 1970. The totals were right, but windows were too low: the broker had deleted the changelog of the window store by record time. The cause was confirmed with a second test that uses orders from 30 days ago; module 10 describes it in section 4.
- The final results of our `WindowedCount` equal those of Kafka Streams 4.4 for random input. A record is refused when stream time equals the end of the window plus the grace period; the documentation says "greater than".
- `tla-check` once reported a single state for `07-share-partition` while three other suites ran at the same time. It did not happen again. If it returns at the final gate, it needs a diagnosis.

- `@platformatic/kafka` 2.24 sends version 5 of `AddPartitionsToTxn`. The protocol definition reserves versions 4 and above for brokers, so the broker asks for `ClusterAction`, and transactions fail on a cluster with an authorizer. The live test of module 11 shows it beside the Java client, which works.
- The documentation still describes `password.encoder.secret`, but the 4.4 source has no such setting. The live test finds a password from a dynamic setting as readable text in the metadata log.
- Our `AclAuthorizer` equals the `StandardAuthorizer` of Kafka 4.4 for 2,000 random rule sets, and our SCRAM keys equal those of `ScramFormatter`.
- A dynamic change does not use the configuration providers from the broker file: `num.io.threads=${env:…}` is refused. `DynamicBrokerConfig.resolveVariableConfigs` sees only the values of the change.
- The 4.4 page on monitoring lists `ControllerChannelManager` metrics. A dump of all metrics of a 4.4.0 KRaft broker has none. The live test of module 12 checks every metric that the module names in full.
- Our `QuotaMeter` and `quotaFor` equal `Rate` with `QuotaUtils.throttleTime` and `ClientQuotaManager` of Kafka 4.4 for random input. The property test also showed that a client that obeys every delay can stay a third above its quota.
- In the live run of module 13, MirrorMaker moved a group from offset 20 to offset 1. Only one pair of offsets existed, because the topic had fewer than `offset.lag.max` records. The module uses this as its example.
- Kafka's own `StripedReplicaPlacer` gives a topic with nine partitions on three zones of three brokers only three leaders. A Scala test shows it with 20 random starts.

- The first run of the demo lost an event. The order service deletes its outbox row at once, and the order came before Debezium had created its replication slot. `setup.ts` now waits for the slot, and the README of the demo explains the trap.

- `readAll`, the test helper that proves the absence of a record, stopped after three requests to each broker. It could have missed records. It now reads the end offsets first and reads up to them, and a test with ten large records checks it. No live test changed its result.
- The replay of the demo stopped after two requests. Its first correction never ended: a partition without a commit reports the offset -1, so an empty partition looked unread. Both are fixed.
- Neon's final round claimed that the retention test of module 02 uses five seconds. Two tests exist; the one that the module describes uses one second.

- A pause of 30 ms in the payment stand-in of the demo made the crash test honest: before, the consumer was sometimes killed between two calls. Now the kill hits an open call. It first broke the stand-in itself, which died of the aborted request. Fixed; the demo passed twice in a row from a clean start.

### Final round

The text of every module, both banks and the demo went to Neon in 51 parts, with the confirmed facts and the earlier findings. 39 parts passed at once. 12 had findings: 11 were applied, one was wrong (the retention time of the test in module 02). The changed parts were sent again and passed.

| Check | Result on 2026-12-24 |
| --- | --- |
| Root gates (14) and all TLA-ts specs of the repository | 0 issues, 282 positive and 320 negative specs |
| TypeScript, Python, Scala without a broker | 114, 103 and all suites passed |
| Live tests of the default stack | 38 passed, 0 skipped; Python 3 passed, 0 skipped |
| `demo:e2e` from a clean checkout | 5 passed |

### Rule for the second round of review

A first round asks for all findings and nearly always ends with "changes needed". The second round sends the corrected text together with each earlier finding and its resolution. It fails only for a remaining factual error, a command that does not work or a wrong answer. Other remarks are listed, but they do not change the verdict.

## Claude review

Read in full: the 14 modules, both question banks with their mock tables, the exam README, the README, cheatsheet, glossary, study path and the demo. Of the other example code the TypeScript libraries were read; the rest is covered under Example code below.

| Part | Finding | Resolution |
| --- | --- | --- |
| Module 08, § on compatibility | "The default of a union must fit the first branch" is not true of every Avro version | Fixed: limited to Avro up to 1.11 and `avsc`. The Avro 1.12 specification accepts the first branch that matches |
| Module 09, drill 9 | A paused connector keeps its connection, so `idle_replication_slot_timeout` does not invalidate its slot | Fixed: a connector that was stopped for too long (PostgreSQL 18, replication settings) |
| Module 12, § 3, and CCAAK Q041 | Placeholders do not work in a dynamic change at all. They work with providers that are set dynamically; only the providers of the file are not used | Fixed. Checked with `DynamicBrokerConfig.resolveVariableConfigs` of 4.4.0, which resolves with the providers in the dynamic settings. The live test stays valid, it defines no provider; only its title changed |
| Module 12, § 4 | The delay of `request_percentage` has an upper limit, unlike the byte quotas | Fixed: at most one sample (`ClientRequestQuotaManager` 4.4.0) |
| Module 14, version table, 3.0 | Idempotence was off by default in 3.0.0 and 3.1.0, not only before 3.0.1 | Fixed (3.2 upgrade notes, KAFKA-13598) |
| Exam README, CCDAK matrix | Application Observability listed module 12 only, but Q053 and Q054 are taught in module 10 | Fixed |
| Modules 03, 08, 11, 13, 14 and bank Q052 | Suspected and kept: producer setting rules, schema GUID header since Confluent Platform 8.1.1, 4.4 OAuth and ACL changes, test jar checksum and capacity arithmetic, perf tool flags, `MockProducer.flush` | Rejected: matched a run of the 4.4.0 client, the Confluent serializer documentation, the 4.4 upgrade notes and tool sources, or a recalculation |

### Example code

Read: the Python and Scala ports, the streams code, the TLA-ts specs and mutants, the TypeScript hermetic tests, the integration, security and Python integration tests, `examples/security/` and the compose files outside the demo. Of the Python and Scala test files only those of capacity, quota lookup, ACL, chunk window and forwarding were read. Bugs were seeded in the units of rolling restart, tiered log, chunk window, quota lookup, capacity and ACL, and single ones in the commit tracker and transactional log. No live test was run.

| Part | Finding | Resolution |
| --- | --- | --- |
| Spec 12, rolling restart | The invariant asked the class under test which replicas are in sync, so a class that counts a broker that is still catching up passed | Fixed: the spec keeps its own record of the brokers |
| Spec 13, tiered log | A copy of a segment behind the last stable offset passed, although the bounds list stable ends | Fixed: invariant, mutant and negative spec |
| Spec 09, chunk window | A window that drops every row of the chunk passed | Fixed: completeness invariant, mutant and negative spec; module 09 § 5 names both faulty versions |
| Spec 06, transactional log | The old producer instance never acts after the restart, and `Unmodeled` did not say so | Fixed: comment |
| Quota lookup tests, TypeScript and Python | Several of the eight levels could be removed without a failing test | Fixed: one test that asks for each level. The Scala test compares with Kafka and already failed |
| Capacity tests, all three | No test failed without the network-in limit, the disk-write limit or the copy to remote storage | Fixed: one test in each language |
| ACL tests, TypeScript and Python | The literal name `*`, a prefix equal to the whole name and the implied `Describe` and `DescribeConfigs` could be removed. The property test asks the class about itself | Fixed: two tests in each language. The Scala generator now has `Delete` and `Alter`, so Kafka's authorizer is compared for them too |
| Scala `ChunkWindow` | A refused high watermark forgot the low watermark and the changes; TypeScript and Python keep them | Fixed, with a test that fails with the old code |
| Scala `ForwardOrders` | The comment said a failed write is repeated. The same consumer has already passed these records | Fixed: the comment says to close the consumer |
| Live test 09, outbox | The task reports `RUNNING` before the replication slot keeps the log. The test deletes the row in the same transaction, so the event could be lost, as in the first run of the demo | Fixed: the test waits for the slot, as `setup.ts` does. Not run |
| Live test 09, slot | The connector could be deleted before its first copy and offset were committed | Fixed: the test reads the first record before it deletes. Not run |
| Live tests 11 and 13 | The wrong token and the compacted tiered topic accept any error | Fixed on 2026-12-25: 13 checks `INVALID_CONFIG`. 11 showed that the client reports a refused token as `ILLEGAL_SASL_STATE` unless it gets `authBytesValidator`; the test checks both cases and module 11 § 3 explains it |
| Spec 04, commit tracker | A tracker that never moves passes | Kept: its one invariant is about safety, and the property test of module 04 checks the exact position |
| Python and Scala ports, mutants, negative specs, compose files | Compared with the TypeScript code and the specs | No other difference that matters. Each mutant differs from its class only by the seeded bug |

## TLA-ts triage

- Demo project: `tla: not applicable — its order rule is that of 14-keyed-retry, and the rest is SQL and network calls, which the end-to-end test covers`.
- 03-idempotent-partition, 04-commit-tracker, 05-replicated-partition, 06-transactional-log, 07-share-partition, 08-schema-registry, 09-chunk-window, 09-table-copy, 10-windowed-count, 10-counting-task, 11-sasl-session, 12-rolling-restart, 13-tiered-log, 14-keyed-retry: positive spec, negative specs and mutants.
- 01-partition-log: `tla: not applicable — append and read of one log without concurrent actors`.
- 02-record-batch, 02-sparse-index, 02-compaction: `tla: not applicable — pure functions of their input`.
- 03-partitioner, 04-assignors, 08-avro, 11-acl-authorizer, 11-scram, 12-quota-lookup, 12-lag, 13-offset-translation, 13-replica-placement, 13-capacity: `tla: not applicable — pure functions of their input`.
- 12-quota-meter: `tla: not applicable — one meter without concurrent actors, and its arithmetic lies outside the small numbers of the checker; compared with Kafka's own classes in the Scala tests`.
