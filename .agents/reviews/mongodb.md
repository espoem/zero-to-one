# Review: technologies/mongodb

State: done. Both verdicts are at the end of this file.

Everything here is written by Opus. Facts come from the official documentation (Markdown pages of the 9.0 manual), the release notes and live servers with the pinned versions, not from memory.

## Triage of model checks

- **Module 01.** `01-bson-format`: tla: not applicable — a pure function from a document to bytes and back; property tests compare it with the official driver.
- **Module 01.** `01-value-order`: tla: not applicable — a pure comparison without state; property tests check that it is a total order.
- **Module 02.** `02-retryable-writes`: model check in `tla/02-retryable-writes.tla.ts` with one seeded bug.
- **Module 02.** `02-document-update`: tla: not applicable — a pure function from a document and an update to a new document.
- **Module 03.** `03-buckets`: model check in `tla/03-buckets.tla.ts` with two seeded bugs.
- **Module 03.** `03-schema-check`: tla: not applicable — a pure function from a document and rules to a list of errors; a live test compares it with the server.
- **Module 04.** `04-compound-index`: model check in `tla/04-compound-index.tla.ts` with two seeded bugs. Cities are numbers there, because the comparison of texts uses `Buffer`, which TLA-ts does not support.
- **Module 05.** `05-plan-cache`: model check in `tla/05-plan-cache.tla.ts` with two seeded bugs; a live test compares the sequence of decisions with the profiler of the server.
- **Module 06.** `06-pipeline` and `06-partial-group`: tla: not applicable — pure functions from documents to documents; property tests compare them with the pipeline before the change and with one server.
- **Module 07.** `07-snapshot-store`: tla: modeled — no lost addition and stable reads; two seeded bugs.
- **Module 08.** `08-replica-set`: tla: modeled — confirmed writes stay on a majority, one primary in a term; two seeded bugs. Real members ask for votes twice and catch up after an election; the model leaves this out.
- **Module 09.** `09-chunk-map`: tla: not applicable — pure functions on an immutable map; compared with a linear search. `09-chunk-move`: tla: modeled — nothing lost, nothing twice; two seeded bugs.
- **Module 10.** `10-projection`: tla: modeled — a copy with all changes equals the collection, with crashes, also during the first copy; two seeded bugs. `10-time-buckets`: tla: not applicable — one pass over a list; the number of buckets is compared with the server.
- **Module 11.** `11-text-index`, `11-vector-search` and `11-rank-fusion`: tla: not applicable — pure functions from documents or lists to scores; the scores are compared with the server.
- **Module 12.** `12-roles`: tla: not applicable — a pure function from roles to yes or no; compared with the server. `12-encrypted-index`: tla: not applicable — it uses HMAC and `Buffer`, which TLA-ts does not support, and one writer at a time; a property test compares it with a search in plain values.
- **Module 13.** `13-rolling-upgrade`: tla: modeled — a majority runs, and every member can read the data; two seeded bugs. `13-point-in-time`: tla: not applicable — a pure replay of a list; a property test reads each key at another moment.

## Neon findings

Round 1, 2026-12-24. The parts that are not listed passed.

| Part | Finding | Resolution |
| --- | --- | --- |
| 01 | "values of the same type" is wrong for numbers of different types; `db.` missing before `serverStatus()` | Fixed |
| 03, bank | `strict` is a level and not the opposite of `warn`; a changing program must write both forms while the old one runs | Fixed |
| 04 | The seek in `SCAN` must not demand the same first fields | Fixed; the implementation was right |
| 05, bank | "`explain` uses the plan cache" | Rejected: the manual says the opposite, and a new live test shows it |
| 05, bank | "`slowms` compares the total time" | Rejected: since 8.0 it is the working time. The log line in the next question had too little of it; fixed |
| 07, 08, 09 | `w: 1` with a majority read; majority writes and one slow member; backup of a sharded cluster | Fixed |
| 10 | `FOLLOW` stored the token before the first copy was complete | Fixed in text, three implementations and the model, with a new seeded bug. The old model did not allow a crash in this phase |
| 10 | The automatic index does not help with a part of `metaField` | Fixed, with a live test |
| 11 | The query used a field that the index did not contain | Fixed |
| 12, bank | "A key file has only one key" | Rejected: a YAML list of keys is documented |
| 13 | "`mongodump` works with CSFLE" | Rejected: the page of the tool excludes it |
| 13 | `strict` in place of `constraint` in the version history | Fixed |
| Demo | A change was lost at the limit of 500; the diagram showed a direct way to the search process | Fixed, with tests that failed before |
| Bank | Four wrong reasons for wrong options | Fixed |

Round 2, the same day:

| Part | Finding | Resolution |
| --- | --- | --- |
| 03 | The interview answer about a new structure left out that both forms must be written | Fixed |
| 05 | A quick query is not in the log by default | Fixed |
| 10 | "Without its own index a query reads all times", "a single measurement can be replaced" | Rejected: both measured on 9.0.9. The text now says that changes need `updateMany` |
| 11 | The type `token` does not index an `ObjectId` | Fixed with the type `objectId` |
| 12 | The old limit applied to searching, not to encryption | Fixed |

Round 3, the same day. Nine parts were left, and seven passed:

| Part | Finding | Resolution |
| --- | --- | --- |
| Bank | One slow member is not enough for a write concern error in a set of three | Fixed |
| Bank | "Writes to many documents are not repeated" is wrong for `insertMany` | Fixed: the text names `updateMany` and `deleteMany` |
| 10, bank | Remarks without influence on the verdict: a field that `stats()` does not have, two unclear reasons | Fixed |

Module 07 changed after the third round. The Ember 1.1 council (single model family) read it again on the same day, eight runs complete:

| Finding | Resolution |
| --- | --- |
| The credit in the example did not check that the account exists | Fixed |
| "Probably stored" after a write concern timeout leaves out that a new primary can undo the write | Fixed |
| A transaction does not make a name unique; a unique index helps only for "one of these"; a counter outside the transaction can be wrong | Fixed: more exact |
| The second writer waits and does not fail at once; `NoSuchTransaction` has another name; `operationTime` cannot be set; the driver has no limit of 120 seconds | Rejected: the live tests of the module and the driver show the text is right |
| The limit of 10,000 open transactions could not be confirmed | Confirmed: `maxConcurrentMultiDocumentTransactions` in the release notes and parameters of 9.0 |

### Rule for the verdict

A part passes when no factual error, no broken code and no wrong answer is left. Rejected findings need a source or a live run.

### Verdicts

- Opus: `verdict: pass` on 2026-12-24, after the root check, all hermetic tests, the live tests without a skip and the demo.
- Antigravity Neon: `verdict: pass` for all 36 parts on 2026-12-24, after three rounds.

## Claude review

One Claude reader (Sonnet) on 2026-12-24, asked to read as if nobody had checked the track.

| Part | Finding | Resolution |
| --- | --- | --- |
| 10 | Drill 5 told to store the resume position before the first copy, against §3 and the pseudocode | Fixed |
| 06 | A filter cannot move before `$group` at all | Fixed: a filter on the group key does move (server source `document_source_group_base.cpp`, `getModifiedPaths`, r9.0.9) |
| 05 | Study case 1: a plan cached for a rare value has a low limit of works and is replanned fast | Fixed: the cached count is the works of the winning plan until it has 101 results or ends, so it is high only if rows are rare for the plan or it sorts in memory (`multi_plan.cpp`, `workAllPlans`, r9.0.9) |
| 04 | The error name `QueryKilledError` | Fixed: the server throws `QueryPlanKilled` (`path_arrayness.cpp`, r9.0.9); the manual writes the other name |
| 03 | Only the second `collMod` seemed to block `bypassDocumentValidation` | Fixed: the first command blocks it already (manual, `collMod`) |
| 11 | `autoEmbed` "is a preview" | Fixed: generally available in Atlas since 2026-08-12; the `mongot` release notes list it for self-managed servers in 1.70.1, the first generally available version, without a preview label |
| 02, 03, 06, 09, 12, 13 (also the end of support dates, against the lifecycle schedules) | Session cursor timeout, `$scoreFusion` 8.3, driver time limits, limits of 9.0, resharding, downgrade since 8.3, kernel 6.19 to 7.0.13, contention 8 | Rejected: confirmed by the manual, the release notes, the lifecycle schedules or the server and driver source |

Not read line by line: the unit tests, the TLA specs and most integration tests. No code changed, so no live test has to run again because of this review.

Verdict: `verdict: pass` on 2026-12-24.
