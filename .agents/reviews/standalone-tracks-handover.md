# Hand-over: Standalone Data and Backend Tracks

State on 2026-12-25. The work of the branch `track/order-platform` is merged into `main` as one pull request for each track.

## What is finished

| Track | Demo or main examples | Last live run |
| :-- | :-- | :-- |
| `technologies/kafka` | Demo project, client examples in three languages | Demo 5, integration 38, Python 3, security 10, operations 6, large clusters 3 |
| `technologies/redis` | Leaderboard and sessions demo | Demo 10, integration 109 |
| `technologies/valkey` | Demo with GLIDE | Demo 7, integration 86 |
| `technologies/postgres` | Queue under long snapshots, demo project | Demo 13, integration 14 |
| `technologies/mongodb` | Demo and integration project | Integration 140 and 3 |
| `technologies/sqlite` | Examples run without a server | 255 TypeScript and 7 Python tests |
| `technologies/nestjs` | Demo project | Demo 11, integration 7 |
| `technologies/fastapi` | Demo project | Demo passed, integration 20 |
| `architecture/order-platform` | All of them in one system | End to end 25 |

The Instagram queue (sources 65 to 116) is compared and written into nine tracks. The result for each source group is in [the brief](../briefs/instagram-corpus-queue.md#result).

The last root `npm run check` passed, with 319 positive and 400 negative models. The tests without a server passed in every track that changed last.

## Decisions for the operator

Answer of the operator on 2026-12-25: yes to points 1 to 3. Points 2 and 3 are finished, see [the brief](../briefs/devops-tools-tracks.md).

1. **Merge.** Merge `track/order-platform` into `main` and push. After that, the other `track/*` branches and their worktrees can go.
2. **Data-systems M13.** Dimensional modelling, open table formats, data contracts and dbt need a new module.
3. **New tracks or modules for Ansible, Backstage, Jenkins and Git.** They are out of scope until approved.
4. **Four AI topics** are reserved in `OWNERSHIP.md` and not written: structures of several agents, cases where no action is right, the fingerprint of a clean start, and the unknown and recovery rates of a judge.
5. **New dependencies.** Each track pins its own; the lock files show them. One high npm advisory is open: `@graphql-tools/utils`, through Apollo Server 5. The vulnerable function is not called.

## What was not checked

- **MongoDB integration tests** did not run again after the last text corrections.
- **Second reader.** The Ember council read SQLite, MongoDB M07 and the texts of the queue. Kafka, Valkey and the rest of MongoDB were read by Antigravity Neon and a Claude reviewer. The council uses one model family.
- **NestJS M11:** the statements on the RabbitMQ, Kafka, Redis and NATS transports come from the documentation.
- **SQLite M11:** the browser file `worker.ts` did not run in a browser. The dot-commands were tested with CLI 3.50.6.
- **Containers M04 § 9.5** commands and the Revert button of GitLab were not run.
- **Exams:** the weights in the MongoDB study guide need a sign-in, and EDB publishes no exam format.
- **Instagram:** reels were read by caption and cover, and long decks by their headings.
- **Account recovery:** equal response time for known and unknown accounts was not measured.

## Known limits

- `@platformatic/kafka` 2.24: transactions fail on a cluster with an authorizer, and it cannot set broker defaults for the whole cluster.
- The migration of a controller listener is not described in the Kafka documentation.
- GLIDE for Valkey has no Sentinel support.
- The Redis demo can leave a session of a deleted player until it expires.
- The Kafka model 04 accepts a tracker that never moves. A property test catches that.
- `tla-check` sometimes reports too few states when the computer is busy, and `check-questions` hung once in a commit hook. A second run passed both times.
- The security and AI examples of the queue exist only in TypeScript.
