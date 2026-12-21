# Module 09: Queues and Durable Workflows

Asynchronous event processing and stateful orchestration are essential for resilient distributed architectures. Decoupling synchronous user-facing API handlers from long-running background tasks requires two core primitives: **Cloudflare Queues** (a distributed message broker delivering at-least-once message queues with batching and dead-letter routing) and **Cloudflare Workflows** (a durable execution engine that orchestrates multi-step, human-in-the-loop business logic with deterministic step replay).

---

## 1. Cloudflare Queues: At-Least-Once Messaging Architecture

Cloudflare Queues provides decoupled asynchronous message buffering directly within the edge runtime.

```mermaid
flowchart LR
    ProducerWorker["Producer Worker (API)"] -->|"env.MY_QUEUE.send(data)"| EdgeQueue["Cloudflare Edge Queue"]

    subgraph BatchingEngine ["Queue Ingestion & Batching"]
        EdgeQueue --> Buffer["Batch Buffer (Max 100 msgs or 5s)"]
    end

    Buffer --> ConsumerWorker["Consumer Worker (queue handler)"]
    ConsumerWorker -->|"Success"| Ack["msg.ack() -> Delete Message"]
    ConsumerWorker -->|"Failure / Exception"| RetryCheck{"Attempts > max_retries?"}
    RetryCheck -- "No" --> RetryQueue["msg.retry() -> Backoff Delay"]
    RetryCheck -- "Yes" --> DLQ["Route to Dead-Letter Queue (DLQ)"]
```

### Ingress and Egress Configuration in `wrangler.jsonc`

```jsonc
{
  "name": "payment-processor",
  "queues": {
    "producers": [{ "binding": "AUDIT_QUEUE", "queue": "audit-events" }],
    "consumers": [
      {
        "queue": "audit-events",
        "max_batch_size": 50,
        "max_batch_timeout": 5,
        "max_retries": 3,
        "dead_letter_queue": "audit-events-dlq",
        "max_concurrency": 20,
      },
    ],
  },
}
```

### Producing Messages

```typescript
export interface Env {
  AUDIT_QUEUE: Queue<AuditEvent>;
}

export interface AuditEvent {
  userId: string;
  action: string;
  timestamp: number;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const event: AuditEvent = {
      userId: 'user_101',
      action: 'PASSWORD_RESET',
      timestamp: Date.now(),
    };

    // Buffer to queue asynchronously without delaying HTTP response
    ctx.waitUntil(env.AUDIT_QUEUE.send(event));

    return new Response('Event accepted', { status: 202 });
  },
};
```

---

## 2. Consumer Batching and Partial Acknowledgments

Queues delivers messages in batches to the `queue()` export. Understanding error isolation requires utilizing **per-message acknowledgments**.

```typescript
export default {
  async queue(batch: MessageBatch<AuditEvent>, env: Env, ctx: ExecutionContext): Promise<void> {
    for (const msg of batch.messages) {
      try {
        await processAuditEvent(msg.body);
        // Explicitly acknowledge successful message
        msg.ack();
      } catch (err) {
        console.error(`Failed to process message ${msg.id}:`, err);
        // Explicitly schedule retry with exponential backoff delay
        msg.retry({ delaySeconds: Math.min(300, Math.pow(2, msg.attempts) * 5) });
      }
    }
  },
};
```

### The Unhandled Batch Exception Hazard

- If an unhandled exception escapes the `queue()` handler without per-message `msg.ack()`, Cloudflare Queues assumes the **entire batch failed**.
- All messages in that batch—including those that already processed successfully—are marked for redelivery.
- **Rule**: Always wrap per-message processing inside `try/catch` blocks and invoke `msg.ack()` or `msg.retry()` explicitly to avoid redundant work.

---

## 3. Cloudflare Workflows: Durable Execution and Replay Mechanics

While Queues excels at stateless message buffering, multi-day business processes (such as customer onboarding, multi-step payments, order fulfillment, and AI agent coordination) require **Durable Execution**.

Cloudflare Workflows (GA April 2025) allows developers to write standard TypeScript code that can execute over hours, days, or weeks. Workflows survive isolate evictions, system crashes, and network partitions by leveraging **deterministic step replay** backed by Durable Objects.

```mermaid
sequenceDiagram
    autonumber
    participant Engine as Workflow Engine (DO)
    participant Worker as Workflow Code (Isolate)
    participant ThirdParty as Payment Gateway

    Engine->>Worker: Execute Workflow Run
    Worker->>Worker: step.do("charge-card")
    Worker->>ThirdParty: Charge $100
    ThirdParty-->>Worker: Success (Tx: 9876)
    Note over Engine: Memoize step "charge-card" output: { tx: 9876 }

    Worker->>Worker: step.sleep("wait-for-fraud-review", "2 days")
    Note over Engine: Isolate Terminated! Zero memory billed for 2 days.

    Note over Engine: 2 Days Elapse: Scheduled Alarm Fires
    Engine->>Worker: Replay Workflow Run
    Worker->>Worker: step.do("charge-card")
    Note over Worker: SKIP! Return memoized { tx: 9876 } (No duplicate charge!)
    Worker->>Worker: step.do("send-receipt")
    Note over Worker: Execute step 2
```

---

## 4. Writing Workflows: `step.do`, `step.sleep`, and Determinism Rules

```typescript
import { WorkflowEntrypoint, WorkflowEvent, WorkflowStep } from 'cloudflare:workers';

export interface OrderPayload {
  orderId: string;
  userId: string;
  amount: number;
}

export class OrderFulfillmentWorkflow extends WorkflowEntrypoint<Env, OrderPayload> {
  async run(event: WorkflowEvent<OrderPayload>, step: WorkflowStep): Promise<void> {
    const { orderId, userId, amount } = event.payload;

    // 1. Step 1: Charge customer with automatic retry policy
    const chargeResult = await step.do(
      'charge-customer',
      {
        retries: { limit: 3, delay: '5 seconds', backoff: 'exponential' },
        timeout: '30 seconds',
      },
      async () => {
        return await processPaymentGateway(userId, amount);
      },
    );

    // 2. Step 2: Durable Sleep (isolate is evicted; zero compute cost during sleep)
    await step.sleep('wait-for-inventory-allocation', '1 hour');

    // 3. Step 3: Fulfill physical shipment
    const trackingNumber = await step.do('ship-order', async () => {
      return await reserveWarehouseItem(orderId, chargeResult.transactionId);
    });

    // 4. Step 4: Await External Webhook / Event
    const approval = await step.waitForEvent('customer-confirmation', {
      timeout: '7 days',
    });

    console.log(`Workflow complete for order ${orderId}, tracking: ${trackingNumber}`);
  }
}
```

### The Rule of Determinism

Because Workflows resume by replaying code from the top:

1. **Never generate non-deterministic state outside `step.do`**: Functions like `Math.random()`, `crypto.randomUUID()`, or `Date.now()` called outside a step will evaluate to a **different value** on every replay.
2. **Move side effects into `step.do`**: Database queries, network requests, and external API calls must be wrapped inside `step.do`. The return value must be JSON-serializable.

---

## 5. Cron Triggers: Scheduled Edge Tasks

For recurring cron jobs (e.g., hourly database vacuuming, nightly log aggregation), Workers supports **Cron Triggers** configured in `wrangler.jsonc`.

```jsonc
{
  "name": "nightly-cleanup",
  "triggers": {
    "crons": ["0 0 * * *", "*/15 * * * *"],
  },
}
```

### The `scheduled` Event Handler

```typescript
export default {
  async scheduled(event: ScheduledEvent, env: Env, ctx: ExecutionContext): Promise<void> {
    console.log(`Cron triggered at ${new Date(event.scheduledTime).toISOString()}`);
    console.log(`Cron pattern matched: ${event.cron}`);

    ctx.waitUntil(performDatabaseMaintenance(env));
  },
};
```

---

## 6. Then vs Now: Asynchronous Edge Execution

| Dimension | Then (Cron Workers & Queues Launch 2022) | Now (Cloudflare Workflows 2026) | Why It Changed |
| --- | --- | --- | --- |
| Multi-Step Orchestration | Complex DIY state machines on KV/DO with manual alarms | Cloudflare Workflows with native `step.do` and `step.sleep` | Manual actor state machines required hundreds of lines of fragile persistence and retry boilerplate. |
| Message Failures | Whole-batch failures triggered total redelivery | Partial batch acknowledgments (`msg.ack()`, `msg.retry()`) | Redelivering entire batches under single-message failures caused massive message duplication. |
| Workflow Replay | Not supported in standard Workers | Deterministic memoized replay backed by Durable Objects | Enables multi-day workflows that survive isolate crashes and platform maintenance seamlessly. |
| Compliance Scoping | Global placement only | Jurisdiction-Restricted Workflows (`eu`, `us`, `fedramp`) | Regulatory compliance (GDPR/FedRAMP) mandates restricting stateful workflow execution to specific regions. |

---

## 7. Production Gotchas and Edge Failure Modes

1. **Non-Serializable Step Return Payloads**: Passing circular structures, raw `Response` streams, or class instances as the return value of `step.do()` will throw a serialization error. Step outputs must be JSON-serializable.
2. **Missing DLQ on Queue Consumers**: Without configuring a `dead_letter_queue` in `wrangler.jsonc`, messages that persistently fail consumption will be discarded after `max_retries` are exhausted, resulting in lost data.
3. **Re-executing Code Outside `step.do`**: Writing a database `INSERT` outside `step.do` will cause that insert to execute again every time the workflow sleeps and resumes, corrupting database records.

---

## 8. Architectural Case Study: Resilient Order Pipeline with Queues and Workflows

```typescript
export interface Env {
  ORDER_WORKFLOW: Workflow;
}

export default {
  // Ingest incoming queue messages and trigger durable workflow instances
  async queue(batch: MessageBatch<OrderPayload>, env: Env, ctx: ExecutionContext): Promise<void> {
    for (const msg of batch.messages) {
      try {
        const order = msg.body;
        // Launch a discrete, durable workflow instance per order
        await env.ORDER_WORKFLOW.create({
          id: `order_${order.orderId}`,
          params: order,
        });
        msg.ack();
      } catch (err) {
        console.error('Failed to launch workflow for order:', err);
        msg.retry({ delaySeconds: 10 });
      }
    }
  },
};
```

---

## 9. Executable Models: Queue Retry/DLQ and Workflow Step Replay

### 9.1 Queue Batch Retry and Dead-Letter Routing

<!-- algorithm: QUEUES_PROCESS_BATCH lib=../examples/lib/edge-models.ts#QueuesEngine -->

```text
QUEUES_PROCESS_BATCH(engine, messages, consumer)
1   for each msg in messages
2       isAcked = false; isRetried = false
3       // invariant: each delivery ends in exactly one outcome — acknowledged or one retry/DLQ transition
4       try
5           await consumer(msg, {ack: sets isAcked, retry: sets isRetried})
6           if isRetried or not isAcked
7               msg.attempts = msg.attempts + 1
8               if msg.attempts > engine.maxRetries then engine.deadLetterQueue.append(msg)
9           else
10              engine.ackedMessages.append(msg.id)
11      catch
12          msg.attempts = msg.attempts + 1
13          if msg.attempts > engine.maxRetries then engine.deadLetterQueue.append(msg)
```

The per-message control flags isolate outcomes inside a batch: an explicit `ack()` records the message as done, while `retry()`, an unacknowledged return, or an exception all increment attempts and dead-letter only after exceeding `max_retries`. Implemented in [`../examples/lib/edge-models.ts`](../examples/lib/edge-models.ts) (`QueuesEngine`) and bounded-checked in `../examples/tla/09-queues-retry-dlq.tla.ts` (bounds: maxRetries 2, one message, 4 deliveries). Complexity is O(m) deliveries with O(1) state per message.

**Optimizations:** explicit per-message acknowledgements let a consumer avoid redelivering the whole batch on one poison message (trade-off: the consumer must await each message's outcome and handle partial failures); dead-letter routing preserves poison payloads for later redrive instead of losing them after max retries (trade-off: operators must monitor and redrive the DLQ).

### 9.2 Workflow Step Memoization on Replay

<!-- algorithm: WORKFLOW_RUN_STEP lib=../examples/lib/edge-models.ts#WorkflowInstance -->

```text
WORKFLOW_RUN_STEP(workflow, name, stepFn)
1   // invariant: a completed step closure executes at most once; every replay returns the memoized output for name
2   if workflow.stepOutputs.has(name)
3       return workflow.stepOutputs.get(name)
4   output = await stepFn()
5   workflow.stepOutputs.set(name, output)
6   return output
```

Persisting the output keyed by step name before returning is what makes a replay after crash or long sleep skip side effects while reproducing the same value. Bounded-checked in `../examples/tla/09-workflow-replay.tla.ts` (bounds: one step name, 4 run/crash actions). Complexity is O(1) map lookup per replayed step plus the one-time step execution.

**Optimizations:** memoizing only after the closure resolves prevents caching failed attempts so retries can re-run them (trade-off: a side effect followed by a crash before memoization can re-execute, so step bodies still need their own idempotency keys); JSON-serializable outputs keep replay state compact across isolates.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A non-deterministic idempotency key is generated outside `step.do`**

- **Naive assumption / failure mode:** generating a random payment idempotency key once before `step.do()` is harmless because the value reaches the gateway only inside the step.
- **Mechanism and observable signal:** on replay after `step.sleep()` or a restart, `crypto.randomUUID()` runs again before the memoized step lookup, so the gateway sees a different idempotency key for the same logical charge and processes the payment twice; billing logs show duplicate charges with different keys.
- **Production practice and trade-off:** generate identifiers inside a memoized `step.do()` or derive them deterministically from the order id and return them as the step output; the trade-off is an extra step or larger memoized payload in exchange for stable replay inputs.

**Case 2: Dead-letter redrive repeats a partially applied side effect**

- **Naive assumption / failure mode:** messages reaching the DLQ contain no durable progress, so redriving them after a bug fix simply retries the whole handler.
- **Mechanism and observable signal:** a consumer charges the card and then fails to write the receipt, exhausting retries into the DLQ; after the fix an operator redrives the message, the charge executes again, and downstream records show a duplicate transaction for the same message id.
- **Production practice and trade-off:** persist the message idempotency key with the milestone results and make the consumer short-circuit completed side effects on redrive; the trade-off is extra idempotency storage and lookup work to keep DLQ recovery safe.

**Case 3: Overlapping cron invocations when maintenance exceeds the schedule interval**

- **Naive assumption / failure mode:** a `*/15 * * * *` scheduled handler is expected to run alone because the previous invocation should have finished before the next tick.
- **Mechanism and observable signal:** a slow database maintenance pass runs longer than 15 minutes, so the next scheduled invocation starts concurrently and both issue deletes or updates on the same rows; logs show overlapping run timestamps, contention errors, and duplicated cleanup work.
- **Production practice and trade-off:** guard the job with a Durable Object alarm or lease so one run owns the schedule, and make maintenance idempotent; the trade-off is occasionally skipping a tick versus allowing concurrent mutations.

## Expert and Niche Boundary Cases

- **Failed messages reach the DLQ only after exhausting retries — Trigger:** a queue consumer repeatedly calls `msg.retry()` or throws on the same message. **Observable signal:** the first retry increments attempts without adding the message to the DLQ, and the retry after attempts exceed `maxRetries` moves it to the dead-letter queue while successful messages remain acked. **Blast radius:** premature DLQ routing sends recoverable messages aside; late DLQ routing loops poison messages indefinitely. **Decision/containment rule:** tune `max_retries` with backoff and monitor DLQ depth, then redrive idempotently. Proof: [`../examples/05-r2-workflows.test.ts`](../examples/05-r2-workflows.test.ts) › `"routes failed messages to Dead Letter Queue after exhausting max retries in Queues"` — asserts the acked message is recorded, the first retry leaves the DLQ empty, and the second retry moves attempts to 3 and lands in the DLQ for maxRetries 2.
- **Completed workflow steps replay from memoized output — Trigger:** a workflow resumes after a simulated crash or hibernation with an already completed step. **Observable signal:** the first step's closure execution count stays at 1 across replay while the next step runs once and the final result matches the memoized path. **Blast radius:** missing memoization re-charges cards or re-inserts rows on every sleep wake-up. **Decision/containment rule:** keep all non-deterministic values and side effects inside `step.do()` and store JSON-serializable outputs. Proof: [`../examples/05-r2-workflows.test.ts`](../examples/05-r2-workflows.test.ts) › `"replays Workflows skipping completed steps and preserving determinism"` — asserts step 1 executes exactly once despite crash and restart while step 2 executes once and returns the composed result.
- **Workflow step outputs must be JSON-serializable — Trigger:** a `step.do()` returns a `Response` stream, class instance, or cyclic object. **Observable signal:** serialization fails instead of memoizing the step result, leaving the workflow unable to advance past that step. **Blast radius:** a stuck workflow instance that retries without committing progress. **Decision/containment rule:** return plain JSON-compatible objects or primitive payloads and move binary data to R2 with a reference key. Proof: non-executable — the hermetic `WorkflowInstance` stores raw values in a map without JSON serialization or a workflow engine; see [§7 Production Gotchas and Edge Failure Modes](#7-production-gotchas-and-edge-failure-modes).

## Continuity

- **Previous module:** [Module 08: R2 Object Storage and S3 Compatibility](08-r2-object-storage-and-s3-compatibility.md) emits object events that Queues and Workflows consume downstream.
- **Next module:** [Module 10: Service Bindings and Composition](10-service-bindings-and-composition.md) composes queue consumers, workflow launchers, and other Workers through direct RPC and entrypoints.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Module 09 is route stop 9 of 12.
- **Cross-track ownership:** [cloud-foundations · Module 10 §1: Event Source Mappings and Partial-Batch Failures](../../../architecture/cloud-foundations/modules/10-serverless-and-durable-workflows.md#1-event-source-mappings-and-partial-batch-failures) owns partial-batch failure semantics across cloud FaaS event sources; this track adds Cloudflare Queue `ack`/`retry`, DLQ routing, and Workflow replay.
- **Cross-track ownership:** [distributed-systems · Module 10 §3: Delivery Semantics and Exactly-Once Processing](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns at-least-once delivery and idempotency theory; this track adds Queue batching, DLQ redrive, and deterministic workflow memoization.

---

## Interview Drill

<details><summary>1. Explain the difference between Cloudflare Queues delivery guarantees and why consumers must be designed idempotently.</summary>

Cloudflare Queues provides at-least-once message delivery. Under network partitions, isolate evictions, or node restarts, a message may be delivered to a consumer more than once before an acknowledgment is committed. Consumers must be designed to be idempotent—for example, by checking whether an order ID has already been recorded in D1 SQL or Durable Object storage before applying a mutation—to ensure that duplicate message deliveries do not create duplicate business transactions.

</details>

<details><summary>2. How does partial batch acknowledgment in Cloudflare Queues prevent redundant message reprocessing?</summary>

When a Worker processes a batch of messages (e.g., 50 messages), an error in a single message can cause the entire batch to fail if unhandled. By default, Queues will redeliver all 50 messages. With partial batch acknowledgment, the consumer iterates over messages, calling `msg.ack()` on successfully processed items and `msg.retry({ delaySeconds })` on failed ones. Queues records these granular states, deleting the successful messages and redelivering only the failed ones, preventing wasted compute and duplicate work.

</details>

<details><summary>3. Describe the replay mechanics of Cloudflare Workflows and why non-deterministic logic outside `step.do` is forbidden.</summary>

Cloudflare Workflows implements durable execution via event replay backed by Durable Objects. When a workflow sleeps (`step.sleep()`) or fails, the isolate is evicted. When it resumes, the engine re-executes the code from line 1. When it encounters a previously completed `step.do()`, the engine skips executing the closure and immediately returns the memoized output from storage. If non-deterministic code (like `Math.random()` or `Date.now()`) exists outside `step.do`, it generates different values during the replay, altering control flow branches and corrupting the workflow state machine.

</details>

<details><summary>4. What underlying infrastructure manages the sleep state of a Cloudflare Workflow during a 7-day `step.sleep()`?</summary>

Cloudflare Workflows is built directly on top of Durable Objects. When `step.sleep("7 days")` is invoked, the workflow records its current step state in embedded SQLite storage, configures a Durable Object Alarm for the exact wake-up timestamp 7 days in the future, and evicts its V8 isolate from host memory. During the 7-day sleep, the workflow consumes zero CPU cycles and zero memory duration billing. At the scheduled time, the alarm fires, wakes the actor, and re-triggers the workflow replay.

</details>

<details><summary>5. What role does a Dead-Letter Queue (DLQ) serve, and how should an edge operations team handle DLQ messages?</summary>

A Dead-Letter Queue (DLQ) is a designated fallback queue where messages that repeatedly fail consumption after exhausting the configured `max_retries` threshold are automatically routed. This prevents poison-pill messages (e.g., malformed JSON or unhandled null payloads) from blocking the main queue indefinitely. Operations teams attach specialized alert Workers or tail pipelines to the DLQ to log diagnostic traces to external SIEMs and execute manual redrive scripts once bugs are resolved.

</details>
