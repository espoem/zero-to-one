# Module 04: Triggers and the trust of pull requests

The event decides more than the time of a run. It decides which version of the workflow is used, which token it gets, and if a stranger can reach your secrets.

## 1. Formal definition

For each event, GitHub fixes four things:

1. the commit and the branch (`GITHUB_SHA`, `GITHUB_REF`),
2. the version of the workflow file,
3. the greatest rights of the token and the access to secrets,
4. the right to write caches of the default branch.

A run is **privileged** when it has secrets, a token that writes, or both. The safety rule of this module is one sentence: a privileged run never executes code or text from people without write access.

## 2. The common events

| Event | Workflow file from | Commit | Typical use |
| :-- | :-- | :-- | :-- |
| `push` | the pushed commit | the pushed commit | build after a merge |
| `pull_request` | the merge commit of the pull request | the merge commit | tests |
| `merge_group` | the group in the merge queue | the group | tests before a merge |
| `schedule` | the default branch | its last commit | nightly work |
| `workflow_dispatch` | the chosen branch | its last commit | start by hand |
| `workflow_run` | the default branch | its last commit | privileged work after a test |
| `pull_request_target` | the default branch | its last commit | labels, comments |

`pull_request` tests the **result of a merge**, not your last commit. With a conflict, there is no merge commit and so no run. The last commit of the author is in `github.event.pull_request.head.sha`.

A repository with a merge queue needs `merge_group` in the workflow with the required check. Without it, the check never reports and the merge fails.

## 3. Filters

```yaml
on:
  push:
    branches: [main, 'release/**']
    paths: ['src/**', 'package-lock.json']
```

`branches` and `paths` must both match. A pull request compares three dots (against the common ancestor), a push two dots (against the state before).

A workflow that a filter leaves out creates **no check**. A ruleset that requires this check waits forever. So a workflow with a required check has no `paths` filter; decide inside of it, with a first job that looks at the changed files, and let the gate accept the skipped jobs that you expect.

`[skip ci]` in the message of a commit has the same effect.

## 4. A clock and a button

```yaml
on:
  schedule:
    - cron: '17 3 * * 1-5'
      timezone: Europe/Prague
  workflow_dispatch:
    inputs:
      postgres: { type: choice, options: ['18', '17'], default: '18' }
```

The clock is not exact. At the full hour, many runs wait and some may be dropped, so choose an odd minute. The shortest interval is five minutes. Without `timezone`, the time is UTC. In a public repository without activity for 60 days, GitHub switches the schedule off.

Both events work only when the file is on the default branch. In the context `inputs`, a boolean input is a boolean, and in `github.event.inputs` everything is a string. For other programs, `repository_dispatch` starts a run through the API.

## 5. Pull requests from strangers

A fork can change the workflow file itself. So for `pull_request` from a fork, GitHub gives a token that only reads and no secrets. A maintainer may also have to approve the run first.

`pull_request_target` is the opposite: the file comes from your default branch, and the run is privileged. It is safe only if it does not run the code of the pull request and does not put its texts, such as the title, into a script. These two lines break it:

```yaml
- uses: actions/checkout@v7
  with:
    ref: ${{ github.event.pull_request.head.sha }} # code of the stranger
- run: npm ci && npm run build # runs with your secrets
```

GitHub now blocks this at two places: a default policy stops the event in public repositories, and `actions/checkout` refuses the code of a fork unless someone writes `allow-unsafe-pr-checkout: true`. The same danger exists with `issue_comment` and `workflow_run`, and with `git fetch` or `gh pr checkout` instead of the action.

The safe form has two workflows. The first one, `pull_request`, builds without rights and saves an artifact. The second one, `workflow_run`, has the rights and reads the artifact as **data**: it checks the number and the size, and never executes a file.

> [!NOTE]
> **Exam delta:** the skills of GH-200 are from January 2026. The default policy against `pull_request_target`, the refusal of the checkout and the time zone of a schedule are in the documentation of December 2026. Know both states: the risk itself is the same.

## 6. Runs that start no runs

An event that comes from the `GITHUB_TOKEN` starts no new workflow, which prevents endless loops. A tag that a workflow pushes does not start the release workflow. The exceptions are `workflow_dispatch` and `repository_dispatch`. A pull request that the token opens or updates gets runs that wait for an approval.

Three ways out: call the second workflow directly ([Module 07](07-reusing-workflows.md#2-a-reusable-workflow)), start it with `gh workflow run`, or use the token of a GitHub App.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The filter that blocked the documentation**

- **Naive assumption / failure mode:** `paths: [src/**]` saves time for changes of texts.
- **Mechanism and observable signal:** a pull request with only a text has no check "CI". It waits forever at "Expected".
- **Production practice and trade-off:** start the workflow always and skip jobs inside. This costs one short job for each change.

**Case 2: The preview that gave away the keys**

- **Naive assumption / failure mode:** `pull_request_target` is needed so that the preview of a fork can be published.
- **Mechanism and observable signal:** a stranger changed the script `build` in `package.json`. It printed the environment of the job, with the key of the hosting.
- **Production practice and trade-off:** build with `pull_request` and publish with `workflow_run`. It is slower and needs two files.

## Expert and Niche Boundary Cases

- **The checkout of a fork — Trigger:** a privileged workflow gets the `ref` of a pull request. **Observable signal:** zizmor reports `dangerous-triggers` and `unsafe-checkout`; at run time, the checkout refuses. **Blast radius:** all secrets of the repository, and its caches if `cache-mode` allows the run to write. **Decision/containment rule:** never set `allow-unsafe-pr-checkout` in a job that executes something afterwards. Proof: [`../examples/workflows.test.ts`](../examples/workflows.test.ts) › `"zizmor reports the checkout of a fork on pull_request_target"` asserts three findings, one of them for the action without a commit.
- **A chain of runs — Trigger:** a workflow starts another one by `workflow_run`, and so on. **Observable signal:** the fourth one after the first never starts. **Blast radius:** long pipelines that are split in this way. **Decision/containment rule:** use one workflow with `needs`, or reusable workflows. Proof: non-executable — the limit of three levels is a rule of the service.
- **A schedule without a person — Trigger:** the last person who changed the `cron` line leaves the company and the account is removed by an identity provider. **Observable signal:** the nightly run stops without a failed run. **Blast radius:** backups or scans that nobody misses. **Decision/containment rule:** watch the result of scheduled work from outside, for example by an alarm when no report came. Proof: non-executable — it needs an enterprise with managed users.

## Continuity

- **Previous module:** [Module 03: Expressions and conditions](03-expressions-and-conditions.md).
- **Next module:** [Module 05: Matrix, containers and services](05-matrix-containers-and-services.md) runs one job in many variants.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 4 of 12.
- **Owned here:** [github-actions · Module 04 §5 Pull requests from strangers](#5-pull-requests-from-strangers).

## Interview Drill

<details><summary>Which commit does `pull_request` test?</summary>

The merge of the pull request into its base, not the last commit of the author. See [§2](#2-the-common-events).

</details>

<details><summary>Why is `pull_request_target` dangerous?</summary>

It has secrets and rights, and is safe only as long as it does not run the code of the pull request. See [§5](#5-pull-requests-from-strangers).

</details>

<details><summary>Why does a required check with a `paths` filter block a merge?</summary>

A workflow that was filtered out reports nothing. See [§3](#3-filters).

</details>

<details><summary>Why did the tag from my workflow not start the release?</summary>

Events of the `GITHUB_TOKEN` start no runs. See [§6](#6-runs-that-start-no-runs).

</details>

<details><summary>How do you publish a result for a pull request from a fork?</summary>

Build without rights, then publish in a second workflow by `workflow_run` and treat the artifact as data. See [§5](#5-pull-requests-from-strangers).

</details>
