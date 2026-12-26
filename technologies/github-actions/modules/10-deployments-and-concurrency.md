# Module 10: Deployments and concurrency

Two deployments at the same time, or an old one after a new one, break production although each run is green. An environment asks people, and a concurrency group puts the runs in a line.

## 1. Formal definition

A deployment needs three properties:

1. **Permission:** it runs only from allowed branches, and after an approval where one is needed.
2. **Exclusion:** at most one run changes an environment at a time.
3. **Progress:** the newest version gets its turn.

An **environment** gives the first one, a **concurrency group** the second one and, with its default settings, the third one.

## 2. Environments

```yaml
deploy:
  environment:
    name: production
    url: https://shop.example.com
```

The job waits until all rules of the environment are fulfilled. The rules are:

- **Reviewers:** up to six people or teams, and one of them is enough. "Prevent self-review" excludes the person who started the run.
- **Wait timer:** up to 30 days.
- **Branches and tags:** the names that may deploy.
- **Own rules** by a GitHub App, for example one that asks your monitoring.

The secrets of the environment are available only after this. A job without `environment` cannot read them.

In private repositories, reviewers and the timer need GitHub Enterprise; on the plans Free, Pro and Team they exist only for public repositories. An approval waits at most 30 days. Administrators can skip the rules unless you forbid it.

## 3. Concurrency groups

```yaml
concurrency:
  group: deploy-production
  cancel-in-progress: false
```

At most one run (or job) of a group runs. What happens with the others depends on two settings:

| Setting                    | A new run arrives while another one runs            |
| :------------------------- | :-------------------------------------------------- |
| default (`queue: single`)  | it waits, and an older **waiting** run is cancelled |
| `cancel-in-progress: true` | the same, and the running one is stopped too        |
| `queue: max`               | it waits behind up to 100 others                    |

<!-- algorithm: CONCURRENCY_GROUP lib=../examples/lib/concurrency-group.ts#ConcurrencyGroup -->

```text
CONCURRENCY_GROUP(event, run)
1  // invariant: at most one run is running, and no run is lost without a result
2  if event == arrive
3      if nothing is running: start run
4      else if queue == max
5          if 100 runs wait: cancel run, else append run to pending
6      else
7          cancel all runs in pending; pending = [run]
8          if cancel_in_progress: ask the running run to stop
9  if event == leave
10     record the running run as finished, or as cancelled if it was asked to stop
11     start the first run in pending, if there is one
```

**Optimizations:** with one waiting place (line 7), many quick merges cost only two deployments, the current one and the newest; the price is that the versions in between never reach the environment, so a run that must happen for each commit needs `queue: max`, which costs the time of each run.

The implementations in [TypeScript](../examples/lib/concurrency-group.ts), [Python](../examples/python/lib/concurrency_group.py) and [Scala](../examples/scala/lib/ConcurrencyGroup.scala) follow this procedure. A bounded model with four runs checks that the newest run is never cancelled with one waiting place, that no run is lost, and that `queue: max` keeps the order. The order is an assumption of the model: runs arrive in the order of their numbers. GitHub orders by the time at which a run starts to wait and does not promise the order of the commits.

`queue: max` together with `cancel-in-progress: true` is an error. The name of a group ignores case and belongs to the repository.

> [!NOTE]
> **Exam delta:** `queue` is newer than the skills of GH-200 from January 2026. The exam expects the default: one running, one waiting.

## 4. Which group for which work

| Work | Group | Stop the running one? |
| :-- | :-- | :-- |
| tests of a pull request | `${{ github.workflow }}-${{ github.ref }}` | yes, the old commit is not interesting |
| tests on `main` | the same | no, and `queue: max`, or some commits have no result |
| deployment | `deploy-production` | no, it could stop halfway |
| release of each tag | `release`, `queue: max` | no |

`queue: max` and the cancelling of the running run exclude each other, so tests of pull requests and of `main` with these settings need two workflows.

The group belongs around everything that must not overlap. If it is only at the job `deploy`, two runs still build at the same time, which is mostly right. But a build of a newer commit can finish first, deploy, and then the older run gets the lock and deploys the old version. A group for the **whole workflow** avoids this, because the older run is then before the newer one or cancelled.

Whoever has a job-level group needs a check in the deployment itself: refuse a commit that is older than the one that runs.

## 5. The deployment of the shop

```mermaid
flowchart LR
  A["push to main"] --> Q["wait: group of the workflow"]
  Q --> B["build.yml: build, attest, upload"]
  B --> C["wait: environment production"]
  C --> D["download by number"]
  D --> E["gh attestation verify"]
  E --> F["token by OpenID Connect"]
  F --> G["send the file"]
```

[deploy.yml](../examples/shop/.github/workflows/deploy.yml) has all parts: a group for the workflow, a build in a reusable workflow, the environment, a check of the origin, and a token without a stored key.

## 6. Going back

Deploy an older artifact again, or publish a new commit that reverts the change. "Re-run" of an old run also works for 30 days, but it uses the workflow of that commit, and its artifact may be gone. A workflow with `workflow_dispatch` and the version as an input is clearer. It uses the same group, and it takes a released version and never builds.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The old version after the new one**

- **Naive assumption / failure mode:** a group at the job `deploy` keeps the order.
- **Mechanism and observable signal:** run 41 had slow tests. Run 42 deployed first, then 41 got the free group and put the old version online. Both are green.
- **Production practice and trade-off:** one group for the whole workflow. Builds then wait for each other, and the time from the merge to production grows.

**Case 2: The migration that was stopped**

- **Naive assumption / failure mode:** `cancel-in-progress: true` is good everywhere, because it saves minutes.
- **Mechanism and observable signal:** a second merge stopped the first deployment in the middle of a change of the database. The next run failed at a half table.
- **Production practice and trade-off:** stop only work without effects, such as tests. A deployment always runs to its end.

## Expert and Niche Boundary Cases

- **The version in between — Trigger:** two merges come while a deployment runs. **Observable signal:** the first waiting run is "cancelled", and some tool reports it as a failure. **Blast radius:** statistics, and work that must happen for each commit. **Decision/containment rule:** accept it for deployments, and use `queue: max` where each run counts. Proof: [`../examples/concurrency-group.test.ts`](../examples/concurrency-group.test.ts) › `"the default keeps the running run and cancels the older waiting run"` asserts that run 2 is cancelled and run 3 waits.
- **More than the queue can hold — Trigger:** `queue: max` and more than 100 waiting runs. **Observable signal:** new runs are cancelled, not old ones. This is the opposite of the default. **Blast radius:** the newest version is missing. **Decision/containment rule:** measure how long the queue is, and use the default for deployments. Proof: [`../examples/concurrency-group.test.ts`](../examples/concurrency-group.test.ts) › `"queue max runs everything in order and cancels only what does not fit"` asserts that the last run is cancelled.
- **A stop needs time — Trigger:** `cancel-in-progress` with a step that does not react to the signal. **Observable signal:** the new run waits until the old one has really ended. **Blast radius:** a queue for pull requests although everything should be stopped. **Decision/containment rule:** avoid `always()` in long steps, so that a cancelled job ends. Proof: [`../examples/concurrency-group.test.ts`](../examples/concurrency-group.test.ts) › `"cancel-in-progress starts the new run only after the old one has stopped"` asserts that run 1 still runs when run 2 arrives.

## Continuity

- **Previous module:** [Module 09: Security](09-security.md).
- **Next module:** [Module 11: Runners and governance](11-runners-and-governance.md) describes the machines and the rules above them.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 10 of 12.
- **Owned here:** [github-actions · Module 10 §3 Concurrency groups](#3-concurrency-groups).

## Interview Drill

<details><summary>What does the default do with three runs of one group?</summary>

The first one runs, the second one is cancelled when the third one arrives, and the third one waits. See [§3](#3-concurrency-groups).

</details>

<details><summary>When is `cancel-in-progress: true` wrong?</summary>

For work with effects, such as a deployment or a migration. See [§4](#4-which-group-for-which-work).

</details>

<details><summary>What does an environment add to a secret?</summary>

Rules: the job gets the secret only after the branch check and the approval. See [§2](#2-environments).

</details>

<details><summary>Why can a group at the job let an old version win?</summary>

The older run may reach the group after the newer one. Use the group for the whole workflow. See [§4](#4-which-group-for-which-work).

</details>

<details><summary>How do you go back?</summary>

Deploy an existing version by hand with the same group, without a new build. See [§6](#6-going-back).

</details>
