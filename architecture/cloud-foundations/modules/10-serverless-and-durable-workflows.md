# Module 10: Serverless and Durable Workflows

As cloud applications transition from monolithic architectures to fine-grained microservices, managing complex, multi-step business transactions becomes challenging. Individual Lambda functions or microservices cannot hold state across hours or days. Serverless orchestrators and durable workflow engines provide deterministic state machines, automated retries, and distributed saga compensation patterns to coordinate multi-service business logic.

## 1. Event Source Mappings and Partial-Batch Failures

In serverless architectures, event source mappings (ESM) poll message queues or streams (such as Amazon SQS, Kinesis, or DynamoDB Streams) and invoke functions with a batch of records (e.g., 10 messages per invocation).

### The Entire-Batch Poisoning Trap

Historically, if a Lambda function processed a batch of 10 messages and the 8th message threw an unhandled exception, the entire Lambda invocation failed. The ESM assumed all 10 messages failed and returned all 10 back to the queue. Messages 1 through 7 (which had already executed side effects) were reprocessed, causing duplicate operations, while the 8th message continued to poison the batch.

```mermaid
flowchart TD
    subgraph Legacy["Legacy Behavior: Whole Batch Failure"]
        B1["Batch of 10 SQS Messages"] --> Func1["Lambda Function"]
        Func1 -->|"Message #8 Fails!"| Ret1["All 10 Messages Returned to SQS (Duplicates & Poisoned)"]
    end
    subgraph Modern["Modern Pattern: ReportBatchItemFailures"]
        B2["Batch of 10 SQS Messages"] --> Func2["Lambda Function"]
        Func2 -->|"Returns: batchItemFailures: [{itemIdentifier: 'msg-8'}]"| Ret2["Only Message #8 Returned to Queue!"]
        Func2 -->|"Messages 1-7 & 9-10"| Ack["Acknowledged & Safely Deleted from Queue"]
    end
```

### The Solution: `ReportBatchItemFailures`

Modern serverless architectures configure `ReportBatchItemFailures` in the ESM. When an individual record fails, the function returns a response object listing the specific message ID:

```json
{
  "batchItemFailures": [{ "itemIdentifier": "msg-8-uuid" }]
}
```

The ESM deletes the successfully processed messages from the queue and leaves only message #8 for redelivery, preventing duplicate executions and batch poisoning.

## 2. Durable State Machines vs. Point-to-Point Choreography

When coordinating a multi-step business process (such as user onboarding or loan approval), systems employ two patterns:

| Pattern | Mechanism | Strengths | Pitfalls |
| :-- | :-- | :-- | :-- |
| **Choreography** | Microservices emit events to a pub/sub topic; downstream services listen and react independently | Highly decoupled, decentralized ownership | "Pinball machine" architecture; no central visibility into workflow state; difficult to debug |
| **Orchestration** | A centralized state machine (AWS Step Functions, Google Cloud Workflows, Azure Durable Functions) directs each step explicitly | Visual state visibility, deterministic timeouts, centralized error handling and saga rollbacks | Orchestrator creates a central point of definition |

```mermaid
flowchart LR
    Start(["Start Order"]) --> ReserveStock["Reserve Inventory"]
    ReserveStock --> ProcessPayment["Authorize Payment"]
    ProcessPayment --> Shipping["Dispatch Shipment"]
    Shipping --> Finish(["Order Complete"])

    ProcessPayment -.->|"Payment Declined"| Compensate["Cancel & Release Inventory"]
    Compensate --> Abort(["Order Cancelled"])
```

## 3. The Distributed Saga Pattern: Compensating Transactions

A distributed saga manages transactions across multiple microservices without distributed two-phase commit (2PC) locks. A saga executes a sequence of local transactions: each transaction updates the service's local database and publishes an event. If a local transaction fails, the saga orchestrator executes **compensating transactions** in reverse order to logically undo earlier changes.

### Saga Execution Mechanics

1. **Forward Transactions**:
   - Step 1: `ReserveInventory()` $\to$ Success (Inventory locked).
   - Step 2: `ChargeCard()` $\to$ Success (Customer card billed).
   - Step 3: `BookCourier()` $\to$ **FAILED!** (Courier API returns out of capacity).
2. **Reverse Compensating Transactions**:
   - The orchestrator catches the Step 3 failure.
   - Compensation 1: `RefundCard()` $\to$ Reverses Step 2.
   - Compensation 2: `ReleaseInventory()` $\to$ Reverses Step 1.
   - Workflow finishes in an `Aborted` state with data consistency maintained.

## 4. Retries, Timeouts, and Exponential Backoff with Jitter

When calling external dependencies or serverless APIs, transient network drops and database lock contentions occur. However, uncoordinated retries lead to catastrophic **retry storms**.

### Exponential Backoff Equation

$$\text{Sleep Interval} = \min\left(\text{MaxInterval}, \text{BaseInterval} \times 2^{\text{attempt}}\right)$$

### Full Jitter Randomization

If 1,000 clients fail simultaneously at $T = 0$, pure exponential backoff causes all 1,000 clients to retry in synchronized lockstep waves at $T = 1\text{s}$, $T = 2\text{s}$, $T = 4\text{s}$, knocking the recovering service offline repeatedly.

```mermaid
flowchart TD
    subgraph Wave["No Jitter: Synchronized Stampede"]
        F1["1,000 Clients Fail"] -->|"All sleep exactly 2s"| W1["1,000 Simultaneous Retries at T=2s (Downstream Crashes Again)"]
    end
    subgraph Flat["Full Jitter: Uniformly Distributed"]
        F2["1,000 Clients Fail"] -->|"Sleep uniform(0, 2s)"| W2["Traffic Smoothly Distributed Across 2s Window (Backend Recovers)"]
    end
```

The mathematical remedy is **Full Jitter**:

$$\text{Sleep Interval} = \text{random}\left(0, \min\left(\text{MaxInterval}, \text{BaseInterval} \times 2^{\text{attempt}}\right)\right)$$

Full jitter uniformly distributes retries across the time window, flattening traffic spikes and allowing recovering services to heal.

## 5. Executable Proofs

The reverse compensating transaction execution order and exponential backoff jitter bounds are verified in our test suite:

| Assertion / Invariant | Implementation Mechanism | Test File Reference |
| :-- | :-- | :-- |
| **Saga Reverse Compensation** | Executes compensating transactions in strict reverse order of completed forward steps | [`../examples/10-saga-workflows-and-retry-storms.test.ts`](../examples/10-saga-workflows-and-retry-storms.test.ts) |
| **Exponential Backoff Jitter** | Proves randomized jitter flattens retry bursts within exponential bounds | [`../examples/10-saga-workflows-and-retry-storms.test.ts`](../examples/10-saga-workflows-and-retry-storms.test.ts) |

## 6. Then vs. Now: Workflow Paradigm Shift

- **Then**: Brittle two-phase commit (2PC) distributed locks across relational databases; custom polling scripts on cron VMs; whole-batch queue failure cascades.
- **Now**: Declarative state machines with visual orchestration (Step Functions / Workflows); partial-batch item failure reporting; distributed Sagas with automated reverse compensation.

## 7. Provider Mapping Matrix

| Concept | AWS | Google Cloud | Microsoft Azure | Cloudflare |
| :-- | :-- | :-- | :-- | :-- |
| **Orchestrator** | AWS Step Functions | Google Cloud Workflows | Azure Durable Functions, Logic Apps | Cloudflare Workflows |
| **Partial Batch Handling** | `ReportBatchItemFailures` (SQS ESM) | Pub/Sub single-ack API | Service Bus dead-lettering per message | Cloudflare Queues batch ack |
| **Long-Running Workflows** | Step Functions Standard Workflows (up to 1 year) | Cloud Workflows (up to 1 year) | Durable Functions (Indefinite) | Cloudflare Workflows (Durable) |
| **Event-Driven Compute** | AWS Lambda | Cloud Run functions | Azure Functions | Cloudflare Workers |

## 8. Algorithm: Saga Execution with Reverse Compensation and Full-Jitter Backoff

<!-- algorithm: SAGA_RUN lib=../examples/lib/cloud-models.ts#SagaCoordinator -->

```text
SAGA_RUN(coordinator, steps)
1  for each step in steps do
2      ok := CALL step.execute()
3      if ok = false or step.execute raises an error then
4          // invariant: coordinator.executedSteps contains exactly the completed forward steps in execution order
5          for each executedName in reverse(coordinator.executedSteps) do
6              comp := FIND steps by name = executedName
7              CALL comp.compensate()
8              append comp.name to coordinator.compensatedSteps
9          end for
10         return {success: false, failedAt: step.name}
11     end if
12     append step.name to coordinator.executedSteps
13 end for
14 return {success: true}

FULL_JITTER_BACKOFF(attempt, baseMs, maxMs)
1  raw := min(maxMs, baseMs * 2^attempt)
2  // invariant: the exponential ceiling raw never exceeds maxMs, and a jittered sleep is drawn from [0, raw)
3  if jitter disabled then
4      return raw
5  end if
6  return floor(random() * raw)
```

**Optimizations:** Iterative forward execution with an executed-step list makes rollback $O(S)$ in the number of steps and avoids distributed lock hold time; the trade-off is that compensations must be explicitly designed and may fail themselves. Full jitter flattens synchronized retry waves by randomizing each sleep across the exponential window at the cost of unpredictable individual retry latency. **Complexity:** $O(S)$ forward execution and $O(S)$ compensation time for $S$ steps, $O(S)$ space for executed-step bookkeeping, and $O(1)$ arithmetic for each backoff computation.

Implementation: [`examples/lib/cloud-models.ts`](../examples/lib/cloud-models.ts).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Partial-batch failure replaying seven successful records**

- **Naive assumption / failure mode:** A function processing a batch of ten queue messages assumes that throwing on the eighth message will leave only the failing record for retry.
- **Mechanism and observable signal:** Without per-record failure reporting, the event source mapping treats the whole invocation as failed and returns all ten messages to the queue, so records one through seven execute their side effects again; the signal is duplicated downstream operations for earlier records while the poison record repeats.
- **Production practice and trade-off:** Return a `batchItemFailures` list naming only failed record identifiers and make each record handler idempotent; the trade-off is explicit per-record error handling and response-shape correctness in every consumer.

**Case 2: Saga compensation applied in the wrong order or to a failed step**

- **Naive assumption / failure mode:** A rollback handler assumes it can compensate every step in the workflow definition, including the step that failed and in forward order.
- **Mechanism and observable signal:** Compensating a step whose forward transaction never committed produces spurious refunds or release calls, and forward-order compensation can violate invariants such as releasing inventory before refunding payment; the signal is compensation logs that include the failed step or appear in the same order as forward execution.
- **Production practice and trade-off:** Track only completed forward steps and compensate them in reverse order, with each compensation idempotent for retry safety; the trade-off is explicit executed-step bookkeeping and reconciliation for failed compensations.

**Case 3: Long-lived two-phase commit locks during a slow supplier call**

- **Naive assumption / failure mode:** A distributed checkout uses a global two-phase commit transaction across microservice databases so a slow courier call is assumed to roll back cleanly.
- **Mechanism and observable signal:** Locks held across network calls block unrelated writers for the duration of the slow call, and a coordinator crash leaves participants blocked; the signal is lock-wait timeouts and growing queue depth in unrelated orders during one slow supplier.
- **Production practice and trade-off:** Use a saga of local transactions with compensating business operations and bounded timeouts, accepting temporary inconsistent intermediate states that are visible and recoverable; the trade-off is designing compensation, idempotency, and reconciliation for each step instead of relying on atomic rollback.

## Expert and Niche Boundary Cases

- **Reverse compensation order after step failure — Trigger:** A three-step saga fails at `DispatchOrder` after inventory reservation and payment authorization succeed. **Observable signal:** The saga reports failure at `DispatchOrder`, and compensation invokes `RefundPayment` before `ReleaseInventory`. **Blast radius:** Forward-order compensation breaks business invariants such as refunding money after admitting inventory cannot be released, while compensating the failed step creates phantom reversals. **Decision/containment rule:** Compensate only completed steps in strict reverse order and make every compensation idempotent. Proof: [`../examples/10-saga-workflows-and-retry-storms.test.ts`](../examples/10-saga-workflows-and-retry-storms.test.ts) › `"executes compensating transactions in reverse order when a step fails"` — asserts failure at `DispatchOrder` and compensation log `['RefundPayment', 'ReleaseInventory']`.
- **Exponential backoff cap and jitter bounds — Trigger:** A client retries with exponential backoff from a 100ms base and a 5000ms maximum across attempts. **Observable signal:** Deterministic attempts yield 100, 200, 400, and a capped 5000ms, while a jittered attempt stays within its exponential ceiling. **Blast radius:** Removing the cap produces unbounded sleeps that look like hung work, while removing jitter synchronizes every failed client into retry storms. **Decision/containment rule:** Enforce the maximum interval cap and apply full jitter before sleeping, and alarm on retry attempt counts. Proof: [`../examples/10-saga-workflows-and-retry-storms.test.ts`](../examples/10-saga-workflows-and-retry-storms.test.ts) › `"calculates exponential backoff bounds to prevent retry storms"` — asserts 100, 200, 400, 5000ms deterministic ceilings and jitter within [0, 800] for attempt 3.
- **Durable state machine replay history and determinism — Trigger:** A long-running orchestrator resumes after a worker restart and replays prior events to reconstruct state. **Observable signal:** Side-effecting steps that were not recorded in execution history run again or fail determinism checks during replay. **Blast radius:** Non-deterministic workflow code can duplicate external calls or poison the execution history for hours of in-flight business processes. **Decision/containment rule:** Keep workflow code deterministic, isolate side effects in activities or tasks, and version workflows before changing logic. Proof: non-executable — vendor workflow replay engines and execution-history limits are not simulated by the deterministic suite in `../examples/`; see [Durable State Machines vs. Point-to-Point Choreography](#2-durable-state-machines-vs-point-to-point-choreography).

## Continuity

- **Previous module:** [Module 09: Messaging and Event-Driven Integration](09-messaging-and-event-driven-integration.md)
- **Next module:** [Module 11: Resilience, Disaster Recovery and Multi-Region](11-resilience-dr-and-multi-region.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Stop 10 of 14 on the ordered route: covers serverless workflow orchestration and compensation before resilience and multi-region design.
- **Cross-track ownership:** [distributed-systems · Module 09 §5: The Sagas Pattern: Long-Running Distributed Workflows](../../../architecture/distributed-systems/modules/09-distributed-transactions-and-atomic-commit.md#5-the-sagas-pattern-long-running-distributed-workflows) owns saga correctness and compensation theory; this track adds serverless orchestrator realization, partial-batch failure reporting, and retry backoff composition.
- **Cross-track ownership:** [system-design · Module 08 §5: Retry Storms and Metastable Failures](../../../architecture/system-design/modules/08-rate-limiting-load-shedding-and-resilience.md#5-retry-storms-and-metastable-failures) owns retry amplification and metastable failure theory; this track adds FaaS backoff with full jitter and workflow-level retry controls.

---

## Interview Drill

<details><summary>1. How does `ReportBatchItemFailures` prevent duplicate message processing when consuming SQS queues with Lambda?</summary>

Without `ReportBatchItemFailures`, throwing an exception during the processing of a single message causes the entire batch (e.g., 10 messages) to fail. The event source mapping marks all 10 messages as unacknowledged and returns them to the queue. When redelivered, the 9 previously successful messages are executed again, causing duplicate operations. With `ReportBatchItemFailures`, the function returns an array containing only the failed message ID. The event source mapping deletes the 9 successful messages from the queue and leaves only the single failed message for redelivery.
</details>

<details><summary>2. Explain the difference between Orchestration and Choreography in distributed sagas.</summary>

In Choreography, services communicate asynchronously via pub/sub events without a central coordinator: Service A completes an action and emits an event, which triggers Service B. This offers high decoupling, but makes tracking overall business state difficult. In Orchestration, a dedicated state machine (such as AWS Step Functions) explicitly commands each service to execute, waits for response payloads, handles branching logic, and directly triggers compensating transactions in reverse order if a step fails.
</details>

<details><summary>3. Why is "Full Jitter" superior to plain exponential backoff in mitigating retry storms?</summary>

Plain exponential backoff increases the delay exponentially ($1\text{s}, 2\text{s}, 4\text{s}, 8\text{s}$), but all failed clients that crashed at the same time will calculate the exact same delay. Consequently, clients retry in synchronized stampedes, repeatedly overwhelming the recovering dependency. Full Jitter randomizes the backoff interval uniformly between $0$ and the exponential ceiling ($\text{random}(0, \text{backoff})$). This flattens the retry curve into a smooth, continuous stream of requests, giving the recovering backend headroom to heal.
</details>

<details><summary>4. What is a Compensating Transaction in the Saga pattern, and why can it not simply rely on database ROLLBACK?</summary>

In a distributed microservice architecture, each service has its own independent database; there is no global distributed transaction coordinator or shared ACID boundary. Once Service A commits its local transaction to disk (e.g., reserving hotel inventory), that commit cannot be undone with a SQL `ROLLBACK` after the connection has closed. A compensating transaction is an explicit business operation (e.g., `cancelHotelReservation()`) that logically reverses the observable side effects of the earlier committed action.
</details>

<details><summary>5. When should Step Functions Standard Workflows be chosen over Express Workflows?</summary>

Standard Workflows should be chosen for long-running processes (up to 1 year), workflows requiring human-in-the-loop approvals, processes needing exactly-once task execution, or where a full visual audit history of every state transition is mandatory. Express Workflows should be chosen for high-volume, short-duration event-processing workloads (up to 5 minutes) that handle thousands of events per second at lower cost with at-least-once execution semantics.
</details>
