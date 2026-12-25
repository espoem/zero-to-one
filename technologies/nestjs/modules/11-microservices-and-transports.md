# Module 11 — Microservices and Transports

A microservice in Nest is an application that listens to messages and not to HTTP. The code looks almost the same. The network between the parts is new, and it can fail in the middle of each call.

**After this module you can:**

- decide whether you need a second service;
- choose between a request and an event;
- explain what happens to an answer that comes too late;
- choose a transport by what it does with a message when nobody listens;
- find the traps of an application that speaks HTTP and messages.

**You need:** [Module 06](06-guards-interceptors-filters-and-middleware.md) and [Module 10](10-queues-caching-and-resilience.md).

---

## 1. Do you need a second service?

A call inside one process takes less than a microsecond, and it does not get lost. A call over the network is slower by a factor of a thousand, and it can fail in three places. You also lose the shared transaction.

**Good reasons** for a split: two teams want to release on their own; one part needs much more memory or many more processes; one part must keep running when the other is down.

**Bad reasons:** the code is hard to understand. Clear modules solve that ([Module 04](04-modules-and-circular-dependencies.md)). A bad border between modules becomes a bad border with a network in it.

Start with one application and good modules. Split it when one of the good reasons is there.

---

## 2. Requests and events

```mermaid
sequenceDiagram
    participant A as Bookings
    participant B as Payments
    participant C as Mails
    A->>B: send("pay", …)
    B-->>A: answer
    A-)C: emit("booking.created", …)
    Note over A,C: nobody waits for an answer
```

```typescript
@Controller()
export class PaymentsController {
  @MessagePattern('pay') // a request: the result goes back
  pay(@Payload() payment: PaymentDto) {}

  @EventPattern('booking.created') // an event: no answer
  onBooking(@Payload() booking: BookingCreated) {}
}

const service = await NestFactory.createMicroservice<MicroserviceOptions>(AppModule, {
  transport: Transport.TCP,
  options: { host: '0.0.0.0', port: 4000 }, // the default is localhost and 3000
});
await service.listen();
```

The other side gets a client:

```typescript
ClientsModule.register([
  { name: 'PAYMENTS', transport: Transport.TCP, options: { host: 'payments', port: 4000 } },
]);

constructor(@Inject('PAYMENTS') private readonly payments: ClientProxy) {}

const receipt = await firstValueFrom(
  this.payments.send<Receipt>('pay', payment).pipe(timeout(2_000)),
);
```

|               | `send`                   | `emit`                      |
| ------------- | ------------------------ | --------------------------- |
| Use it for    | "I need the result now"  | "This has happened"         |
| Starts        | When somebody subscribes | At once                     |
| An error      | Comes back to the caller | Stays in the receiver       |
| Receiver down | You notice it            | It depends on the transport |

- **`send` without a subscriber does nothing.** There is no error either. Always use `firstValueFrom`, or return the Observable from a controller.
- **`send` has no time limit.** Always add `timeout`. The limit ends only the waiting; the other side continues to work. So a repeated request must be safe ([Module 10](10-queues-caching-and-resilience.md#2-requests-that-come-twice)).
- **A chain of requests is weak.** If A asks B, and B asks C, all three must be up. Five services that each work 99.9 % of the time give 99.5 % together. Prefer events where nobody needs the answer now.

---

## 3. One connection, many calls

All calls of a client share one connection. Two problems follow: where does a message end, and to whom does an answer belong?

### Where does a message end?

TCP delivers a stream of bytes. One read can bring half a message or three messages. So the TCP transport writes the length first: `13#{"id":"b7e1"}`.

<!-- algorithm: READ-FRAMES lib=../examples/lib/11-frames.ts#readFrames -->

```text
READ-FRAMES(buffer, maxLength)
1   // invariant: messages + rest is always the whole stream, and nothing is lost or doubled
2   while buffer contains "#"
3       size = the number before "#"      // error if it has other signs than digits
4       if size > maxLength: error
5       if fewer than size units follow: break
6       take the message out of the buffer
7   return the messages and the rest      // the rest waits for the next chunk
```

**Optimizations:** The length lets the reader jump over the text without looking for its end, and the text may contain any character. The limit protects the memory: without it, a stranger could announce a message of many gigabytes. The simple version here looks at the start of a long message again with each chunk; a faster one remembers the size.

The length counts UTF-16 units, as JavaScript does. A Python client that uses `len()` works until the first emoji arrives.

Implementation: [TypeScript](../examples/lib/11-frames.ts), [Python](../examples/python/lib/frames.py) and [Scala](../examples/scala/lib/Frames.scala). A test uses it to call a real Nest service without Nest.

### Whose answer is it?

Each request gets an ID, and the answer brings it back. The client keeps a list of open calls.

<!-- algorithm: BEGIN lib=../examples/lib/11-calls.ts#begin -->

```text
BEGIN(calls)
1   // invariant: an ID is never used twice, also not on a new connection
2   calls.lastId = calls.lastId + 1
3   add calls.lastId to calls.waiting
4   return calls.lastId
```

<!-- algorithm: FINISH lib=../examples/lib/11-calls.ts#finish -->

```text
FINISH(calls, id)
1   // invariant: each call ends exactly once: by an answer, a timeout or a lost connection
2   if id is not in calls.waiting: return unknown       // too late, ignore it
3   remove id from calls.waiting
4   return known
```

**Optimizations:** One connection serves many calls, so there is no new handshake for each one. Answers may come in any order, so a slow call does not block a fast one. The price: if the connection breaks, all open calls fail together. Our version uses numbers; Nest uses random IDs, so that several clients can share a broker.

Implementation: [TypeScript](../examples/lib/11-calls.ts), [Python](../examples/python/lib/calls.py) and [Scala](../examples/scala/lib/Calls.scala). A [bounded model](../examples/tla/11-calls.tla.ts) lets answers come late, never or after a lost connection.

**After "Connection closed" you do not know** whether the other side did the work. The request may be lost, or only the answer.

---

## 4. Which transport?

The most important question: **what happens to an event when the receiver is down?**

| Transport | Message without a receiver | Take it for |
| --- | --- | --- |
| TCP (the default) | The connection fails | Two services without a broker |
| Redis | Lost | Signals that may get lost |
| NATS | Lost | Fast requests between many services |
| MQTT | Lost with the default quality of service (0) | Devices |
| RabbitMQ | Stays in the queue | Jobs and events that must arrive |
| Kafka | Stays in the log for a set time | Many readers, order, reading again |
| gRPC | The connection fails | Typed contracts between languages |

Two defaults are surprising:

- **RabbitMQ: `noAck` is `true`.** The broker forgets a message as soon as it has sent it. If your handler fails, the message is gone. For work that must not get lost, set `noAck: false` and `queueOptions: { durable: true }`, send with `persistent: true`, and confirm in the handler with `channel.ack(message)`.
- **Kafka: an error in an event handler repeats the message.** One message that always fails stops its partition. Count the attempts, and put such messages aside. For `send`, Kafka needs an extra topic for the answers with at least one partition per client process; it is made for events.

The code of the handlers stays the same if you change the transport. The guarantees do not.

**gRPC** has a contract in a `.proto` file. Fields that are not in the contract do not reach the client:

```typescript
@GrpcMethod('Bookings', 'Find')
find({ id }: { id: number }) {
  throw new GrpcNotFoundException('There is no such booking.');
}

service.useGlobalFilters(new GrpcExceptionFilter()); // without it, each error is UNKNOWN
```

Often you do not need this package at all. If your partners are not Nest applications, a normal client library in a provider gives you more control.

---

## 5. Errors, checks and context

**Errors.** Only `RpcException` tells the caller something. Everything else, also `NotFoundException`, arrives as "Internal server error":

```typescript
throw new RpcException({ code: 'ROOM_NOT_FOUND' });
```

On the HTTP side, translate the code into a status. Otherwise your clients get a `500` for a missing room.

**Checks.** Each service checks its own input. Another service can be old, or somebody else can reach the port. `ValidationPipe` throws HTTP errors, so give it a factory:

```typescript
new ValidationPipe({ whitelist: true, exceptionFactory: (errors) => new RpcException(errors) });
```

**Access.** The TCP transport has no sign-in and no encryption by default. Keep the port in a private network, or use `tlsOptions`.

**Context.** Send the request ID with each message, so that you find all log entries of one request:

```typescript
client.setOnDispatchHook((packet) => {
  packet.metadata = { 'x-request-id': requestId() };
});

context.getMetadata()?.['x-request-id']; // in the handler, from @Ctx()
```

**Contracts.** Both sides change at different times. Add fields, and ignore unknown ones. Do not rename or remove a field while somebody still sends or reads the old one.

---

## 6. HTTP and messages in one application

```typescript
const app = await NestFactory.create(AppModule, new NodeAdapter());
app.useGlobalPipes(new ValidationPipe());
app.connectMicroservice<MicroserviceOptions>(options, { inheritAppConfig: true });
await app.init(); // first the modules start …
await app.startAllMicroservices(); // … then the messages arrive
await app.listen(3000);
```

- **Global pipes, guards, interceptors and filters do not apply to messages.** Without `inheritAppConfig: true`, data comes in without a check. That includes `APP_GUARD`.
- **Set the global parts before `connectMicroservice()`.** Later ones are ignored.
- **If you start the messages first,** handlers can run before `onModuleInit` has finished.

At shutdown, a TCP service closes its connections at once, and open calls fail. With `gracefulShutdown: true` in the options, it finishes them first.

---

## 7. One process, many services

A booking needs a room, a payment and a mail, each in its own service. There is no shared transaction. A **saga** does the steps one by one, and each step has a step that takes it back:

```mermaid
flowchart LR
    A["Reserve the room"] --> B["Take the payment"] --> C["Confirm the booking"]
    B -->|"failed"| X["Release the room"]
    C -->|"failed"| Y["Return the payment"] --> X
```

- **Taking back is new work, not a rollback.** Others have seen the reservation in the meantime.
- **Taking back can fail too.** Try again until it works, so it must be safe to repeat.
- **Put the step that you cannot take back at the end.**
- Keep the state in a database, or the process forgets its place after a crash. `@nestjs/workflows` ([Module 10](10-queues-caching-and-resilience.md#1-work-after-the-answer)) does this for you.

Each service publishes its events through an outbox ([Module 08](08-persistence-transactions-and-outbox.md)) and remembers which events it has seen.

---

## 8. Then vs now

| Up to NestJS 11 | NestJS 12 |
| --- | --- |
| NATS with the package `nats` | `@nats-io/transport-node` (NATS 3) |
| gRPC errors arrive as `UNKNOWN`, or you write a filter | `GrpcNotFoundException` and others, with `GrpcExceptionFilter` |
| Kafka topics by name | Also by regular expression |
| Context for each message in an interceptor, after the guards | `registerPreRequestHook()`, before the guards |

The Kafka transport uses `kafkajs`. Its last stable release is from February 2023. For a new project with Kafka, look at a maintained client in a provider of your own.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Mails that nobody misses**

- **Naive assumption / failure mode:** RabbitMQ stores messages, so no mail gets lost.
- **Mechanism and observable signal:** With `noAck: true`, the broker deletes a message when it is sent; at each release some mails are missing, and there is no error.
- **Production practice and trade-off:** `noAck: false`, a confirmation after the work and a dead-letter exchange that takes the refused messages; a message can now come twice, so the handler must notice it.

**Case 2: A public door without a check**

- **Naive assumption / failure mode:** The application has a global `ValidationPipe` and a global guard, so all input is checked.
- **Mechanism and observable signal:** The connected microservice has neither; a wrong event goes into the database, and the error appears days later in another place.
- **Production practice and trade-off:** `inheritAppConfig: true` and a test that sends a wrong message; guards that need an HTTP request must then handle messages as well.

## Expert and Niche Boundary Cases

- **Half a letter in a chunk — Trigger:** a chunk ends inside an emoji, and the reader turns each chunk into text on its own. **Observable signal:** a broken character, a wrong length, and then all messages on this connection are unreadable. **Blast radius:** all calls that share it. **Decision/containment rule:** decode with `setEncoding('utf8')`, which keeps the half character. Proof: [`../examples/11-microservices.test.ts`](../examples/11-microservices.test.ts) › `"a program without Nest can call a service"`.
- **The timeout that hides work — Trigger:** the caller gives up after two seconds and tries again, while the first request still runs. **Observable signal:** the service has more open requests than there are callers. **Blast radius:** the slow service gets even slower. **Decision/containment rule:** few attempts, a circuit breaker and requests that are safe to repeat. Proof: [`../examples/11-microservices.test.ts`](../examples/11-microservices.test.ts) › `"a timeout ends the waiting and not the work"`.
- **One broken connection, many errors — Trigger:** the service restarts while calls are open. **Observable signal:** all of them fail in the same millisecond with "Connection closed". **Blast radius:** all callers in this process. **Decision/containment rule:** `gracefulShutdown: true` in the service, and repeat only what is safe. Proof: [`../examples/11-microservices.test.ts`](../examples/11-microservices.test.ts) › `"all open calls fail when the connection breaks"`.
- **An error without a listener — Trigger:** an event handler throws, and the transport has no memory. **Observable signal:** a log entry in the receiver; the sender knows nothing. **Blast radius:** one event, for ever. **Decision/containment rule:** use a transport that keeps messages, or the outbox. Proof: [`../examples/11-microservices.test.ts`](../examples/11-microservices.test.ts) › `"send does nothing without a subscriber, and emit starts at once"`.

## Continuity

- **Previous module:** [Module 10: Queues, Caching and Resilience](10-queues-caching-and-resilience.md)
- **Next module:** [Module 12: OpenAPI, WebSockets and GraphQL](12-openapi-websockets-and-graphql.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 11 of the ordered route.
- **Cross-track ownership:** optional reading: [distributed-systems · Module 09](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md) covers sagas and transactions in full, and [kafka · Module 04](../../kafka/modules/04-consumers-groups-offsets-and-rebalancing.md) covers consumers. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. When do you split an application into services?</summary>

When teams must release on their own, or when parts need different resources or must survive each other. Not to clean up the code. See [§ 1](#1-do-you-need-a-second-service).
</details>

<details><summary>2. What is the difference between `send` and `emit`?</summary>

`send` asks and waits for an answer; it starts only with a subscriber. `emit` tells that something has happened and starts at once. See [§ 2](#2-requests-and-events).
</details>

<details><summary>3. The connection breaks during a call. Was the work done?</summary>

You cannot know. The request or the answer may be lost. So the request must be safe to repeat. See [§ 3](#whose-answer-is-it).
</details>

<details><summary>4. Why does a TCP protocol need a length or a separator?</summary>

TCP is a stream. One read can bring half a message or several. See [§ 3](#where-does-a-message-end).
</details>

<details><summary>5. Which transports keep an event while the receiver is down?</summary>

RabbitMQ with a durable queue, and Kafka. Redis and plain NATS lose it. See [§ 4](#4-which-transport).
</details>

<details><summary>6. Your service throws `NotFoundException`. What does the caller get?</summary>

"Internal server error". Throw an `RpcException` with a code. See [§ 5](#5-errors-checks-and-context).
</details>

<details><summary>7. What must you know about global guards in a hybrid application?</summary>

They do not apply to messages without `inheritAppConfig: true`. See [§ 6](#6-http-and-messages-in-one-application).
</details>

<details><summary>8. How do you undo a payment when a later step fails?</summary>

With a step that returns the money. It is new work, it can fail, and it must be safe to repeat. See [§ 7](#7-one-process-many-services).
</details>
