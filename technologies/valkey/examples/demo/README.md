# Demo: a flash sale

A shop sells 50 lamps, and many more customers want one at the same moment. The demo shows how the shop sells exactly 50, how its page stays quick, and what happens when a worker or Valkey itself is killed.

## Run it

You need Node.js 26 and a container engine. From the track directory:

```bash
npm ci
mise exec -- npm run demo:e2e
```

The command starts Valkey, runs [the test](e2e.test.ts) and removes everything. It takes less than a minute. The ports 4000, 4001, 4100 and 6399 must be free. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose -f examples/demo/docker-compose.yml up -d --wait
cd examples/demo
node setup.ts
node outside.ts &
node shop.ts &
node worker.ts &
curl localhost:4000/products/lamp
curl -X PUT localhost:4000/products/lamp/reservations/ann
curl -X PUT localhost:4000/products/lamp/orders/ann
curl localhost:4100/stats
```

## Architecture

```mermaid
flowchart LR
    C["Customers"] -->|"HTTP"| S["shop.ts, any number of copies"]
    S -->|"cache, limit, functions of the sale"| V[("Valkey")]
    S -->|"only if the cache is empty"| O["outside.ts: catalogue"]
    V -->|"stream of orders"| W["worker.ts"]
    W -->|"one mail for each order ID"| M["outside.ts: mails"]
    W -->|"give back expired reservations"| V
```

| File                       | Role                                                               |
| -------------------------- | ------------------------------------------------------------------ |
| [`shop.ts`](shop.ts)       | HTTP service. It has no state of its own                           |
| [`sale.lua`](sale.lua)     | The three steps of a sale as functions inside Valkey               |
| [`worker.ts`](worker.ts)   | Sends mails for orders, and gives expired reservations back        |
| [`setup.ts`](setup.ts)     | Loads the functions, sets the stock and creates the consumer group |
| [`outside.ts`](outside.ts) | Stands in for a slow catalogue and a mail service                  |

## The way of one piece

```mermaid
stateDiagram-v2
    [*] --> Free
    Free --> Reserved: sale_reserve
    Reserved --> Sold: sale_buy, and the order enters the stream
    Reserved --> Free: the time is over
    Sold --> [*]
```

Each piece is always in exactly one place. The number in `stock`, the entries in `reservations` and the members of `buyers` add up to 50 at every moment. The test checks this sum again and again, also after the crash.

| Key                        | Type       | Content                                            |
| -------------------------- | ---------- | -------------------------------------------------- |
| `sale:{lamp}:stock`        | String     | Free pieces                                        |
| `sale:{lamp}:reservations` | Sorted set | Customer, with the end of the reservation as score |
| `sale:{lamp}:buyers`       | Set        | Customers who have bought                          |
| `sale:{lamp}:orders`       | Stream     | Orders without a mail                              |
| `product:lamp`             | String     | The cached description                             |
| `rate:{ann}`               | String     | The state of one customer's limit                  |

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| Two customers take the last piece | Check and change are one function in the server ([Module 05](../../modules/05-transactions-scripts-and-functions.md)) | A part of the logic is written in Lua |
| A customer reserves and never pays | Each reservation has an end. The worker and every new reservation clean up ([Module 02](../../modules/02-data-types-and-encodings.md)) | For a short time pieces look sold although they are not |
| The answer gets lost, and the browser repeats the request | The customer's name is the key, so a repetition finds the first result ([Module 07](../../modules/07-locks-rate-limits-and-idempotency.md)) | One piece for each customer |
| 500 visitors come while the cache is empty | One of them loads, the others wait ([Module 04](../../modules/04-caching.md)) | They wait as long as the catalogue needs |
| A script sends hundreds of requests | Five at once for each customer, then five per second ([Module 07](../../modules/07-locks-rate-limits-and-idempotency.md)) | One more call for each request |
| The worker dies between the mail and its confirmation | Another worker takes the order again after two seconds. The mail service knows the ID ([Module 06](../../modules/06-pubsub-streams-and-queues.md)) | The mail service must support such IDs |
| Valkey crashes | An append-only file, and no eviction ([Module 09](../../modules/09-persistence-and-snapshots.md)) | If the whole machine fails, up to one second of orders is lost. A shop that cannot accept this needs a database, or `appendfsync always` |

The stock on the page is not cached. It is one quick read, and an old number would annoy the customers.

## A trap that the test found

In the first version the worker ended as soon as Valkey was killed. The client library connects again by itself, but the call that was running fails, and nobody caught this error. The shop went on selling, no mail was sent, and no reservation was given back. Now each task of the worker catches the error, waits half a second and goes on. The lesson: a client that reconnects does not repeat your command. Test the crash, not only the start.

## What is left out

There is no login, so anybody can use any name. A real limit also needs the address or the account. Payment is only one call without money. There is one server, no TLS and no users; [Module 10](../../modules/10-replication-and-sentinel.md) and [Module 12](../../modules/12-operations-security-and-migration.md) show both. All keys of a sale share one hash tag, so the demo would also run in a cluster, but one sale would still use only one server ([Module 11](../../modules/11-cluster.md)).
