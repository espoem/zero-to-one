# Demo: orders and payments

A shop takes orders, and a second service charges the money. The two talk only through Kafka. The demo shows how both stay correct when a program is killed, when the payment provider is down, and when an event cannot be handled.

## Run it

You need Node.js 26 and a container engine with 3 GB of free memory. From the track directory:

```bash
npm ci
mise exec -- npm run demo:e2e
```

The command starts Kafka, PostgreSQL and Kafka Connect, runs [the test](e2e.test.ts), and removes everything. It takes about a minute after the images are downloaded. The ports 4000, 4100, 8083, 9092 and 55432 must be free, so stop the containers of the modules first. If your Compose is a separate program, set `COMPOSE=docker-compose`.

To play with it yourself, start the parts by hand:

```bash
docker compose -f examples/demo/docker-compose.yml up -d --wait
cd examples/demo
node setup.ts
node provider.ts &
node orders.ts &
node payments.ts &
curl -X POST localhost:4000/orders -d '{"id": "o-1", "amount": "40", "currency": "EUR"}'
curl localhost:4100/bookings
```

`curl -X PUT localhost:4100/available -d false` turns the provider off, and `true` turns it on again.

## Architecture

```mermaid
flowchart LR
    C["Customer"] -->|"HTTP"| O["orders.ts"]
    O -->|"one transaction"| ODB[("orders and outbox")]
    ODB -->|"log of the database"| D["Debezium in Connect"]
    D --> T[["shop.order"]]
    T --> P["payments.ts"]
    P -->|"one transaction"| PDB[("payments, processed and waiting events")]
    P -->|"HTTP with event ID"| V["provider.ts"]
    P -->|"cannot be handled"| X[["shop.order.payments-dead"]]
    X --> R["replay.ts"]
    R --> T
```

| File | Role |
| --- | --- |
| [`orders.ts`](orders.ts) | HTTP service. Saves the order and its event in one transaction, and knows nothing about Kafka |
| [`setup.ts`](setup.ts) | Creates the topics and the connector, and waits until Debezium reads |
| [`payments.ts`](payments.ts) | Consumer. Handles each event once, lets events wait, sends dead letters |
| [`provider.ts`](provider.ts) | A stand-in for the payment provider |
| [`replay.ts`](replay.ts) | Sends dead letters back after a repair |
| [`sql/`](sql) | The tables of both services, each in its own database, with one old order as seed data |

## What happens to an event

```mermaid
flowchart TD
    A["Event arrives"] --> B{"ID known?"}
    B -->|"yes"| Z["Commit the offset"]
    B -->|"no"| C{"Does an earlier event of this order wait?"}
    C -->|"yes"| W["Wait behind it"]
    C -->|"no"| E{"Handle it"}
    E -->|"works"| S["Save the effect and the ID together"]
    E -->|"provider is down"| W
    E -->|"cannot be handled"| X["Send it to the dead-letter topic"]
    S --> Z
    W --> Z
    X --> Z
```

The offset moves on in every case. One order that waits does not stop the others.

## The decisions

| Problem | Decision | Price |
| --- | --- | --- |
| The service saves an order and dies before it sends the event | The event is a row in the same transaction ([Module 09, § 7](../../modules/09-kafka-connect-and-change-data-capture.md#7-events-from-an-outbox-table)) | Connect has to run, and the database keeps its log until Debezium has read it |
| The same event comes twice | The ID of the event is saved together with its effect ([Module 04, § 3](../../modules/04-consumers-groups-offsets-and-rebalancing.md#3-make-repetition-harmless)) | One row for each event. Delete rows that are older than the retention time |
| The program dies between the call to the provider and its own commit | The event ID is also the idempotency key of the call | The provider must support such keys |
| The provider is down | Events wait in a table, in the order of each key ([Module 14, § 4](../../modules/14-testing-event-driven-patterns-and-version-history.md#4-retry-without-losing-the-order)) | During a long failure the table grows. Watch the age of its oldest row, because the lag shows nothing |
| An event cannot be handled at all | It goes to a dead-letter topic, and the next event goes on | Later events of the order may come first, so each handler must bear that |
| A cancellation is handled before the order itself | The service remembers cancelled orders and does not charge them | One more table |

The provider is called inside the database transaction. This keeps the code short, but a slow provider holds a connection for up to two seconds. With much traffic, first save "payment started", then call, then save the result.

## Two traps that the test found

**Events before the slot are lost.** The order service deletes its outbox row at once, because Debezium reads the insert from the log. But the log is kept only from the moment when the replication slot exists. Our first test placed an order right after creating the connector. The order was saved, and its event never came. That is why `setup.ts` waits until the slot is in use. The same loss threatens whenever a slot is deleted while the service runs.

**A replay can overtake the present.** In an early version the test cancelled an order and replayed its dead letter immediately. The replayed event arrived before the cancellation, so the customer was charged and then got the money back. The end result was right, but not nice. A group without lag does not prove that nothing is on its way: a cancellation can still wait in PostgreSQL until Debezium publishes it. So the test waits until the payment service knows the cancellation. In production, let the order service confirm that an order is still open, or accept a charge with a refund.

## What is left out

One broker, passwords in the files, no TLS, no schemas in a registry, no metrics. The payment service does not tell the order service that the money has arrived; that would need a second outbox in the other direction and is the same mechanism again.
