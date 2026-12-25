# Demo: booking rooms

People book rooms by the hour. The demo shows how ten requests for the same hour end with one booking, how a worker does the slow things later, and what happens when a program is killed, a mail service fails or the database goes away.

## Run it

You need Node.js 26 and a container engine with about 1 GiB of free memory. From the track directory:

```bash
mise install
mise exec -- npm ci
mise exec -- npm run demo:e2e
```

The command starts PostgreSQL, runs [the test](e2e.test.ts) and removes everything. It takes about a minute, and longer the first time, because it downloads the image. The ports 4310 to 4313 and 55433 must be free. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose up -d --wait
npm run build
export DATABASE_URL=postgres://postgres:postgres@127.0.0.1:55433/postgres
export TOKEN_KEY=only-for-this-demo-0123456789abcdef MAIL_URL=http://127.0.0.1:8025/mails
node dist/demo/migrate.js
node dist/demo/api.js &
node dist/demo/worker.js &

sleep 3
TOKEN=$(curl -s localhost:3000/auth/token -H 'content-type: application/json' \
  -d '{"email":"ada@example.com","password":"correct horse"}' | node -p 'JSON.parse(require("fs").readFileSync(0)).accessToken')
curl localhost:3000/bookings -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -H 'idempotency-key: my-first-booking' \
  -d '{"roomId":1,"startsAt":"2030-05-01T09:00:00Z","endsAt":"2030-05-01T10:00:00Z"}'
curl 'localhost:3000/rooms/1/times?day=2030-05-01'
```

The `sleep` gives the API time to start. Without a mail service, the worker repeats the mails, and the report still works.

## Architecture

```mermaid
flowchart LR
    C["Browser"] -->|"HTTP"| A["api.ts, any number of copies"]
    A -->|"booking and message, one transaction"| D[("PostgreSQL")]
    D -->|"messages, with a lease"| W["worker.ts, any number of copies"]
    W -->|"minutes and inbox, one transaction"| D
    W -->|"mail with a key"| M["Mail service"]
```

| File                         | Role                                                              |
| ---------------------------- | ----------------------------------------------------------------- |
| [`api.ts`](api.ts)           | The HTTP program with its health checks                           |
| [`worker.ts`](worker.ts)     | Delivers the messages: adds up the booked minutes and sends mails |
| [`migrate.ts`](migrate.ts)   | Creates the tables and the example users. Runs before the others  |
| [`bookings.ts`](bookings.ts) | Routes, rules and SQL for bookings                                |
| [`auth.ts`](auth.ts)         | Sign-in with a password, then a token for 15 minutes              |
| [`database.ts`](database.ts) | The tables, the connection and the outbox                         |
| [`settings.ts`](settings.ts) | Checks the environment at the start                               |

## The way of a booking

```mermaid
sequenceDiagram
    participant C as Client
    participant A as API
    participant D as PostgreSQL
    participant W as Worker
    C->>A: POST /bookings with a key
    A->>D: insert the booking, insert the message
    Note over D: the constraint refuses an hour that is taken
    A-->>C: 201
    W->>D: take the message for some time
    W->>D: add the minutes and remember the message
    W->>W: send the mail
    W->>D: the message is done
```

The client does not wait for the mail. If the worker dies before the last step, another worker gets the message after the lease. The minutes are not counted again, because the worker has remembered the message. The mail goes out twice with the same key, so a good mail service can drop the second one.

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| Two people want the same hour | A constraint in the database, and a lock on the room for a clear answer ([Module 08](../../modules/08-persistence-transactions-and-outbox.md)) | Bookings of one room wait for each other |
| The answer gets lost, and the client asks again | The client sends a key, and the table accepts it once for each user ([Module 10](../../modules/10-queues-caching-and-resilience.md)) | The client must create and keep the key |
| The API dies between the booking and the mail | An outbox: both are in one transaction ([Module 08](../../modules/08-persistence-transactions-and-outbox.md)) | A mail comes a little later |
| "Cancelled" must not come before "created" | All messages of one booking have the same key | A mail that fails stops the next messages of this booking |
| Who may cancel? | A policy, and `404` for others ([Module 09](../../modules/09-authentication-and-authorization.md)) | Honest users get a less clear answer |
| A role changes | The API reads the user for each request | One short query more |
| A release stops a process | Not ready first, then a delay, then close ([Module 07](../../modules/07-configuration-logging-and-lifecycle.md#5-stop-without-losing-requests)) | Each stop takes some seconds |
| The database is away | The live check says yes, the ready check says no ([Module 13](../../modules/13-testing-observability-and-deployment.md#2-health-checks)) | None |

## What the tests taught us

**The constraint is right, but it is not friendly.** The first version only inserted the row with `ON CONFLICT DO NOTHING` for the key and let the constraint refuse the rest. A test with thirty requests at once was green. The same test with a hundred rounds was red: sometimes two inserts waited for each other, PostgreSQL stopped one with "deadlock detected", and the client got a `500`. Now a transaction locks the row of the room first, so bookings of one room take turns. Bookings of other rooms do not wait. The lesson: repeat a test for races many times, and look at the status codes, not only at the data.

**A wrong database stops the start.** We expected a process that lives and is never ready. In fact, the outbox checks its tables at the start, and the program ends with an error. This is even better for a release: the platform sees at once that the new version is broken. A database that goes away later is the other case, and there the ready check is needed.

**The delay is not decoration.** With `SHUTDOWN_DELAY_MS=0`, the test of the release loses requests.

## What is left out

There is no TLS and no limit for sign-in attempts. A limit needs a counter that all copies of the API share; the one in memory counts for each process ([Module 09](../../modules/09-authentication-and-authorization.md)). There are no refresh tokens, so users sign in again after 15 minutes. Nobody watches how old the oldest message is, and nobody looks at the dead letters; real projects need an alarm for both. All days in the report are days in UTC.
