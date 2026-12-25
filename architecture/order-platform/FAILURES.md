# What breaks, and what the platform does

Each case below describes one failure in the whole system. The end-to-end test causes it for real: it kills programs, stops servers and lets the payment provider misbehave. Read [ARCHITECTURE.md](ARCHITECTURE.md) first.

Every test of a failure ends with the same check. It compares the shelf, the orders and the money:

- pieces on the shelf = pieces delivered − pieces in confirmed orders;
- the provider has charged exactly the confirmed orders, with the right amount;
- every order has ended, and no reservation is open.

A check of this kind is worth more than many checks of single steps. It also finds errors that nobody thought of. A real shop runs it every night on its real data.

All tests are in [`platform.test.ts`](examples/e2e/platform.test.ts).

## The customer sends the order twice

The answer of the API gets lost, and the page sends the order again. Without protection, the customer gets two lamps and pays twice.

The page creates a key for each order and sends it with every attempt. The table has a unique constraint on the customer and the key, so the second insert does nothing, and the API returns the first order. The database decides, so this also works for 30 requests at the same moment and for many copies of the API. If the same key comes with other products, the API answers 422, because this is a mistake in the page.

**Test:** `"one key gives one order, however many requests arrive at once"`

## Forty customers want seven pieces

A program that first reads the number of pieces and then writes the new one sells too many. Two orders read 1 and both write 0.

The stock consumer does both in one transaction of MongoDB with a snapshot. If two transactions change the same product, one of them stops with a write conflict and runs again with the new number. Exactly seven orders are confirmed, and the others are refused before anybody asks for money. The test runs two copies of the consumer, because a single one takes the orders one after the other and would hide the error.

The product page may still show a piece that has just been sold, because it can be five seconds old. This is no error. The page informs, and the reservation decides.

**Tests:** `"more buyers than pieces: exactly the pieces are sold, and nobody else pays"`, `"a piece that somebody is just taking is not sold a second time"`, `"an order with two products takes both or none"`

## The price changes while the customer reads

The customer sees 10 €, and the shop changes the price to 12 €. Neither price is right for this order: the customer has not agreed to 12 €, and the shop may not want to sell for 10 €.

The order contains the price that the page showed. The owner of the prices compares it and refuses the order if it differs. The page can then show the new price and ask again.

**Test:** `"a customer never pays a price that the page did not show"`

## The provider takes the money, and its answer gets lost

This is the most expensive mistake in this list. After a timeout, a simple program cancels the order. The customer has paid and gets nothing.

A missing answer means "unknown". The order stays `reserved`, and the worker asks again with the ID of the order as key. The provider keeps its first result for each key, so the second request returns it and takes no money.

```ts
const response = await fetch(`${settings.PROVIDER_URL}/charges`, {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'idempotency-key': id },
  body: JSON.stringify({ totalCents }),
  signal: AbortSignal.timeout(settings.PROVIDER_TIMEOUT_MS),
});
if (!response.ok) throw new Error(`status ${response.status}`); // try again later, never cancel
```

This works only with a provider that supports such keys. If yours does not, look for a payment with your order number before you charge again.

**Test:** `"a lost answer of the provider does not charge twice and does not cancel"`

## The provider declines

This is an answer, so the order ends. The pieces must go back. The new state and the message `order.cancelled` are written in one transaction, so the shelf hears about it even if the worker dies one moment later.

**Test:** `"a declined payment brings the pieces back"`

## The provider is down for an hour

Orders wait in the state `reserved`, and the worker tries again after growing pauses. The rest of the platform must not notice. Payments have a loop of their own, so new orders still travel to the stock service.

One effect stays: the waiting orders hold their pieces. If this is a problem, cancel an order after some time, but only after you have asked the provider whether it was paid, and only while no charge is on its way.

**Test:** `"while the provider is down, other orders still reach the stock service"`

## A program dies in the middle of its work

The test kills each of the four programs again and again with `SIGKILL`, while customers buy. The program has no chance to finish anything. Another process starts it again, as Kubernetes would do.

| Program dies | What is left | What repairs it |
| --- | --- | --- |
| Orders API, before the commit | Nothing | The customer sends the order again with its key |
| Orders API, after the commit | The order and its outbox message | The answer is lost, and the repeated request finds the order |
| Orders worker, after sending to Kafka | The message is still in the outbox | It is sent again, and the stock service finds its stored result |
| Orders worker, after charging | The order is still `reserved` | The lease ends, and the provider repeats its answer |
| Stock consumer, after taking the pieces | The reservation, but no answer and no commit | Kafka gives the record again, and the stored result is sent |

**Tests:** `"killing the orders api again and again loses and repeats nothing"`, and the same for `orders worker`, `stock api` and `stock consumer`

The records of a killed consumer wait a moment. Kafka gives its partitions to another program only when its session has ended, here after 6 seconds. The default is 45.

One more thing is left. The first version of this project passed most runs, and in some runs all orders of one product stood still for a minute. MongoDB does not notice that a killed client is gone. Its open transaction keeps the changed product, and every other transaction that wants to change it gets a write conflict. The server ends such a transaction only after `transactionLifetimeLimitSeconds`, which is 60 by default.

Our transactions take some milliseconds, so the limit here is 4 seconds. Choose it well above your slowest transaction, and well below the time that customers accept. PostgreSQL behaves differently: when the connection of a killed program closes, the server undoes its transaction at once.

**Test:** `"a dead transaction holds a product only for some seconds"`

## Kafka is away

The shop goes on selling. The API writes only to PostgreSQL, and the messages wait in the outbox. When Kafka comes back, all orders end.

A detail of `@nestjs/outbox` matters here. After 20 failed attempts, it moves a message to its dead letters. With the default waiting times, this happens in less than an hour, and good orders then stop for ever. The platform sets the highest possible number of attempts, because a message is not wrong when Kafka is down.

**Test:** `"while Kafka is away, the shop accepts orders and finishes them later"`

## Valkey is away

The product page reads MongoDB directly, and the order limit is off. Each call to Valkey ends after 0.2 seconds at most, so the shop becomes slower but stays open.

This choice depends on the purpose. A limit that protects the shop from too much work may be off for some minutes. A limit for wrong passwords must not be off, and such a program should refuse the request instead.

**Test:** `"without Valkey, pages and orders still work"`

## A database is away, or it restarts under load

The API answers 503, and the page tries again with the same key. The consumers wait with the record in their hands and try it again. They do not commit it, and they do not send it to the dead letters.

Give every wait a limit. PyMongo repeats a failed transaction for two minutes before it reports an error, and the log is silent all that time. The stock service stops after 5 seconds, writes a line and tries again.

The Node.js driver `pg` hides another trap. Its pool listens for errors of a connection only while the connection is idle. If the server closes a connection between two queries of a transaction, nobody listens, and Node.js ends the whole program. All other requests of this program then get no answer at all instead of a 503. The orders service therefore gives each connection a listener of its own.

**Tests:** `"while a database is away, records wait and do not get lost"`, `"a restart of postgres under load loses nothing"`, `"a restart of mongo under load loses nothing"`, and in [`database.test.ts`](examples/database.test.ts) `"negative: a server that stops during a transaction ends the transaction and not the program"`

## Somebody reads the topics again from the start

An operator resets the offsets of a group, or its offsets have expired. Every event of the past comes again. Nothing may change: the state of an order knows all of its events, and every reservation has its result.

This protection ends when you delete old orders or reservations. Keep them longer than Kafka keeps the events.

**Test:** `"reading both topics again from the start changes nothing"`

## A broken record

A record with wrong JSON fails today and will fail tomorrow. A reader that tries it again for ever blocks all later orders that this program reads. The reader sends such a record to a dead-letter topic with the reason, and goes on.

The difference is important: a **wrong record** goes to the dead letters, and an **early record** waits. If you treat a database failure as a wrong record, one restart of a database moves hundreds of good orders to the dead letters.

NestJS hides a trap here. The base class of its transports starts an `@EventPattern` method and does not wait for the result. An error is only written to the log, and the program would commit a record that it has not handled. The transport of this project waits for the result and commits after it.

**Tests:** `"a wrong record goes to the dead letters, and the next orders go on"`, and in [`kafka-server.test.ts`](examples/kafka-server.test.ts) `"negative: the error of a handler reaches the transport, so nothing is committed"`

## A customer asks where the order is

One order leaves lines in the logs of three programs. The API gives every order a trace ID in the format of W3C Trace Context, or takes the one that the caller sends. The ID travels in the order, in the headers of the outbox and in the headers of Kafka. One search in the logs then shows the whole way of the order.

**Test:** `"one trace ID leads through all programs, also when the caller sends it"`

## Questions to discuss

<details><summary>1. Why does the platform reserve pieces before it charges, and not the other way round?</summary>

The second step can fail, and then the first one must be undone. Returning a reservation is free and invisible. Returning money costs a fee and takes days. Put the step that is hard to undo last. More in [The life of an order](ARCHITECTURE.md#the-life-of-an-order).

</details>

<details><summary>2. Why does the orders service need an outbox, but the stock consumer does not?</summary>

The question is who repeats the work after a crash. Nobody repeats an HTTP request for us, so the message must be saved together with the order. Kafka repeats a record until it is committed. More in [How a message gets from one service to the other](ARCHITECTURE.md#how-a-message-gets-from-one-service-to-the-other).

</details>

<details><summary>3. The stock consumer commits the offset before it sends the answer. What happens after a crash in between?</summary>

The pieces are taken, and the answer is never sent. The order waits in `placed` for ever, and its pieces are missing from the shelf. The comparison of all systems finds it, but no single service reports an error.

</details>

<details><summary>4. Could one transaction over PostgreSQL, Kafka and MongoDB replace the saga?</summary>

Kafka does not take part in transactions of databases, and neither does a payment provider. Even with two databases that support two-phase commit, a crash of the coordinator would leave rows locked in both. The saga accepts that the order is visible in a middle state, and it gives that state a name.

</details>

<details><summary>5. A new version of the stock service sends <code>stock.reserved</code> with a new field. Which service do you release first?</summary>

Any of them. Readers ignore fields that they do not know. A field that the reader needs is different: release the stock service first, and let the reader accept old events without the field, because Kafka still has them.

</details>

<details><summary>6. What do you measure to know that the platform is healthy?</summary>

The age of the oldest order that has not ended is the best single number. It grows with every failure that keeps orders from ending. It says nothing about orders that you could not accept, so count the answers 503 as well. Then look at the age of the oldest outbox message, the lag of both consumer groups, and the number of dead letters. The nightly comparison of shelf, orders and money finds what the numbers miss.

</details>
