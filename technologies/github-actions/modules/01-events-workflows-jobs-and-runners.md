# Module 01: Events, workflows, jobs and runners

A push, a pull request or a clock starts a workflow. This module names the parts, shows who does what, and explains why each job starts on an empty machine.

## 1. Formal definition

- An **event** is something that happens in a repository, or a time, or a call of the API.
- A **workflow** is a YAML file in `.github/workflows`. One event can start many workflows.
- A **run** is one execution of a workflow for one event and one commit.
- A **job** is a list of steps for one runner. The jobs of a run form a directed graph without cycles, whose edges are `needs`.
- A **step** is a shell command (`run`) or an action (`uses`).
- A **runner** is a program that takes one job at a time and executes its steps.

Two rules follow. Jobs without an edge run at the same time and in no promised order. And steps of one job share a machine and its files, while two jobs share nothing except what you pass on purpose.

## 2. The way of a run

```mermaid
sequenceDiagram
  participant D as Developer
  participant G as GitHub
  participant R as Runner
  D->>G: push of a commit
  G->>G: read the workflow files of this commit
  G->>G: create a run and its jobs
  R->>G: ask for a job
  G->>R: job, secrets and a token
  R->>R: run the steps
  R->>G: logs, outputs and result
  G->>D: status check on the commit
```

The runner asks and GitHub answers, so a runner needs only outgoing connections. The workflow file is a part of the commit: a branch can change its own pipeline, and an old commit uses its old one.

## 3. The first workflow

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:
permissions:
  contents: read
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    steps:
      - uses: actions/checkout@v7
      - run: npm test
```

Without `actions/checkout`, the machine has no files of your repository. `permissions` limits the token of the job to reading ([Module 09](09-security.md#2-the-token-of-the-job)). `timeout-minutes` ends a job that hangs; without it, a job on a GitHub-hosted runner may take six hours.

The [workflow of the shop](../examples/shop/.github/workflows/ci.yml) is the complete version with pinned actions. The demo runs it on your computer.

## 4. A fresh machine for each job

A GitHub-hosted runner is a new virtual machine for each job, and it is gone afterwards. This gives three consequences:

- Installed packages, built files and exported variables do not reach the next job.
- Nothing from the last run can disturb this one.
- Each job pays for its setup again. Many tiny jobs can be slower and more expensive than one, because GitHub rounds each job up to a full minute.

`ubuntu-slim` is the exception: a cheaper runner with one processor, which is a container on a shared machine. A self-hosted runner keeps its files unless you make it ephemeral ([Module 11](11-runners-and-governance.md#3-self-hosted-and-ephemeral)).

Labels such as `ubuntu-latest` move to a new system from time to time. A label with a version, such as `ubuntu-24.04`, changes only when you change it.

## 5. A result that people can use

Each job is a **check** on the commit. A ruleset can require checks before a merge. It knows a check only by its name, so a renamed job blocks all pull requests until the rule is changed.

A run can also show a badge (`…/actions/workflows/ci.yml/badge.svg?branch=main`) and a summary in Markdown ([Module 02](02-steps-shells-and-data.md#4-outputs-environment-and-summary)).

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The file that was built and then missing**

- **Naive assumption / failure mode:** the job `deploy` stands below `build`, so it sees its files.
- **Mechanism and observable signal:** each job has its own machine. `deploy` fails with "No such file or directory", or it starts before `build` has ended, because nothing connects them.
- **Production practice and trade-off:** `needs: build` for the order and an artifact for the files. The upload and the download cost some seconds.

**Case 2: The new check that nobody could pass**

- **Naive assumption / failure mode:** renaming the job `test` to `unit` is a cosmetic change.
- **Mechanism and observable signal:** the ruleset still requires `test`. Pull requests show "Expected — Waiting for status to be reported" and cannot be merged.
- **Production practice and trade-off:** require one job with a stable name, such as `gate`, that looks at the others. It costs one more short job.

## Expert and Niche Boundary Cases

- **A label that moves — Trigger:** `ubuntu-latest` points to a new system. **Observable signal:** jobs fail although no commit changed anything. **Blast radius:** all repositories with this label in the same weeks. **Decision/containment rule:** use a label with a version where the system matters, and update it by a pull request. Proof: non-executable — the time of the move is decided by GitHub.
- **A workflow in the wrong folder — Trigger:** a file stands in a subfolder, such as `.github/workflows/ci/test.yml`, or in a nested project. **Observable signal:** no run and no error. **Blast radius:** a team believes that its tests run. **Decision/containment rule:** keep the files directly in `.github/workflows` of the root. The shop of this track uses the opposite on purpose: its nested workflows never run on GitHub. Proof: non-executable — GitHub reads the folder; local tools do not show it.

## Continuity

- **Previous module:** none, this is the first one.
- **Next module:** [Module 02: Steps, shells and data](02-steps-shells-and-data.md) looks into one job.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 1 of 12.
- **Owned here:** [github-actions · Module 01 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What is the difference between a job and a step?</summary>

Steps share one machine and run in order; jobs have separate machines and run in parallel unless `needs` connects them. See [§1](#1-formal-definition).

</details>

<details><summary>Who opens the connection between GitHub and a runner?</summary>

The runner. It asks for a job, so it needs no open port. See [§2](#2-the-way-of-a-run).

</details>

<details><summary>Which version of the workflow file runs for a push?</summary>

The one in the pushed commit. See [§2](#2-the-way-of-a-run).

</details>

<details><summary>Why does a job need `actions/checkout`?</summary>

The machine starts without the files of the repository. See [§3](#3-the-first-workflow).

</details>

<details><summary>Why can ten small jobs cost more than one?</summary>

Each has its own setup, and each is rounded up to a full minute. See [§4](#4-a-fresh-machine-for-each-job).

</details>
