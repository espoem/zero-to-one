# Module 32: From a Commit to Production, Through an Incident, to Its Causes

This module follows one change through its whole life: a commit, a release, an outage, the way back, and the search for causes. The parts are taught in detail elsewhere. Here you see how they hold together, because most outages start at the places where one part hands over to the next.

The example is an invented service that sells tickets. Its change looks harmless: the price moves from the column `price` to the new column `price_minor`, which holds the amount in the smallest unit of the currency.

> [!NOTE]
> **Cross-Track Knowledge Ownership.** SLOs, canary analysis and expand-and-contract migrations belong to [Module 11](11-reliability-slos-observability-and-dr.md); DORA metrics and pipelines to `technologies/gitlab-ci`; signatures and provenance to `architecture/security-identity`; alert routing to `technologies/observability`; security incidents to [security-identity · Module 13 §5](../../security-identity/modules/13-security-operations-and-detection.md#5-incident-response-lifecycle-nist-sp-800-61r2).

---

## 1. DevOps and SRE: Who Owns a Running Change

If one team writes software and another team runs it, their goals pull apart. The first is measured by change, the second by stability, and every release becomes a negotiation. **DevOps** is a set of principles against this split. Google's [SRE Workbook](https://sre.google/workbook/how-sre-relates/) names five of them: no silos, accidents are normal, change should be gradual, tools and culture belong together, and measurement is crucial.

| Term | What it is | What it answers |
| :-- | :-- | :-- |
| **Agile** | Principles for developing in short cycles with feedback from users | What should we build next? |
| **DevOps** | Principles for shared responsibility from the idea to operation | How does a change reach users safely, and who learns from it? |
| **Site Reliability Engineering (SRE)** | A job role and a set of practices that fulfil most of these principles with software | How reliable must the service be, and what do we do when it is not? |

They do not compete. A team can work in short cycles and still throw its software over a wall, and then the feedback from operation is missing.

The usual picture of DevOps is a loop: plan, code, build, test, release, deploy, operate, monitor. Its most valuable part is the way back from _monitor_ to _plan_. [Sections 4](#4-causes-not-one-root) and [5](#5-recovery-time) are about that way back.

SRE gives a name to the work that blocks learning. **Toil** is manual, repetitive work that a machine could do, brings no lasting value, and grows with the service ([SRE book, chapter 5](https://sre.google/sre-book/eliminating-toil/)). Restarting a stuck job every morning is toil. Repairing the job is engineering.

---

## 2. From a Commit to Production

### 2.1 Each Stage Adds Evidence

A pipeline is a sequence of questions. Each stage answers one of them about **the same artifact**, and a stage that answers nothing new only costs time.

```mermaid
flowchart LR
  C["Commit"] --> R["Review and checks"]
  R --> B["Build once:<br/>digest sha256:new"]
  B --> S["Staging"]
  S --> K["Canary:<br/>5 % of traffic"]
  K --> P["All traffic"]
  P --> O["Observe"]
  K -.->|"worse than the control"| X["Promote the older digest"]
  O -.->|"incident"| X
  classDef good fill:#f0fdf9,stroke:#0f766e,color:#065f46
  classDef back fill:#fef2f2,stroke:#dc2626,color:#991b1b
  class B good
  class X back
```

| Stage | Question | Evidence | Who decides | What it cannot show |
| :-- | :-- | :-- | :-- | :-- |
| Review | Is the change understandable and wanted? | Approval of this commit | A second person | Behavior under load |
| Checks | Does the code do what its tests say? | Result for this commit | The pipeline | Wrong assumptions that the tests share |
| Build | What exactly will run? | Digest, signature, provenance | The pipeline | Whether it is correct |
| Staging | Does this digest start, migrate and talk to its neighbours? | Result for this digest | The pipeline | Real data and real traffic |
| Canary | Is it worse than the running release, for real users? | Comparison with a control group | A rule set before the release | Anything that does not happen during the canary |
| All traffic | Does it keep its promises? | SLO and error budget | The team on call | The cause of a problem |

The last column matters most. In the example, every stage passed, and every stage was right about its own question.

Continuous **delivery** means that each commit that passes could go to production and a person decides when. In continuous **deployment**, no person decides. [gitlab-ci · Module 07 §1](../../../technologies/gitlab-ci/modules/07-deployments-environments-and-gitops-handoff.md#1-continuous-delivery-vs-continuous-deployment-state-machines) compares both, and a complete pipeline with scans, a software bill of materials and a signature is in [gitlab-ci · Module 06 §6](../../../technologies/gitlab-ci/modules/06-supply-chain-security-sbom-cosign-slsa.md#6-end-to-end-gitlab-ci-pipeline-implementation).

### 2.2 Two Rules for Production

**Rule 1: production runs only a digest that passed its own checks.** A digest is a hash of the built bytes. A second build of the same commit can take a newer base image or a newer dependency, so it is another program with no evidence. Build once and [promote the same artifact](../../../technologies/github-actions/modules/06-caches-and-artifacts.md#5-build-once). Configuration that differs between environments stays outside the artifact and has its own review.

**Rule 2: the release in production works with the current database schema.** A release and a schema change at different times. Each release therefore has a range of schemas that it can work with:

| Schema | Columns | Old release: uses `price` | New release: writes both, reads `price_minor` | Cleanup release: uses `price_minor` |
| :-: | :-- | :-: | :-: | :-: |
| 1 | `price` | works | no | no |
| 2 | `price` and `price_minor` | works | works | works |
| 3 | `price_minor` | no | no | works |

Schema 2 is the _expand_ step from [Module 11 §7.2](11-reliability-slos-observability-and-dr.md#72-expand-and-contract-schema-migration-sequence). While the new release runs on it, you can go forward and back. The new release itself cannot run on schema 3, because it still writes `price`. So the _contract_ step needs two more changes in this order: first promote the cleanup release, then drop the column.

The range says only that a release can **run**, not that its data is complete. Rows that the cleanup release writes have no `price`, so from then on a return to the old release would read gaps. Wait with the cleanup release until nobody needs the old one.

Both rules fit into one operation. A **rollback is a promotion of an older digest**: it needs no build, its evidence already exists, and only the schema can forbid it.

<!-- algorithm: PROMOTE lib=../examples/lib/32-release-promotion.ts#ReleaseTrack -->

```text
PROMOTE(track, digest)
// invariant: if history is not empty, its last digest is in passed, and the range of that release contains track.schema
1  if digest ∉ track.passed then return REFUSED            // no evidence for these bytes
2  release ← track.releases[digest]
3  if track.schema ∉ [release.oldest, release.newest] then return REFUSED
4  append digest to track.history                          // production = last entry
5  return DONE

MIGRATE(track)
1  next ← track.schema + 1
2  current ← track.releases[last entry of history]         // none before the first promotion
3  if current exists and next ∉ [current.oldest, current.newest] then return REFUSED
4  track.schema ← next
5  return DONE
```

**Optimizations:** Both checks use a map and two comparisons, so a decision takes $O(1)$ time. The history takes $O(d)$ space for $d$ promotions, and listing the rollback targets takes $O(d)$ time. A real registry deletes old artifacts to save space; the price is a shorter way back, so keep at least the releases that the current schema allows. Implemented in [`examples/lib/32-release-promotion.ts`](../examples/lib/32-release-promotion.ts).

A [bounded model](../examples/tla/32-release-promotion.tla.ts) runs the real class through all orders of up to seven steps with two releases, one for schemas 1 to 2 and one for schemas 2 to 3. The third release of the example is covered only by the tests. It found no order that breaks a rule. It does not cover the minutes in which both releases run side by side, and in those minutes _both_ must work with the schema.

---

## 3. The Incident

### 3.1 What Happened

The new release writes both columns and reads only `price_minor`. A backfill filled the new column for all existing events. On Monday the release went to staging, then to 5 % of the traffic for 30 minutes, then to all users at 09:40. No metric moved.

At 10:00 the sale of new events opened. They had been imported during the night by an older job that fills only `price`. For them `price_minor` was empty, and the checkout failed.

![Timeline of the incident: detection took 14 minutes, the declaration 4, the mitigation 11 and the repair 81](../assets/32-incident-timeline.svg)

### 3.2 When to Declare It

An **incident** is an unplanned interruption or degradation that needs a coordinated answer now. Declaring one costs a few minutes. Not declaring one costs more: people work in parallel without knowing of each other, and nobody tells the users. Write the conditions down before you need them, for example:

- Users see the problem, and it is not over after five minutes.
- You need a second team.
- Data is being lost or damaged, or could be.
- You have looked for an hour and do not understand the problem.

The [SRE book](https://sre.google/sre-book/managing-incidents/) has a similar list and gives the same advice: declare early, and close it quickly if it was nothing.

**Severity** decides who is woken up and who is informed. Tie it to the effect on users, not to the technical cause. This is an example for the ticket service:

| Severity | Effect | Answer |
| :-: | :-- | :-- |
| 1 | Nobody can buy, or data is lost | Wake up people at any time, public status message, inform the management |
| 2 | Many users cannot buy, or one important function is gone | Wake up people at any time, public status message |
| 3 | Few users are affected, or a reserve is gone | The team works on it now, in working hours |
| 4 | No user notices | A ticket |

If you hesitate between two levels, take the higher one and correct it later. A discussion about the number helps no user.

### 3.3 Roles

With more than two people, the coordination becomes work of its own. One person cannot search in logs and answer questions of the management at the same time.

```mermaid
flowchart TD
  L["Incident lead<br/>decides, keeps the overview, changes nothing"]
  L --> O["Operations<br/>the only role that changes the system"]
  L --> M["Communication<br/>users, support, management"]
  L --> N["Notes and planning<br/>timeline, next steps, relief of people"]
  O -.->|"what I will do, what I saw"| L
  classDef lead fill:#f0fdf9,stroke:#0f766e,color:#065f46
  class L lead
```

- A role that is not given to anybody stays with the lead. In a small incident, one person has all of them.
- Only operations changes the system, and announces each change before it happens. Two quiet repairs at the same time can hide each other, or make the outage worse.
- A handover is spoken and confirmed: "You are the lead now." "Yes, I am the lead." Then everyone is told. Without the answer, the incident has two leads or none.
- One shared document holds the current state at the top and the timeline below. Keep it outside the system that is broken.

### 3.4 Mitigate First, Explain Later

**Mitigation** ends the effect on users. **Resolution** removes the reason. They are different events, often hours apart, and the first does not need the second.

| Mitigation | Use it when | It does not help when |
| :-- | :-- | :-- |
| Promote the older digest | The problem started after a release | The old release cannot work with the schema, or the bad data remains |
| Switch off a feature flag | One function is broken | The code behind the flag also runs elsewhere |
| Move traffic away | One zone or region is broken | The problem moves along, for example with a bad request |
| Reject a part of the load | The service is overloaded | Errors do not depend on load |
| Repair forward | There is no way back | You do not understand the problem yet |

Ask first: **what changed?** Releases, configuration, flags, data imports, certificates and traffic all count. The answer is a suspect and not a proof, but going back to a known state is cheap if Rule 2 holds. Save logs and one broken instance before you restart everything, because the restart deletes the evidence.

In the example, the operations role promoted the older digest at 10:24. The old release reads `price`, and the new one had written both columns, so orders from both releases stayed correct. At 10:29 the errors were gone. But the old release writes only `price` again, so new gaps appear in `price_minor`: before the next attempt, the backfill must run once more and a check must find no gap. The rest of the work had no hurry: repair the import, fill the gaps, check the orders. At 11:50 the incident was resolved.

---

## 4. Causes, Not One Root

### 4.1 Why One Chain of Questions Is Not Enough

A popular method asks "why?" five times:

> Why did the checkout fail? The price was empty. Why? The import did not fill the new column. Why? Nobody changed the import. Why? The author did not know about it. Why? There is no list of programs that write to the table.

Each answer is true, and the chain ends with one action: make a list. But another team could ask just as well why the canary saw nothing, or why users noticed before the monitoring. Each chain finds one branch, and the person who asks chooses the branch. A [paper in BMJ Quality & Safety](https://doi.org/10.1136/bmjqs-2016-005849) criticizes the method for this reason.

Richard Cook goes further in [How Complex Systems Fail](https://how.complexsystems.fail/): a serious failure needs several faults, each of them is necessary, and only together are they enough. So no single root exists. Look for the **contributing causes**.

### 4.2 Conditions in a Tree

Write down what had to be true. _All_ means that every part was needed. _Any_ means that one part is enough.

```mermaid
flowchart TD
  L["The outage lasted 29 minutes"] --> LA{"all"}
  LA --> F["Checkout failed for new events,<br/>for all users"]
  LA --> LB{"any"}
  LB --> A1["no alert for each event"]
  LB --> A2["no runbook"]
  F --> FA{"all"}
  FA --> C1["release reads only the new column"]
  FA --> FB{"any"}
  FA --> C3["no check compares the columns"]
  FA --> C4["canary ended before the sale"]
  FB --> C2["import fills only the old column"]
  FB --> C5["backfill stopped early"]
  classDef present fill:#fef2f2,stroke:#dc2626,color:#991b1b
  classDef absent fill:#f5f1e8,stroke:#a8a29e,color:#44403c
  class A1,C1,C2,C3,C4 present
  class A2,C5 absent
```

Red conditions were present. Grey ones were not, but they could lead to the same outage next time. The tree keeps four things apart that a single "root cause" mixes:

| Kind | In the example | Its question |
| :-- | :-- | :-- |
| **Trigger** | The sale opened at 10:00 | Why now? |
| **Contributing causes** | The four red conditions under "checkout failed" | Why could it happen? |
| **Late detection** | No alert for each event. About 1 % of all orders failed: with an SLO of 99.9 % this is a burn rate of 10, below the limit of 14.4 for a fast alarm | Why did users tell us? |
| **Slow recovery** | Here none: the rollback took five minutes | Why did it last? |

A missing alert is a typical wrong answer to "what was the root cause?". With the alert, the checkout would still have failed, only for a shorter time. Both problems deserve an action, but not the same one.

### 4.3 The Smallest Sets of Causes

Two questions about the tree can be computed. Which groups of conditions are enough for the outage? And which conditions were necessary this time? The first is a classic step of fault tree analysis, where these groups are called _minimal cut sets_.

<!-- algorithm: MINIMAL-CAUSE-SETS lib=../examples/lib/32-contributing-causes.ts#minimalCauseSets -->

```text
MINIMAL-CAUSE-SETS(node)
1  if node is a condition then return { {node} }
2  if node is ANY then
3      return REMOVE-SUPERSETS(union of MINIMAL-CAUSE-SETS(part) for each part)
4  combined ← { {} }
5  for each part of node                                     // node is ALL
6      // invariant: combined holds the minimal sets for all parts seen so far
7      sets ← MINIMAL-CAUSE-SETS(part)
8      combined ← REMOVE-SUPERSETS({ a ∪ b : a ∈ combined, b ∈ sets })
9  return combined
```

**Optimizations:** Removing supersets after each part, and not only at the end, keeps the intermediate lists short. It costs $O(s^2)$ comparisons of sets for $s$ sets. The result itself can still be exponential: $k$ parts with two alternatives each give $2^k$ sets. Trees from a review have a few dozen conditions, so this is no limit in practice. Implemented in [`examples/lib/32-contributing-causes.ts`](../examples/lib/32-contributing-causes.ts) and tested against a search through all subsets.

The event "checkout failed for new events, for all users" has two minimal sets: one with the import and one with the backfill. (The whole tree has four, because each of them combines with "no alert" or "no runbook".) This shows the value of an action:

| Action | Breaks the set with the import | Breaks the set with the backfill |
| :-- | :-: | :-: |
| Repair the import | yes | no |
| A check in the pipeline and every hour: no row has an empty `price_minor` | yes | yes |
| The canary runs until the first sale has opened | yes | yes |
| "Be more careful with migrations" | no | no |

Prefer an action that breaks every set. It prevents the outage, and then its length does not matter either. The last row breaks none: it asks people to be different and leaves the system as it was.

The tree is a model that people made. It contains only what they thought of, and the computation cannot find a missing branch.

### 4.4 The Review

A review without blame is not politeness. It is a way to get data. If people are punished for mistakes, the next report will be shorter. Ask what the person saw, and why the action made sense at that moment. "The engineer forgot the import" ends the search. "Nothing in the code or the documentation shows that the import writes to this table" continues it.

Write the review while the memory is fresh, and for every incident that met a condition set in advance, such as an effect on users or a loss of data. This is enough:

```text
Summary      Checkout failed for new events for 29 minutes. About 1 % of all orders failed.
Effect       124 failed orders, no wrong charges.
Timeline     Times with their source (alert, chat, log).
Causes       The tree. Trigger, contributing causes, detection, recovery.
Went well    The way back was open, because the old column still existed.
Luck         The sale was small. The large one starts on Friday.
Actions      Each with one owner, a date, and the cause set that it breaks.
```

The line "Luck" finds the next incident. An action without an owner and a date is a wish.

---

## 5. Recovery Time

### 5.1 Four Parts With Four Different Remedies

"Reduce the recovery time" is no task, because the time has parts that have nothing in common:

| Part | In the example | What shortens it | What does not |
| :-- | --: | :-- | :-- |
| **Detect** | 14 min | Alerts on what users feel, split by the dimension that matters | More dashboards that nobody watches |
| **Declare** | 4 min | Written conditions, one button that calls people | A permission from a manager |
| **Mitigate** | 11 min | An older digest that is ready, flags, practice | A faster search for the cause |
| **Repair** | 81 min | Good tests and small changes | Pressure; the users are not affected any more |

Users were affected for 29 minutes, and half of that passed before the team knew. Here a faster rollback helps less than a better alert. [`recoverySegments`](../examples/lib/32-recovery-time.ts) computes the parts and rejects times that go back, which is a common error in hand-written timelines.

### 5.2 The Mean Hides More Than It Shows

The abbreviation MTTR stands for "mean time to" _repair_, _recover_, _resolve_ or _respond_. Always ask which one is meant. DORA avoids the word today: its metric is the **failed deployment recovery time** and counts only failures that a deployment caused ([DORA guide](https://dora.dev/guides/dora-metrics/)).

The mean has a second problem. Few incidents happen, and their lengths differ widely: many are short and a few are very long. One long incident decides the mean of a whole quarter.

The function `falseImprovementRate` in [`examples/lib/32-recovery-time.ts`](../examples/lib/32-recovery-time.ts) compares two periods in which **nothing changed**. Both draw their incident lengths from the same log-normal distribution with a median of 30 minutes. It counts how often the mean still falls by 10 % or more:

| Incidents in each period | The mean "improves" by at least 10 % |
| -----------------------: | -----------------------------------: |
|                       10 |                                 42 % |
|                      100 |                                 28 % |
|                    1,000 |                                  4 % |

The exact numbers depend on the assumed spread, but the direction does not. A [report from Google](https://sre.google/resources/practices-and-processes/incident-metrics-in-sre/) reached the same conclusion with simulations of this kind: such means are poorly suited for decisions and for trends. Use the parts of single incidents to find work, and the error budget from [Module 11 §1](11-reliability-slos-observability-and-dr.md#1-slis-slos-slas-and-error-budgets) to judge the reliability.

---

## 6. Then vs Now

| Topic | Earlier practice | Current practice | Why it changed |
| :-- | :-- | :-- | :-- |
| Artifact | A build for each environment | One build, the same digest everywhere | Evidence belongs to bytes and not to a commit |
| Approval | A weekly meeting approves all changes | Small changes, review and automatic evidence; people decide about unusual risk | A large package of changes is hard to check and hard to take back |
| Cause | One root cause, often a person | Contributing causes, review without blame | Several conditions are needed, and blame hides them |
| DORA metrics | Four metrics with MTTR | Five metrics; failed deployment recovery time instead of MTTR, and a new rework rate | MTTR mixed failures from deployments with all other failures |

Mixing old and new has a typical trap: a company introduces the promotion of digests but keeps a separate build "for production, with other settings". The evidence from staging then belongs to an artifact that never runs.

To migrate, move the settings out of the build first, then delete the second build. Change the review template at the same time, because its field "root cause" asks for one answer.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The hotfix that nobody tested**

- **Naive assumption / failure mode:** During an incident, an engineer rebuilds the last good commit, because "it is the same code", and deploys it directly.
- **Mechanism and observable signal:** The build takes a newer base image with another version of a library, so the service fails in a new way; the digest in production differs from every digest that staging has seen.
- **Production practice and trade-off:** Promote the stored digest and let the deployment refuse a digest without evidence, as [`../examples/29-delivery-and-incidents.test.ts`](../examples/29-delivery-and-incidents.test.ts) › `"a second build needs its own evidence, even from the same commit"` shows; the trade-off is storage for old artifacts and a slower path for a real emergency repair.

**Case 2: The cleanup that closed the way back**

- **Naive assumption / failure mode:** A team deletes the old column in the same release that stops using it, because two migrations look like waste.
- **Mechanism and observable signal:** The release has an unrelated error an hour later, but the older release fails at its first query for the missing column; the rollback makes the outage larger.
- **Production practice and trade-off:** Promote the cleanup release and then remove the column only after the time in which you want to be able to go back, as [`../examples/29-delivery-and-incidents.test.ts`](../examples/29-delivery-and-incidents.test.ts) › `"the removal of the old column closes the way back"` shows; the trade-off is a longer time with two columns that must agree.

**Case 3: The quarter in which the recovery time improved**

- **Naive assumption / failure mode:** A new tool was bought, the mean recovery time fell from 62 to 49 minutes, and the report calls the tool a success.
- **Mechanism and observable signal:** Both quarters had nine incidents, and the earlier one had a single outage of 166 minutes; without it, its mean is also 49 minutes, because (9 · 62 − 166) / 8 = 49.
- **Production practice and trade-off:** Show every incident as a point with its four parts and name the part that the tool should shorten, because a mean of few values often improves by chance, as [`../examples/29-delivery-and-incidents.test.ts`](../examples/29-delivery-and-incidents.test.ts) › `"with few incidents, the mean often improves although nothing changed"` shows; the trade-off is a report without one simple number.

## Expert and Niche Boundary Cases

- **Two releases during one rollout — Trigger:** A gradual rollout runs the old and the new release at the same time, and a migration starts in between. **Observable signal:** Errors about a missing column from only one of the two versions, which fall as the rollout continues. **Blast radius:** All requests that reach the other version. **Decision/containment rule:** Check the schema against every running release, not only the newest, and start a migration only when the rollout is complete. Proof: non-executable — the model in [§2.2](#22-two-rules-for-production) has one release in production at a time.
- **One alternative repaired — Trigger:** The review repairs the condition that was present, and another way to the same event stays open. **Observable signal:** An outage with the same symptom and a different first cause some weeks later. **Blast radius:** The same as in the first incident. **Decision/containment rule:** List the minimal sets and choose at least one action that breaks all of them. Proof: [`../examples/29-delivery-and-incidents.test.ts`](../examples/29-delivery-and-incidents.test.ts) › `"a repaired import leaves the second way to the same outage open"` — asserts that the outage returns with the backfill and that the failed checkout has two minimal sets.
- **The rollback returns, the data does not — Trigger:** The faulty release wrote wrong values before it was replaced. **Observable signal:** The error rate is normal, but complaints about single records continue. **Blast radius:** Every record written between the release and the rollback. **Decision/containment rule:** Call it mitigated and not resolved, find the records by the release that wrote them, and repair them with a tested program. Proof: non-executable — the release model does not contain data.

## Continuity

- **Previous module:** [Module 31: Canonical Designs V](31-canonical-designs-v-production-deltas.md) shows designs in production; this module shows how a change to them goes out and comes back.
- **Next module:** none; this is the last module by number.
- **Route next:** after Stop 6, choose an archetype from the [Stop 7 practice shelf](../STUDY-PATH.md#stop-7-practice-shelf-by-archetype).
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#1-ordered-route-seven-stops-foundation-first) places this module at Stop 6 (Staying alive), after Module 11.
- **Cross-track ownership:** [gitlab-ci · Module 01 §6](../../../technologies/gitlab-ci/modules/01-cicd-fundamentals-and-dora.md#6-dora-metrics-deep-dive-definitions-mathematical-formulations-and-performance-clusters) owns the DORA metrics; this module adds only the difference to a general recovery time.
- **Cross-track ownership:** [security-identity · Module 12 §4](../../security-identity/modules/12-supply-chain-and-dependency-security.md#4-package-provenance-sigstore--slsa-framework) owns provenance and signatures, which make a digest trustworthy.
- **Cross-track ownership:** [observability · Module 07](../../../technologies/observability/modules/07-alerting-architecture-and-alertmanager.md) owns the way of an alert to a person.

## Interview Drill

### 1. Describe the way of a commit to production. What does each stage add?

<details><summary>Model Answer</summary>

Review answers whether the change is wanted. Checks test the commit. One build creates an artifact with a digest, and from here on all evidence belongs to that digest. Staging shows that it starts, migrates and works with its neighbours. A canary compares it with the running release on real traffic. Then it gets all traffic, and the SLO watches it. A strong answer also names what each stage cannot see, and how to go back: promote the older digest, if the schema still allows it. See [§2](#2-from-a-commit-to-production).

</details>

### 2. What is the difference between DevOps and SRE?

<details><summary>Model Answer</summary>

DevOps is a set of principles: no silos, accidents as a normal event, gradual change, tools and culture that fit together, and measurement. SRE is a job role with concrete practices that fulfil most of them, such as SLOs, error budgets, limits for toil and reviews without blame. A team can follow DevOps without the role. See [§1](#1-devops-and-sre-who-owns-a-running-change).

</details>

### 3. The checkout fails after a release. What do you do in the first ten minutes?

<details><summary>Model Answer</summary>

Look at the effect on users and declare an incident with a severity. Name a lead, and let one role make changes. Check that the current schema still allows the older release, save some evidence, and promote the older digest. Confirm with the metric that users feel, not with the message that the rollback finished. Tell support and users. Look for the cause after that. See [§3.4](#34-mitigate-first-explain-later).

</details>

### 4. When is a rollback the wrong choice?

<details><summary>Model Answer</summary>

When the older release cannot work with the current schema or with messages that the new release wrote, or when the problem did not come from the release, for example an expired certificate. Then use a flag, move or reject traffic, or repair forward. Bad data is a different case: the rollback is right, because it stops new damage, but it is not enough, because the records that were already written still need a repair. See [§2.2](#22-two-rules-for-production) and [§3.4](#34-mitigate-first-explain-later).

</details>

### 5. A review says: "Root cause: missing alert." What is wrong?

<details><summary>Model Answer</summary>

With the alert, the outage would still have started. The alert explains why it was found late. The review must answer separate questions: what triggered it, which conditions made it possible, why it was detected late, and why the recovery took its time. Each can have its own action. See [§4.2](#42-conditions-in-a-tree).

</details>

### 6. How do you choose the actions after an incident?

<details><summary>Model Answer</summary>

Write the conditions as a tree, find the smallest sets that are enough for the event, and prefer an action that breaks every set. Prefer a change of the system over an instruction to people. Give each action one owner and a date. Keep the list short, because ten actions without time are ten wishes. See [§4.3](#43-the-smallest-sets-of-causes).

</details>

### 7. Your manager wants to reduce the MTTR by 20 %. What do you answer?

<details><summary>Model Answer</summary>

Ask which MTTR is meant, and split the time into detection, declaration, mitigation and repair, because each has its own remedy. Explain that the mean of a few incidents with very different lengths moves by chance: in the simulation of this module, it falls by 10 % in about four of ten comparisons of ten incidents, although nothing changed. Offer a goal that the team controls, such as "every release of the last two weeks can be rolled back in five minutes", and check it by practice. See [§5](#5-recovery-time).

</details>
