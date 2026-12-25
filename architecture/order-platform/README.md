# Order platform

A small shop that keeps its promises while its parts break. It combines six technologies of this repository in one working system: NestJS, FastAPI, Kafka, PostgreSQL, MongoDB and Valkey.

This is a **project** and not a learning track. It has no lessons, no glossary and no exam questions. Every technology has a track of its own, and no track needs this project. Come here when you know the parts and want to see them work together.

Verified against Node.js 26.15.1, TypeScript 7.1.2, Python 3.15.3, NestJS 12.7.6, FastAPI 0.168.4, Kafka 4.4.0, PostgreSQL 19.0, MongoDB 9.0.9 and Valkey 9.2.2 on 2026-12-24.

## What it does

A customer sees a product, orders some pieces and pays. Two services share the work:

- The **orders service** (NestJS, PostgreSQL) takes orders and payments.
- The **stock service** (FastAPI, MongoDB) knows the products, the prices and the pieces.

They talk only through events in Kafka. The interesting part is not the shop. It is what happens when an answer gets lost, a program is killed, or a server restarts in the middle of an order.

| Document | Question it answers |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | How do the parts work together, and why are they there? |
| [FAILURES.md](FAILURES.md) | What breaks, and what does the platform do? |
| [`contracts/events.json`](contracts/events.json) | What do the two services promise each other? |

## Run it

You need [mise](https://mise.jdx.dev/) and Docker or Podman with Compose. The four servers use about 1.1 GB of memory.

```bash
mise install
(cd ../.. && mise install && mise exec -- npm ci)  # the tools of the repository, for the bounded model
mise exec -- npm ci
mise exec -- npm test          # without containers: unit tests, contract tests, bounded model
mise exec -- npm run demo:e2e  # starts everything, breaks it, checks the books, cleans up
```

`demo:e2e` takes about four minutes. With another container program, name it: `COMPOSE="podman compose" CONTAINERS=podman`.

To look around by yourself, start the servers, the four programs and a payment provider that accepts everything:

```bash
docker compose up -d --wait
mise exec -- npm run build
mise exec -- node dist/orders/migrate.js
mise exec -- node dist/e2e/provider.js &
mise exec -- node dist/orders/worker.js &
mise exec -- node dist/orders/api.js &
(cd examples/python && exec mise exec -- uv run --frozen python -m stock.consumer) &
(cd examples/python && exec mise exec -- uv run --frozen uvicorn stock.api:app --port 4471) &
```

When both APIs have started, put a lamp on the shelf and buy it:

```bash
json='content-type: application/json'
curl -X PUT localhost:4471/products/lamp -H "$json" -d '{"name":"A lamp","priceCents":1000}'
curl -X PUT "localhost:4471/products/lamp/deliveries/$(uuidgen)" -H "$json" -d '{"pieces":5}'
curl localhost:4471/products/lamp
curl localhost:4470/orders -H "$json" -H "idempotency-key: $(uuidgen)" \
  -d '{"customer":"ada","items":[{"sku":"lamp","quantity":2,"priceCents":1000}]}'
```

The answer contains the ID of the order. Ask for it at `localhost:4470/orders/<id>`: after a moment its state is `confirmed`, and the shelf has 3 pieces. The terminal shows the five steps with one trace ID.

Stop everything with `kill $(jobs -p)` and `docker compose down -v`.

## Where to look first

| File | What it shows |
| --- | --- |
| [`lib/order-saga.ts`](examples/lib/order-saga.ts) | Every decision about an order, in one function without a database |
| [`orders/orders.ts`](examples/orders/orders.ts) | An order and its message in one transaction |
| [`orders/kafka.ts`](examples/orders/kafka.ts) | A NestJS transport that commits only handled records |
| [`orders/payments.ts`](examples/orders/payments.ts) | Payments with a lease, a key and unknown answers |
| [`stock/store.py`](examples/python/stock/store.py) | Reservations that survive repetition and competition |
| [`stock/consumer.py`](examples/python/stock/consumer.py) | A consumer that needs no outbox |
| [`stock/pages.py`](examples/python/stock/pages.py) | A cache that may be away |
| [`e2e/platform.test.ts`](examples/e2e/platform.test.ts) | All failures, and the comparison of shelf, orders and money |
| [`tla/order-saga.tla.ts`](examples/tla/order-saga.tla.ts) | The four rules for an order as a bounded model |

## Try to break it

Change one line, run `demo:e2e`, and see which test finds it. Think about the result before you start it.

1. In `stock/consumer.py`, commit the record before `handle`.
2. In `orders/payments.ts`, cancel the order after a timeout.
3. In `stock/store.py`, remove the check for a known reservation.
4. In `orders/kafka.ts`, do not wait for the result of the handler.
5. In `docker-compose.yml`, remove the limit for the lifetime of transactions.

Limits of the project are listed in [ARCHITECTURE.md](ARCHITECTURE.md#limits).
