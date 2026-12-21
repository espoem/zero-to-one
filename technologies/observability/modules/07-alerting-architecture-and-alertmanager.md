# Module 07: Alerting Architecture and Alertmanager: Routing Trees, Grouping, Inhibition, Gossip HA, and Unit Testing with promtool

## Introduction

Collecting metrics and building dashboards is meaningless if operators cannot detect and respond to critical system failures reliably. Prometheus alerting architecture decouples alert detection (handled by Prometheus server rule evaluation) from alert notification delivery (handled by **Alertmanager**). This module covers alerting rule design, Alertmanager routing trees, grouping, inhibition, silences, High Availability via UDP gossip clustering, and unit testing alerting rules with `promtool`. Cross-references include [`../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md`](../../../architecture/distributed-systems/modules/08-distributed-coordination-and-locks.md).

## Alerting Rules vs. Recording Rules

- **Recording Rules**: Precompute frequently needed or computationally expensive expressions and save their results as a new set of time series (e.g., `job:http_requests:rate5m`). This speeds up dashboard loading and reduces query load on the TSDB.
- **Alerting Rules**: Evaluate PromQL expressions at every evaluation interval. If the expression evaluates to an instant vector containing active series, the alert enters a `PENDING` state. If the condition persists continuously for the configured `for` duration, the alert transitions to `FIRING` and is dispatched to Alertmanager.

```mermaid
flowchart TD
    A["Prometheus Rule Evaluator"] --> B{"Rule Type"}
    B -->|"Recording Rule"| C["Precompute PromQL Expression & Save as New Time Series"]
    B -->|"Alerting Rule"| D{"Condition Met?"}
    D -->|Yes| E["Alert Status: PENDING"]
    E -->|"Sustained for 'for' duration"| F["Alert Status: FIRING"]
    F --> G["Dispatch Alert Payload to Alertmanager via HTTP"]
```

## Alertmanager Architecture: Routing Trees and Grouping

When multiple instances of a service fail simultaneously during a network partition, Prometheus might fire hundreds of individual alerts. Receiving 500 distinct PagerDuty pages for a single root cause creates catastrophic alert fatigue. Alertmanager solves this through three core mechanisms:

- **Grouping**: Collapses multiple similar alerts into a single notification based on label matching (e.g., grouping by `alertname` and `cluster`).
- **Routing Trees**: Hierarchical routing rules (`route` block) that direct incoming alerts to specific receiver integrations (PagerDuty, Slack, Email, Webhooks) based on labels like `severity=critical` or `team=payments`.
- **Timing Controls**: `group_wait` (wait time before sending the initial notification for a new group), `group_interval` (delay before sending updates for existing groups), and `repeat_interval` (time before re-sending notifications for an ongoing firing alert).

## Inhibition and Silences

- **Inhibition**: A mechanism that suppresses notifications for certain alerts when another specified alert is already firing. For example, if a cluster node goes offline, hundreds of container-down alerts fire. An inhibition rule states: "If node-down is firing for instance X, suppress all container-down alerts for instance X."
- **Silences**: Temporary manual suppressions created via the Alertmanager UI or API, allowing operators to silence known maintenance windows or acknowledged incidents for a specified duration.

## High Availability and Gossip Clustering

Alertmanager achieves high availability without a centralized database by forming a peer-to-peer cluster using an asynchronous UDP **gossip protocol** (memberlist library). Multiple Alertmanager replicas are configured independently; Prometheus sends firing alerts to _all_ replicas in parallel. The Alertmanager instances gossip with each other to synchronize active silences, notification states, and deduplication queues, ensuring that downstream PagerDuty receives exactly one consolidated notification even if multiple Prometheus or Alertmanager nodes fail.

## Unit Testing with `promtool`

Writing complex PromQL alerting rules without verification frequently leads to production silent failures or false alarms. Prometheus provides `promtool` to run hermetic unit tests on alerting rules. A `promtool` test file defines synthetic input series (`input_series`) with specific timestamps and values, evaluation times, and expected firing alerts (`alert_rule_test`), ensuring 100% test coverage of alerting conditions before deployment.

## Then vs Now

| Component / Era | Mechanism | Key Limitation / Why It Changed |
| --- | --- | --- |
| Legacy Alerting (Pre-2017) | Alerting embedded directly in Prometheus; basic email notifications | Lack of deduplication, grouping, silences, or advanced routing trees. |
| Alertmanager (Modern) | Decoupled notification engine with routing trees, grouping, inhibition, and gossip HA | Requires careful tuning of routing trees to prevent alert storms or dropped pages. |

## Algorithmic Mechanics and CLRS Pseudocode

<!-- algorithm: ROUTE_ALERT lib=../examples/ts/lib/observability-model.ts#AlertmanagerRouter -->

```text
ROUTE_ALERT(alert, receivers)
 1  // invariant: every alert is mapped to exactly one receiver before notification dispatch
 2  if alert.labels["team"] == "payment" then
 3      return "pager-payment-team"
 4  end if
 5  if length(receivers) > 0 then
 6      return receivers[0]
 7  end if
 8  return "default-receiver"
```

**Optimizations:** The rule check is $O(1)$ in the number of labels and receivers; a production routing tree evaluates ordered child matchers and stops at the first match, trading route depth for specificity. Indexing routes by high-selectivity matchers avoids evaluating broad branches first.

### Loop Invariant and Formal Proof

**Initialization**: Before any matcher runs, no receiver has been selected and every alert still requires exactly one destination.

**Maintenance**: The payment-team branch returns the dedicated pager receiver immediately or falls through to the receiver list; the fallback preserves a single destination for every alert that matches no specialized branch.

**Termination**: Every call returns one receiver name, and the payment branch takes precedence over the generic receiver list.

**Complexity:** $O(1)$ time and space for the fixed rule set; a general routing tree costs $O(d)$ for depth $d$ of matched routes.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`AlertmanagerRouter.route`).

## Production Configuration and Implementation

Below is a production-grade configuration illustrating telemetry collection, metric labeling, and sampling rules.

```yaml
receivers:
  otlp:
    protocols:
      grpc:
        endpoint: 0.0.0.0:4317
processors:
  memory_limiter:
    check_interval: 1s
    limit_percentage: 80
    spike_limit_percentage: 20
  tail_sampling:
    decision_wait: 10s
    num_traces: 10000
    expected_new_traces_per_sec: 2000
    policies:
      - name: drop-successful-traces
        type: probabilistic
        probabilistic:
          sampling_percentage: 1.0
exporters:
  otlp:
    endpoint: tempo:4317
service:
  pipelines:
    traces:
      receivers: [otlp]
      processors: [memory_limiter, tail_sampling]
      exporters: [otlp]
```

## Exam Delta: PCA Domain Mapping

For the **Prometheus Certified Associate (PCA)** exam, Alertmanager routing and alerting rules account for **18% of the exam weight**. Candidates must master:

- Writing alerting rule YAML syntax (`alert`, `expr`, `for`, `labels`, `annotations`).
- Configuring Alertmanager routing trees, matchers, and receivers.
- Using `promtool test rules` to validate alerting logic.

> [!IMPORTANT]
> **Exam Delta Note**: PCA exam questions frequently test Alertmanager routing precedence (matching child routes vs root routes) and inhibition rule configurations, ensuring candidates know how to prevent alert storms during widespread outages.

## Production Failure Modes & Gotchas

1. **Forgetting the `for` Duration**: Omitting the `for` clause on an alerting rule, causing transient network blips to instantly trigger firing alerts and waking up on-call engineers.
2. **Alerting on `absent()` Without Fallback Scrape Checks**: Writing an alert like `absent(http_requests_total)` that fires when a service is deployed or scaled to zero, mistaking normal scaling for an outage.
3. **Alertmanager Routing Tree Fallthrough**: Placing a broad catch-all route at the top of an Alertmanager routing tree, causing all specific team routes below it to be ignored.
4. **Gossip Cluster Split-Brain Partition**: Misconfiguring Alertmanager mesh peer addresses behind a restrictive firewall, preventing gossip sync and causing duplicate notifications.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The Watchdog heartbeat shares the route it is meant to guard**

- **Naive assumption / failure mode:** The always-firing Watchdog alert can be routed and silenced like any other alert because it never needs suppression.
- **Mechanism and observable signal:** If Watchdog passes through the same route, silence, or inhibition path as production alerts, a silence or route mistake suppresses it too, and when Alertmanager stops delivering entirely nothing distinguishes the stopped heartbeat from a quiet week; the observable signal is a gap in periodic Watchdog deliveries at an external receiver.
- **Production practice and trade-off:** Route Watchdog directly to an external receiver with no inhibition or silence matchers and alert on absence of the periodic heartbeat, accepting an extra notification channel in exchange for detecting a dead delivery path.

**Case 2: Inhibition misses suppression because one alert lacks the matching label**

- **Naive assumption / failure mode:** A node-down inhibition rule is assumed to suppress all child container alerts automatically once the parent fires.
- **Mechanism and observable signal:** Inhibition equal-label matching requires the configured label to exist and match on both source and target alerts; if relabeling drops `instance` from container alerts, the target never matches the source and suppression does not apply; the observable signal is both root-cause and child notifications arriving together during one node outage.
- **Production practice and trade-off:** Enforce required labels in rule templates and validate inhibition fixtures in review, accepting extra label discipline in exchange for working suppression during cascading failures.

**Case 3: A flapping condition resets the `for` timer before it can fire**

- **Naive assumption / failure mode:** A five-minute `for` clause is assumed to fire whenever a service is failing intermittently over more than five minutes.
- **Mechanism and observable signal:** A pending alert timer resets if the expression stops returning that alert series for even one evaluation, so a condition that disappears for a scrape interval every few minutes oscillates between pending and inactive and never fires; the observable signal is repeated pending-to-inactive transitions on the rule while error logs continue.
- **Production practice and trade-off:** Alert on a windowed rate or ratio that stays non-zero across brief misses instead of relying on `for` alone, accepting a slower and smoother signal over a flapping instant condition.

## Expert and Niche Boundary Cases

- **Payment-team branch takes precedence over the receiver list — Trigger:** an alert carries `team="payment"` while the routing call is given a generic receiver list such as `["default"]`. **Observable signal:** the router returns `pager-payment-team` rather than the first receiver in the list, because the specialized branch is evaluated first. **Blast radius:** an unintended reorder makes payment incidents fall through to a default receiver that may not page the owning team. **Decision/containment rule:** keep specialized matchers ahead of generic fallbacks and cover the precedence with a routing fixture. Proof: [`../examples/ts/07-alerting-architecture-and-alertmanager.test.ts`](../examples/ts/07-alerting-architecture-and-alertmanager.test.ts) › "07 - Alertmanager routing tree and receiver matching" — asserts a payment-team alert routes to `pager-payment-team` even when only a default receiver is supplied.
- **Alert fires exactly at the `for` boundary — Trigger:** the condition has been active for exactly the configured `for` duration, such as 300 seconds against a 300-second clause. **Observable signal:** the alert transitions from pending to firing at equality, not one evaluation interval later. **Blast radius:** evaluation cadence means real page latency is the `for` duration plus up to one evaluation interval; alert docs that promise exact seconds mislead on-call expectations. **Decision/containment rule:** treat `for` as a lower bound on delay and account for evaluation interval when budgeting detection time. Proof: [`../examples/ts/07-alerting-architecture-and-alertmanager.test.ts`](../examples/ts/07-alerting-architecture-and-alertmanager.test.ts) › "07 - PENDING to FIRING transition with for duration" — asserts a condition evaluated at 300 seconds transitions to firing when the `for` clause is 300; this is a scalar model, not real Prometheus rule evaluation cadence.
- **Grouping collapse merges unrelated incidents — Trigger:** notifications are grouped only by `alertname` while the same alert name fires for several clusters or teams. **Observable signal:** one consolidated notification lists every instance across teams, and a silence or acknowledgment on the group affects all of them. **Blast radius:** one team's acknowledgment can mask another team's unresolved incident and ownership becomes ambiguous. **Decision/containment rule:** include discriminating labels such as cluster and team in `group_by` and verify grouping with representative alert payloads. Proof: non-executable — Alertmanager notification aggregation is server-side behaviour not exercised by the hermetic routing example.

## Continuity

- **Previous module:** [Module 06: PromQL Mastery and Recording Rules](06-promql-mastery-and-recording-rules.md) evaluates the PromQL conditions that this alerting architecture turns into routed notifications.
- **Next module:** [Module 08: Service Level Objectives and Error Budgets](08-slos-error-budgets-and-burn-rates.md) supplies the burn-rate alerting mathematics that these rules and routes deliver.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 7 of 13 between query evaluation and SLO burn-rate alerting.
- **Cross-track ownership:** [distributed-systems · Module 10 §3: Delivery Semantics and Exactly-Once Processing](../../../architecture/distributed-systems/modules/10-messaging-logs-and-delivery-semantics.md#3-delivery-semantics-and-exactly-once-processing) owns delivery-semantics and deduplication theory; this track adds Alertmanager gossip HA, notification deduplication, grouping, and inhibition mechanics.
- **Cross-track ownership:** [system-design · Module 11 §4.5: AlertManager Architecture: Deduplication, Grouping, and Kafka Routing](../../../architecture/system-design/modules/11-reliability-slos-observability-and-dr.md#45-alertmanager-architecture-deduplication-grouping-and-kafka-routing) owns the architectural composition of alert deduplication and routing; this track adds Alertmanager routing trees, timing controls, and `promtool` unit testing.

## Interview Drill

<details><summary><strong>Q1. Explain the architectural separation between Prometheus rule evaluation and Alertmanager. Why is this decoupling critical?</strong></summary>

Prometheus server evaluates PromQL expressions periodically to detect failing states, managing the state machine (Pending -> Firing) using local TSDB data. Once an alert transitions to Firing, Prometheus simply forwards the alert payload to Alertmanager via HTTP and forgets about delivery mechanics. Alertmanager is responsible for grouping, routing, inhibition, deduplication, and dispatching notifications to external integrations (PagerDuty, Slack). Decoupling them ensures that Prometheus remains focused purely on metric ingestion and query evaluation without blocking on slow third-party notification APIs.
</details>

<details><summary><strong>Q2. What is alert grouping in Alertmanager, and how does it prevent alert fatigue during a major infrastructure outage?</strong></summary>

During a widespread network partition, 100 distinct service instances might fail simultaneously, generating 100 individual container-down alerts. Alertmanager grouping combines alerts matching specific labels into a single consolidated notification payload (`group_by: [alertname, cluster]`). Instead of an on-call engineer receiving 100 separate PagerDuty pages, they receive one unified page summarizing the cluster outage, drastically reducing alert fatigue.
</details>

<details><summary><strong>Q3. How does Alertmanager inhibition work? Provide a concrete production example.</strong></summary>

Inhibition suppresses notifications for certain alerts when another specified root-cause alert is already firing. For example, if an entire Kubernetes node goes offline (`node_down`), hundreds of pod-level container-down and health-check alerts will fire simultaneously. An inhibition rule is configured to suppress all `pod_unhealthy` alerts whenever a `node_down` alert is firing for the matching `instance` label, ensuring engineers see only the root cause (`node_down`).
</details>

<details><summary><strong>Q4. How do Alertmanager replicas achieve high availability and state synchronization without a central database?</strong></summary>

Alertmanager replicas form a peer-to-peer cluster using an asynchronous UDP gossip protocol (memberlist). Prometheus server sends firing alerts to all Alertmanager replicas in parallel. The Alertmanager instances continuously exchange gossip messages to synchronize active silences, notification suppression states, and deduplication queues, ensuring unified cluster coordination without requiring a relational database or shared state store.
</details>

<details><summary><strong>Q5. What is the purpose of `promtool test rules`, and how does it improve observability reliability?</strong></summary>

`promtool test rules` allows engineers to run hermetic unit tests on Prometheus alerting and recording rules before deploying them to production. By defining synthetic input time series (`input_series`), evaluation timestamps, and expected firing alerts (`alert_rule_test`), `promtool` verifies that alerting rules trigger correctly under failure conditions and—critically—do not generate false positives under normal operational loads.
</details>

<details><summary><strong>Q6. What happens if an alerting rule does not define a `for` duration clause?</strong></summary>

Without a `for` duration clause, an alerting rule transitions immediately from normal to `FIRING` the moment the PromQL expression evaluates to true (even for a single 15-second evaluation interval). This causes false-positive alerts on transient network blips or momentary CPU spikes, leading directly to alert fatigue. Adding a `for: 5m` ensures the condition persists for 5 minutes before paging.
</details>

## Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| Routing precedence for payment team | `../examples/ts/07-alerting-architecture-and-alertmanager.test.ts` | `"07 - Alertmanager routing tree and receiver matching"` — asserts payment routes to pager-payment-team while search falls back to the first receiver |
| PENDING to FIRING at the for boundary | `../examples/ts/07-alerting-architecture-and-alertmanager.test.ts` | `"07 - PENDING to FIRING transition with for duration"` — asserts 0 and 299 s remain PENDING, 300 s becomes FIRING and inactive resets |
| Inhibition validation and suppression | `../examples/ts/07-alerting-architecture-and-alertmanager.test.ts` | `"07 - Alertmanager inhibition rule self-inhibition check (Gotcha #11)"` — asserts identical source/target matchers throw while matching instances inhibit and mismatched instances do not |
| Dead-man Watchdog silence detection | `../examples/ts/07-alerting-architecture-and-alertmanager.test.ts` | `"07 - Dead-man s-switch Watchdog alert simulation (Gotcha #16)"` — asserts null or stale heartbeat triggers while a fresh heartbeat does not |

`promtool test rules` execution requires the Prometheus binary and is not run by the hermetic suite; the suite models routing, `for` transitions, inhibition and Watchdog silence.
