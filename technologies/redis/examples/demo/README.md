# Demo: a game league

Players sign in, report the points of their matches and look for opponents who play like them. The demo shows a leaderboard with a fair order for ties, sessions that can be ended at once, and a search over data that changes all the time. All of it is in Redis, and it survives a crash of Redis.

## Run it

You need Node.js 26 and a container engine. From the track directory:

```bash
npm ci
mise exec -- npm run demo:e2e
```

The command starts Redis, runs [the test](e2e.test.ts) and removes everything. It takes less than a minute. The ports 4200, 4201, 4202 and 6398 must be free. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose -f examples/demo/docker-compose.yml up -d --wait
node examples/demo/server.ts &   # wait for "league ready on 4200"
curl localhost:4200/players -d '{"name":"ada","country":"cz","about":"likes chess","style":[0.9,0.1,0.4]}'
TOKEN=...   # the token from the answer
curl localhost:4200/results -H "Authorization: Bearer $TOKEN" -d '{"match":"m1","points":30}'
curl localhost:4200/leaderboard
curl 'localhost:4200/players?about=chess'
curl localhost:4200/opponents -H "Authorization: Bearer $TOKEN"
```

At the end, stop the service and remove the server with `docker compose -f examples/demo/docker-compose.yml down -v`.

## Architecture

```mermaid
flowchart LR
    P["Players"] -->|"HTTP"| S["server.ts, any number of copies"]
    S --> L["league.ts: every command and key"]
    L -->|"commands and functions"| R[("Redis")]
    R --- F["league.lua: join, count a result"]
    R --- I["search index over player:*"]
```

| File | Role |
| --- | --- |
| [`server.ts`](server.ts) | HTTP service. It checks the input and has no state of its own |
| [`league.ts`](league.ts) | Everything that talks to Redis |
| [`league.lua`](league.lua) | The two steps that must not be interrupted, as functions inside Redis |
| [`e2e.test.ts`](e2e.test.ts) | Starts three copies of the service, and kills Redis in the middle |

| Key             | Type       | Content                                                           |
| --------------- | ---------- | ----------------------------------------------------------------- |
| `player:ada`    | JSON       | The profile with the points. The search index covers these keys   |
| `league:board`  | Sorted set | The order of the players. The score holds the points and the time |
| `sessions:ada`  | Hash       | One field per sign-in, each with its own end                      |
| `league:online` | Set        | Who was here in the last minute. Each member has its own end      |
| `result:m1:ada` | String     | This match has been counted. Ends after a day                     |
| `limit:ada`     | String     | Results of the last ten seconds                                   |

## The way of a result

```mermaid
sequenceDiagram
    participant P as Player
    participant S as server.ts
    participant R as Redis
    P->>S: POST /results, match m1, 30 points
    S->>R: HGETEX sessions:ada, makes the session longer
    S->>R: INCREX limit:ada, one more if fewer than 20
    S->>R: FCALL league_result
    Note over R: known player? not a guest? season still open?
    Note over R: result:m1:ada is new, so count it
    Note over R: change the profile and the board together
    R-->>S: counted
    S-->>P: 200
    P->>S: the same request again, because the answer was lost
    S->>R: FCALL league_result
    R-->>S: counted before
    S-->>P: 200
```

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| Two players have the same points | The time is a part of the score ([Module 07](../../modules/07-coordination-rate-limits-locks-and-idempotency.md#31-ties-and-the-usual-queries)) | The time counts in whole seconds, a season has at most 97 days, and `ZINCRBY` cannot be used |
| An answer gets lost, and the result is sent again | Each match has an ID, and the function counts an ID once ([Module 07](../../modules/07-coordination-rate-limits-locks-and-idempotency.md#5-idempotency-keys)) | One small key per result for a day |
| The profile and the board must agree | One function changes both ([Module 05](../../modules/05-transactions-scripting-and-functions.md#4-functions-redis-70)). All checks come first, because Redis does not undo a function that fails in the middle | A part of the logic is written in Lua |
| A stolen phone must be signed out | All sessions of a player are fields of one hash. One `DEL` ends them all, also while other requests run | Each request needs a call to Redis. A signed token without a lookup could not be ended early |
| Sessions end by themselves | Each field has its own TTL ([Module 02](../../modules/02-core-data-types-encodings-and-complexity.md#6-hashes-with-per-field-ttl)) | Needs Redis 8.0 |
| Who is online? | A set whose members end one by one ([Module 02](../../modules/02-core-data-types-encodings-and-complexity.md#66-members-of-a-set-with-a-ttl-812)) | Needs Redis 8.12 |
| Opponents of a country, with similar points and a similar style | One query with two filters and a vector ([Module 08](../../modules/08-query-engine-json-vectors-and-probabilistic.md#34-vector-search-in-redis)). The index `FLAT` compares every candidate, so it misses nobody | Fine for thousands of players; for millions, `HNSW` is faster and less exact |
| A guest must not stay forever | The profile has a TTL, and the index drops it with the key | A guest cannot collect points |
| Redis crashes | An append-only file, and no eviction ([Module 09](../../modules/09-persistence-rdb-aof-and-backup.md#5-durability-guarantees-and-data-loss-windows)) | If the whole machine fails, or the disk is very slow, up to two seconds of results can be lost |

## Two traps

**The index comes back later than the data.** After a start, Redis answers at once, but it builds the search index again in the background. In this time, a search finds only a part of the players and reports no error. `GET /health` therefore asks for the state of the index, and a copy of the service gets visitors only when the index is complete.

**`EXPIRE` after `JSON.SET … NX` can hit the wrong player.** If the name is taken, the first command does nothing, but the second one still runs. A guest who asks for the name of a real player would then delete this player one hour later. The function `league_join` stops after the first step, and the test `a name that is taken stays with its owner, also when a guest wants it` checks it.

## What is left out

There is no password, so anybody can sign in with any name. The players report their own points; in a real game, the game server does this. There is one server, no TLS and no users ([Module 10](../../modules/10-replication-and-sentinel.md) and [Module 12](../../modules/12-operations-security-observability-and-valkey.md)). The function uses three keys that lie in different slots, so this version does not run in a cluster ([Module 11](../../modules/11-redis-cluster.md#2-hash-tags-and-multi-key-operations)). It also does not run on Valkey, which has no `SADDEX`.
