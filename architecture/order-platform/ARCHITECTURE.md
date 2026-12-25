# Architecture of the order platform

This document explains how the parts work together and why each part is there. [FAILURES.md](FAILURES.md) shows what happens when a part breaks.

## The task

A shop sells products with a limited number of pieces. The platform must keep four promises:

1. **Every accepted order ends.** It is confirmed, refused or cancelled, and it does not disappear.
2. **No piece is sold twice.**
3. **A customer pays exactly for a confirmed order,** once, and the price is the one that the page showed.
4. **A failure of one part does not close the shop,** if the part is not necessary at that moment.

All four must hold while programs crash, networks lose answers and servers restart.

## The parts

```mermaid
flowchart LR
    B["Customer"] -->|"POST /orders"| OA["orders api (NestJS)"]
    B -->|"GET /products"| SA["stock api (FastAPI)"]
    subgraph O["Orders service"]
        OA --> PG[("PostgreSQL: orders and outbox")]
        OW["orders worker (NestJS)"] --> PG
    end
    subgraph S["Stock service"]
        SA --> MO[("MongoDB: products and reservations")]
        SC["stock consumer (Python)"] --> MO
    end
    OA -.->|"counts requests"| VK[("Valkey")]
    SA -.->|"keeps pages"| VK
    OW -->|"topic orders"| K[["Kafka"]]
    K --> SC
    SC -->|"topic stock"| K
    K --> OW
    OW -->|"HTTP"| P["Payment provider"]
```

| Program | Reads | Writes | How many copies |
| --- | --- | --- | --- |
| Orders API | PostgreSQL, Valkey | PostgreSQL, Valkey | Any number |
| Orders worker | PostgreSQL, topic `stock` | PostgreSQL, topic `orders`, the provider | One for each partition at most does useful work with the topic |
| Stock API | MongoDB, Valkey | MongoDB, Valkey | Any number |
| Stock consumer | MongoDB, topic `orders` | MongoDB, topic `stock` | The same limit as the worker |

**Each fact has one owner.** Only the orders service writes orders, and only the stock service writes pieces and prices. No service opens the database of the other one. If the stock service needs something about an order, the event must contain it.

An API and its background program are two processes. A crash in the background does not break the pages, and you can add copies of one without the other.

## The life of an order

```mermaid
stateDiagram-v2
    [*] --> placed: the customer sends the order
    placed --> reserved: stock.reserved
    placed --> refused: stock.refused
    reserved --> confirmed: the provider says paid
    reserved --> cancelled: the provider says declined
    refused --> [*]
    confirmed --> [*]
    cancelled --> [*]
```

An order needs changes in three systems: the shelf, the money and the order itself. No transaction covers all three. The platform therefore uses a **saga**, a chain of local transactions. If a later step fails, an earlier step is undone by a new action. Here, only one step needs that: after a declined payment, the pieces go back to the shelf.

The order of the steps is a decision. Pieces can go back to the shelf silently. A payment that goes back costs a fee and annoys the customer. So the platform reserves first and charges second.

One function, `advance`, decides about every step. It gets the state and the event, and returns the new state and the message for the stock service. It has four rules, and a [bounded model](examples/tla/order-saga.tla.ts) checks them for two orders and one piece, in every order of messages and crashes:

- Nobody pays for pieces that the shelf does not hold.
- An order is confirmed only if it is paid.
- The stock service hears about the end of every order that holds pieces.
- A late or repeated message never opens an order again.

<!-- algorithm: ADVANCE-ORDER lib=examples/lib/order-saga.ts#advance -->

```text
ADVANCE-ORDER(state, event)
  1  // invariant: refused, confirmed and cancelled are final
  2  if (state, event) is a step of the diagram
  3      return the new state and what the stock service must hear
  4  if event is what led to state, now or earlier
  5      return KNOWN                         ▹ a repetition changes nothing
  6  error IMPOSSIBLE                         ▹ a program is wrong
```

**Optimizations:** the state of the order also shows which events have already happened. The service therefore needs no table of processed messages, which saves one write for each message and the cleaning of that table. The trade-off is that it works only for events that move an order forward. An event such as "add 5 pieces" can legally come twice, so a delivery to the shelf has an ID that is stored.

## One order, step by step

```mermaid
sequenceDiagram
    participant C as Customer
    participant A as Orders API
    participant D as PostgreSQL
    participant W as Orders worker
    participant K as Kafka
    participant S as Stock consumer
    participant M as MongoDB
    participant P as Provider
    C->>A: POST /orders with Idempotency-Key
    A->>D: one transaction: order (placed) and outbox message
    A-->>C: 202 with the ID of the order
    W->>D: take the outbox message
    W->>K: order.placed
    K->>S: order.placed
    S->>M: one transaction: take pieces, store the reservation
    S->>K: stock.reserved, wait until Kafka has it
    S->>K: commit the offset of order.placed
    K->>W: stock.reserved
    W->>D: order is reserved
    W->>D: claim the order for a payment
    W->>P: charge, key = order ID
    P-->>W: paid
    W->>D: one transaction: confirmed and outbox message
    W->>K: order.confirmed
    K->>S: order.confirmed
    S->>M: the reservation is sold
```

The customer gets the answer 202 and not 201. The order is safe, but nobody has looked at the shelf yet. The page then asks `GET /orders/{id}` until the order has ended.

## How a message gets from one service to the other

A program cannot change its database and send a message in one step. It can crash in between. The two services solve this in two different ways, because they start from different places.

**The orders service needs an outbox.** An HTTP request comes once. If the API saved the order and crashed before sending the message, nobody would repeat the request on our side. So the message is stored in the same transaction as the order, and the worker sends it afterwards.

**The stock consumer needs none.** Its input comes from Kafka, and Kafka gives a record again until its offset is committed. The consumer stores the result of the reservation under the ID of the order, sends the answer, waits for Kafka and only then commits. After a crash at any point, the record comes again. If the reservation was already stored, the consumer finds it and sends the same answer again. If not, it makes the reservation now.

| Rule | Where |
| --- | --- |
| Every message can come twice, so every reader must accept a repetition | `advance` in the orders service, the stored reservation in the stock service |
| All messages of one order have the ID of the order as key, so they stay in order | Topics `orders` and `stock` |
| All events that the orders service sends go to one topic. In two topics, `order.cancelled` could overtake `order.placed` | Topic `orders` |
| A record that breaks the contract goes to `orders.dead` or `stock.dead`, and the reader goes on | Both consumers |
| If a database is away, the reader waits. The record is fine and must not become a dead letter | Both consumers |
| A type that a reader does not know is ignored. This lets one service add an event before the other one needs it | Both consumers |

[`contracts/events.json`](contracts/events.json) has examples of good, unknown and broken events. The tests of both services read the same file. If one team changes an event and forgets the other team, a test fails before the release.

## Payments

A payment does not go through the outbox. The order itself is the job: the worker claims orders in the state `reserved` and calls the provider. Two reasons decided this:

- **A slow provider must not block messages.** The outbox sends a limited number of messages at once. If payments waited there, new orders would wait behind them.
- **The state already says everything.** A second list of jobs could disagree with the orders.

The worker moves `charge_at` into the future before the call. If it dies, the order becomes free again by itself. This is a lease, and it must be longer than the timeout of the call. The program refuses to start with other settings.

**No answer does not mean "declined".** After a timeout, the provider may have taken the money. The worker never cancels in this case. It asks again with the same key, and the provider returns its first result.

## Why these servers

| Server | What it does here | Why this one | When you can leave it out |
| --- | --- | --- | --- |
| PostgreSQL | Orders and outbox | The unique key, the row lock and the outbox need transactions over several tables | Never. This is the heart of the shop |
| MongoDB | Products and reservations | A product is a document with different fields for each kind of product. The conditional change of one product is one operation | If all products look alike, PostgreSQL does this as well. One database fewer is worth a lot |
| Kafka | Events between the services | Each service works while the other one is away, and events can be read again | With one service and one database, the outbox can call the code directly |
| Valkey | Product pages and the order limit | Many copies of a program must share a counter and a page, and losing them does no harm | With little traffic. The platform works without it |

An honest summary: a small shop does not need this architecture. One program with one PostgreSQL database keeps the same four promises with much less work. Two services make sense when two teams change them at different times, or when they need different amounts of hardware.

## Patterns and where to learn them

Each technology has a track of its own. This project uses them together and does not explain them again.

| Pattern | Here | Learn it in |
| --- | --- | --- |
| Transactional outbox | `orders.ts`, `database.ts` | [NestJS, Module 08](../../technologies/nestjs/modules/08-persistence-transactions-and-outbox.md) |
| Custom transport of NestJS | `kafka.ts` | [NestJS, Module 11](../../technologies/nestjs/modules/11-microservices-and-transports.md) |
| Consumer groups, offsets, dead letters | `kafka.ts`, `consumer.py` | [Kafka, Module 04](../../technologies/kafka/modules/04-consumers-groups-offsets-and-rebalancing.md) |
| Idempotent requests | `Idempotency-Key`, delivery ID | [System design, Module 10](../system-design/modules/10-contention-inventory-and-financial-correctness.md) |
| Saga | `order-saga.ts` | [Distributed systems, Module 09](../distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md) |
| Transactions over documents | `store.py` | [MongoDB, Module 07](../../technologies/mongodb/modules/07-transactions-and-guarantees.md) |
| Leases on rows with `SKIP LOCKED` | `payments.ts` | [PostgreSQL, Module 08](../../technologies/postgres/modules/08-concurrency-mvcc-and-isolation.md) |
| Cache that may fail | `pages.py`, `order-limit.ts` | [Valkey, Module 04](../../technologies/valkey/modules/04-caching.md) |
| Lifetimes and exception handlers of FastAPI | `api.py` | [FastAPI](../../technologies/fastapi/README.md) |

## Limits

- There is no sign-in. The name of the customer comes from the request. Put a gateway with authentication in front of it, or add it as the NestJS and FastAPI tracks show. With a gateway, change `order-limit.ts` too: it counts by the address of the connection, so all customers of one gateway would share one limit.
- A customer cannot cancel an order. This needs one more event and one more race: a cancellation can meet a payment that is on its way.
- An order waits without a limit if the stock service stays away. A real shop cancels it after some time and tells the customer.
- A consumer handles one record at a time, for all of its partitions together. A record that waits for a database therefore holds up everything that this program reads. More copies give more speed, up to the number of partitions, which is 3 here.
- The orders service waits at most 2 seconds for a connection to PostgreSQL, but a query has no limit. If the server hangs and keeps its connections open, the requests hang too. `query_timeout` of `pg` adds this limit, but the migration then needs a longer one.
- Every server runs as one copy. The programs are ready for replicas, but the test does not show a failover.
- The outbox keeps nothing after sending. The orders, reservations and deliveries stay for ever.
- The dead letters need a person. No alarm is set.
