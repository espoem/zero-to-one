# Module 11: Runners and governance

Someone must own the machines and the rules. This module compares the kinds of runners and shows how an organization keeps hundreds of repositories in order.

## 1. Formal definition

A **runner** is identified by its labels and its group. A job with `runs-on` waits until a runner has **all** named labels and its group allows the repository. After 24 hours in the queue, the job fails.

A **policy** is a rule above the repository. Enterprise, organization and repository form a line, and a lower level can only be stricter.

## 2. Which machine

| Kind | Who looks after it | Cost | Choose it when |
| :-- | :-- | :-- | :-- |
| standard, hosted by GitHub | GitHub | free for public repositories, else by the minute | always first |
| larger runner | GitHub, with your settings | by the minute, also for public repositories | more processors, GPU, fixed IP addresses, private network in Azure |
| self-hosted | you | your machines | access to an internal network, special hardware, very much load |

A larger runner with a fixed IP address or a private network often removes the reason for own machines.

`runs-on` can name a group and labels:

```yaml
runs-on:
  group: production
  labels: [linux, x64]
```

## 3. Self-hosted and ephemeral

The runner program connects from the inside to GitHub, so no port is open. But it executes whatever a workflow contains, with the rights of its user and inside of your network.

- **Never for public repositories.** A stranger could open a pull request with a changed workflow.
- **One job, then a new machine.** A normal runner keeps files, processes and stolen passwords for the next job. `./config.sh --ephemeral` takes one job and leaves; your automation creates the next one.
- **Groups as borders.** A group says which repositories may use its runners. Machines that can reach production have their own group.
- **Updates.** The program updates itself. If you switch this off, you have 63 days after each new version, then GitHub gives it no more jobs.

The runner keeps a tool cache (`RUNNER_TOOL_CACHE`) that the `setup-*` actions use. On machines without internet, it must be filled in advance. An organization with an IP allow list must add the addresses of its runners, otherwise the API and the checkout refuse them.

## 4. Runners in Kubernetes

The **Actions Runner Controller** (ARC) creates a pod for each job.

```mermaid
sequenceDiagram
  participant G as GitHub
  participant L as Listener
  participant K as Kubernetes
  participant P as Runner pod
  L->>G: long poll for the scale set
  G->>L: a job is available
  L->>K: raise the number of runners
  K->>P: create a pod with a one-time configuration
  P->>G: register and take the job
  P->>G: logs and result
  K->>P: delete the pod
```

A **scale set** is a group of equal runners. `runs-on` names it. `minRunners` keeps some ready, and `maxRunners` is the limit.

Containers inside of jobs need a decision. The value `dind` for `containerMode.type` runs Docker in the pod and needs a privileged container. `kubernetes` starts a further pod for each container and needs storage that both can use. Without one of them, `services` and container actions do not work.

If GitHub gives a job and the pod cannot start, ARC tries five times. Look at the pod and at the listener, because the log of the job is empty.

## 5. Rules for an organization

| Question | Setting |
| :-- | :-- |
| Which actions may run? | all, only own ones, or a list with patterns such as `actions/*` |
| Must they be pinned? | "Require actions to be pinned to a full-length commit SHA", or the policy "Require lockfile" |
| What may the token do by default? | read only |
| May workflows approve pull requests? | no |
| Who must be approved in forks? | first-time or all outside contributors |
| Who may start which event? | Actions policies: rules for people and events |
| What must run everywhere? | a ruleset with a required workflow |
| How long are logs kept? | the retention of artifacts and logs |

An own-only list also blocks `actions/checkout`, so allow the actions of GitHub explicitly. With a lock file, GitHub compares the list with the locked commit and no longer with the tag: the entry `actions/checkout@v7` then matches nothing, and `actions/checkout@*` does.

Introduce a policy in the mode "Evaluate" first (on Enterprise Cloud). It reports what it would block. All of this is also in the REST API below `/orgs/{org}/actions/permissions`, `/orgs/{org}/actions/policies` and `/orgs/{org}/actions/runner-groups`, so it can be managed as code.

> [!NOTE]
> **Exam delta:** Actions policies and the lock file policy are newer than the skills of GH-200 from January 2026. The exam asks for the lists of allowed actions, the runner groups, the IP allow lists, and the levels of secrets and variables.

## 6. Settings that many repositories share

Secrets and variables of the organization are given to all, to private, or to chosen repositories. A repository can hide one by using the same name. A workflow sees at most 100 secrets of the organization; when more are given to it, only the first 100 in the alphabet are used.

Put shared pipelines into one repository with reusable workflows ([Module 07](07-reusing-workflows.md#2-a-reusable-workflow)), and let a ruleset require them. A copied file in each repository drifts apart within months.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The runner with a memory**

- **Naive assumption / failure mode:** a self-hosted runner is like the one of GitHub, only cheaper.
- **Mechanism and observable signal:** a job wrote a login into `~/.docker/config.json`. The next job, from another team, pushed an image with it.
- **Production practice and trade-off:** ephemeral runners, one job for each machine. Caches on the disk are lost, so the first minutes of a job are slower.

**Case 2: The list that stopped all pipelines**

- **Naive assumption / failure mode:** allowing only own actions makes the organization safer.
- **Mechanism and observable signal:** each workflow failed at its first step, because `actions/checkout` belongs to GitHub and not to the organization.
- **Production practice and trade-off:** allow the actions of GitHub and a short list, first in the mode "Evaluate". Someone must answer requests for new actions.

## Expert and Niche Boundary Cases

- **Labels that nobody has — Trigger:** a job names `[self-hosted, linux, gpu]` and no runner has all three. **Observable signal:** the job waits and fails after 24 hours. Nothing says that the label is wrong. **Blast radius:** a queue that looks like missing capacity. **Decision/containment rule:** compare the labels with the list of runners before you add machines. Proof: non-executable — the queue is a part of the service.
- **Allowed by tag, locked by commit — Trigger:** a repository starts to use a lock file while the list has entries with tags. **Observable signal:** GitHub blocks `actions/checkout`, although the same version is on the list. **Blast radius:** all workflows of this repository. **Decision/containment rule:** change the entries to `@*` before the lock file. Proof: non-executable — the list is checked by the service.
- **The secret number 101 — Trigger:** an organization gives more than 100 secrets to a repository. **Observable signal:** a new secret with a name late in the alphabet is empty. **Blast radius:** one deployment, without a message. **Decision/containment rule:** give secrets to chosen repositories and use OpenID Connect. Proof: non-executable — it needs an organization with so many secrets.

## Continuity

- **Previous module:** [Module 10: Deployments and concurrency](10-deployments-and-concurrency.md).
- **Next module:** [Module 12: Operation, limits and cost](12-operation-limits-and-cost.md) keeps all of this running.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 11 of 12.
- **Owned here:** [github-actions · Module 11 §5 Rules for an organization](#5-rules-for-an-organization).

## Interview Drill

<details><summary>Why are self-hosted runners wrong for public repositories?</summary>

A stranger can run code on them by a pull request. See [§3](#3-self-hosted-and-ephemeral).

</details>

<details><summary>What does `--ephemeral` do?</summary>

The runner takes one job and then removes itself. See [§3](#3-self-hosted-and-ephemeral).

</details>

<details><summary>How does ARC know that it needs a new pod?</summary>

Its listener has a long poll to GitHub and gets a message for each available job. See [§4](#4-runners-in-kubernetes).

</details>

<details><summary>What must you remember when you allow only own actions?</summary>

The actions of GitHub are then blocked as well. See [§5](#5-rules-for-an-organization).

</details>

<details><summary>Why is a job waiting although runners are free?</summary>

No runner has all labels, or its group does not allow the repository. See [§1](#1-formal-definition).

</details>
