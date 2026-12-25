# Review: order platform

Integration project `architecture/order-platform`, written on 2026-12-24 on `track/order-platform`.

## Decisions

- It is a project, not a learning track. It has no modules, glossary, exams, cheatsheet, study path or Scala version, and it is not in the list of `standalone-check`. The brief `standalone-tracks.md` records the exception.
- It imports no code from a track. The documents link to the modules that teach each pattern.
- Two services with one database each. The stock consumer has no outbox, because Kafka gives an uncommitted record again. The orders API has one, because nobody repeats an HTTP request for us.
- Payments do not go through the outbox. The order row is the job.
- One consumer reads one record at a time. This keeps the code short, and the limit is stated.

## Checks

- Hermetic: unit and property tests of the saga, contract tests of both services over one file of examples, the Kafka transport without Kafka, Hypothesis tests of the stock rules.
- Bounded model: `order-saga.tla.ts` with 4 invariants and 4 negative specs. Bounds: 2 orders, 1 piece, 2 reads of each answer.
- tla: `kafka.ts`, `payments.ts`, `order-limit.ts` and the Python service are not modelled. Their risks are real timing and real servers, and the end-to-end test covers them.
- End to end: every failure in `FAILURES.md` is caused for real, and every test of a failure compares the shelf, the orders and the money.
- Seeded bugs: one or more for each failure in the end-to-end test. In the first run, eight of 28 survived. The tests were too weak, not the code: one consumer alone never competes, the restart of a database was too short, Kafka came back too early, and the kills mostly hit idle programs. One of the eight changed nothing in the behaviour and was removed, and others were added. A complete run on the final programs found 28 of 29. The last one, a write outside the transaction that sells a piece twice, was found only when two consumers met by chance. A new test forces this meeting, and it found the bug in six of six runs.
- Live on 2026-12-24: 25 tests, 0 skipped, from a clean clone. The commands of the README were run as written, and the order ended as `confirmed`.
- Root `npm run check`: exit 0, with 318 positive and 396 negative specs. After it, only one end-to-end test and texts changed.

## Found by the tests

- **A killed MongoDB client blocks a product.** The server keeps the open transaction of a killed consumer for `transactionLifetimeLimitSeconds`, 60 seconds by default. All later orders of the product get write conflicts. The test kills a client inside a transaction. It fails with the default and passes with 4 seconds. MongoDB Module 07 now names this.
- **PyMongo hides an outage for two minutes.** `with_transaction` repeats for 120 seconds, and the client option `timeoutMS` does not limit it as a whole. `pymongo.timeout()` does.
- **Group protocol.** Both consumers use KIP-848. With the classic protocol, the runs with killed consumers took longer, but at that time the open transactions of MongoDB were not yet fixed, so the measurement proves nothing about the protocol.
- **A stacked `@EventPattern` keeps only one pattern.** Two decorators on one method do not add up. A list of patterns does.
- **`propagatesEventHandlerErrors` only prevents a second log line.** The first version of the text said that it decides about the commit. The source of NestJS and a seeded bug showed that waiting for the result decides.
- **NestJS can inject `pg.Pool` by its type here.** The class `Database extends pg.Pool` is the token.

## Ember council findings

2026-12-24, Ember 1.1 council (single model family), three parts, 12 runs complete. It marked 20 findings as real and 4 as unsure; many of them repeat each other.

| Finding | Resolution |
| --- | --- |
| A deeply nested record raises `RecursionError` and not `ValueError`, so the stock consumer dies again and again at the same record | Fixed: it goes to the dead letters. Reproduced first, now a test |
| Two lines with the same product pass the check of the shelf one by one and take too much | Fixed: the stock service adds them up. The property test had excluded this case. The orders API refuses such orders, so it could not happen through the API |
| The table did not say that the orders API uses Valkey | Fixed |
| The example of a payment request had no body | Fixed |
| `npm ci` stood before `mise install` | Fixed |
| "The stored result is found after a crash at any point", "one topic for all events", "grows with every failure", cancelling while a charge is on its way | Fixed: more exact |
| Kafka gives partitions away after 45 seconds, because the consumer sets nothing | Rejected: with KIP-848 the broker decides, and `docker-compose.yml` sets 6 seconds |
| `pymongo.timeout` raises `TimeoutError`, which nobody catches | Rejected: the end-to-end test stops MongoDB, and the consumer goes on |
| The producer cannot be used after a failed delivery | Rejected: the end-to-end test stops Kafka, and the same producer sends later |
| The same products in another order give 422 | Rejected: a repeated request sends the same body |
| Release the reader first | Rejected: the reader that needs the field also accepts events without it, so both orders work |

## Claude review

2026-12-24, second reader (Claude). Read in full: all documents, all code of both services, the compose file, all tests, the model and its four mutants. Checked in the installed packages (`pg`, `pg-pool`, `@nestjs/outbox`, `@nestjs/store-kit`, `@nestjs/microservices`) and by runs without containers.

| Finding | Resolution |
| --- | --- |
| The orders service ends when PostgreSQL closes a connection between two queries of a transaction: `pg-pool` removes its `error` listener when it hands out a connection. The API then gives no answer at all, and the text promised a 503 | Fixed: each connection has a listener. The new `database.test.ts` failed with the old code. The end-to-end test could not see it, because it starts dead programs again |
| A customer or a product with U+0000 or half of a surrogate pair passed the check, PostgreSQL refused it, and the caller got "503, try again later" for ever | Fixed: 400. The new contract test failed with the old code |
| A delivery ID that comes again with another product or number got 204, and the pieces were lost silently | Fixed: 409, checked in the end-to-end test |
| "Both programs give up after a tenth of a second" | Fixed: 0.2 seconds, measured with a silent and with a closed port, because `connectionTimeout` counts before the first connection |
| A query to PostgreSQL has no time limit (`query_timeout` is off by default) | Named in the limits |
| 20 attempts of the outbox take less than an hour | Correct: the waits add up to 58.5 minutes at most and to about 44 on average |

## Open

- The end-to-end test after the fixes of the stock service, of `orders/database.ts`, `orders/contract.ts` and `stock/api.py`.

Live run on 2026-12-25 after the last code change: `demo:e2e` 25 of 25, nothing skipped. `verdict: pass`.
