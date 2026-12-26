# Module 12: Operation, limits and cost

The last module is for the day after: a red run at night, a bill that is too high, a limit that nobody knew, and workflows from 2021 that must be renewed.

## 1. Formal definition

The time of a run is $T = \max_{p} \sum_{j \in p} (q_j + s_j + w_j)$ over all paths $p$ of the job graph, with the time in the queue $q$, the setup $s$ and the work $w$. The cost is $C = \sum_j \lceil t_j \rceil \cdot r_j$ over **all** jobs, with the time $t$ in minutes and the rate $r$.

So more parallel jobs make $T$ smaller and $C$ larger, because each has its own setup and its own rounding. Only less work makes both smaller.

## 2. Finding the reason of a failure

Go from the outside to the inside:

1. **No run at all.** Is the file valid and in the right folder? Is the event right, does a filter match, is the workflow switched off? For a schedule or a manual start: is the file on the default branch? Did a policy or an approval stop it?
2. **A run without jobs, or skipped jobs.** Look at the conditions. The log of the job shows the expression and its values.
3. **A job in the queue.** Labels, group, or the limit of jobs at the same time.
4. **A failed step.** Read the first error, not the last one. Compare with the last green run: commit, image of the runner, versions of actions, lock file.
5. **Only sometimes.** A race with a service, a common test account, a cache with old data.

```bash
gh run list --workflow ci.yml --branch main --limit 5
gh run view 123456 --log-failed
gh run rerun 123456 --failed --debug
```

`--debug` sets the debug logs for this attempt. The variables `ACTIONS_STEP_DEBUG` and `ACTIONS_RUNNER_DEBUG` with the value `true` do it for all runs.

A new attempt uses the same commit and the rights of the person who started the first one. It is possible for 30 days and 50 times. A run that is green in the second attempt is no success: write down the reason, or the team learns to press the button.

`act` runs a workflow on your computer. It has its own implementation: no environments, no token by OpenID Connect, no groups, and newer keys are unknown. It is good for the logic of steps and jobs, which the demo of this track checks.

## 3. Limits

| What                        | Limit                                                         |
| :-------------------------- | :------------------------------------------------------------ |
| job on a hosted runner      | 6 hours                                                       |
| job on a self-hosted runner | 5 days                                                        |
| whole run, with waiting     | 35 days                                                       |
| waiting for an approval     | 30 days                                                       |
| job in the queue            | 24 hours                                                      |
| jobs from a matrix          | 256 in a run                                                  |
| size of a workflow file     | 500 KB                                                        |
| jobs at the same time       | Free 20, Pro 40, Team 60, Enterprise 500 (macOS: 5, 5, 5, 50) |
| caches                      | 10 GB for each repository, 7 days without use                 |

A limit often looks like something else: jobs that "hang" are in the queue of the plan, and a matrix of 300 jobs is an error at the start.

## 4. Cost

Standard runners are free for public repositories. In private ones, each job is rounded up to a whole minute and has a price for its system. On 2026-12-26, the list has 0.006 USD for a minute on Linux with two cores, 0.002 on the small `ubuntu-slim`, 0.010 on Windows and 0.062 on macOS. Each plan includes an amount in dollars.

An example: ten jobs with 20 seconds each cost ten minutes, 0.06 USD. One job with the same work costs four minutes, 0.024 USD.

In this order, it usually helps:

1. stop runs of old commits in pull requests ([Module 10](10-deployments-and-concurrency.md#4-which-group-for-which-work));
2. a `timeout-minutes` for each job;
3. macOS only where it is needed, for example on `main`;
4. a cache for downloads ([Module 06](06-caches-and-artifacts.md#2-the-key-of-a-cache));
5. a short `retention-days`: artifacts cost for each hour in which they exist;
6. fewer, larger jobs.

A budget with a stop protects against surprises and can also stop a deployment. The metrics of an organization show the minutes and the failures for each workflow.

## 5. Housekeeping

A workflow that you do not need now can be **disabled**: its file and its history stay, and nothing starts. When you **delete** the file, the old runs stay visible until they are deleted or expire. Deleting a run also deletes its logs and artifacts.

Let Dependabot update the actions. Look for warnings about old versions in the summary of the runs; they come months before the end.

## 6. Then vs now

| Earlier | Now | Why it changed |
| :-- | :-- | :-- |
| `echo "::set-output name=x::1"`, announced as old on 2022-10-11 | `echo "x=1" >> "$GITHUB_OUTPUT"` | each program that wrote to the log could set an output |
| keys of the cloud as secrets | OpenID Connect, since 2021-10-27 | nothing is stored that can be stolen |
| copied workflow files | reusable workflows, since 2021-11-24 | one place for a correction |
| `upload-artifact@v3`, several jobs into one name | v4 and later, v3 stopped on 2025-01-30 | an artifact is fixed after the upload; use different names and `merge-multiple` |
| no proof of origin | attestations, since 2024-06-25 | a file can be checked by its users |
| repeated blocks | YAML anchors, since 2025-09-18 | less text in one file |
| `node16`, `node20` in actions | `node24` | the older versions of Node get no more corrections |
| `pull_request_target` with the file of the base branch | file of the default branch, announced on 2025-11-07; blocked in public repositories by default | old branches kept unsafe workflows |
| pinning by commit only | lock file for actions | it also covers the actions inside of actions |
| `sub` with names | `sub` with numbers in repositories that were created, renamed or transferred after 2026-07-15 | a free name can be taken by another person |

**Migration:** search for the old forms (`git grep -nE '::set-output|::save-state|artifact@v[123]|cache(/(restore|save))?@v[123]\b'`), change one workflow, look at a run, then change the others. The dangerous mix is upload v4 or later with download v3: the new artifact is not found.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Forty jobs that were faster and too expensive**

- **Naive assumption / failure mode:** splitting the tests into forty jobs costs the same, only in parallel.
- **Mechanism and observable signal:** each job installed everything for two minutes and tested for one. The time fell from 42 to 3 minutes, and the billed time grew from 42 to 120 minutes.
- **Production practice and trade-off:** find the number at which the setup is less than a third of the job, and make the setup faster first. The run is then not the fastest possible.

**Case 2: The button that hid an error**

- **Naive assumption / failure mode:** a second attempt is a normal answer to a red run.
- **Mechanism and observable signal:** a race in a test failed in one of twenty runs. After months, nobody read the logs, and a real failure was also restarted until it passed.
- **Production practice and trade-off:** note each test that passes only in the second attempt, and repair or remove it within a fixed time. It costs hours that nobody planned.

## Expert and Niche Boundary Cases

- **A second attempt has old rights — Trigger:** a colleague with fewer rights restarts a run of a person with more rights. **Observable signal:** the run has the rights of the first person, not of the colleague. **Blast radius:** a deployment that someone without rights could not start alone. **Decision/containment rule:** protect the deployment by the environment, whose approval is asked again. Proof: non-executable — the service stores the person of the first attempt.
- **A demo is not GitHub — Trigger:** a workflow is green in `act`. **Observable signal:** on GitHub it fails, or the other way round, because `act` does not know a key. **Blast radius:** trust in a local result for rights, groups or environments. **Decision/containment rule:** use `act` for steps and conditions, and a real branch for the rest. Proof: non-executable — `npm run demo:e2e` shows the logic of the jobs, which is the part that `act` can prove.

## Continuity

- **Previous module:** [Module 11: Runners and governance](11-runners-and-governance.md).
- **Next module:** none, this is the last one.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 12 of 12.
- **Owned here:** [github-actions · Module 12 §2 Finding the reason of a failure](#2-finding-the-reason-of-a-failure).

## Interview Drill

<details><summary>A workflow did not start. What do you check first?</summary>

The folder, the event and its filters, if it is switched off, and for a schedule the default branch. See [§2](#2-finding-the-reason-of-a-failure).

</details>

<details><summary>Why can more parallel jobs cost more?</summary>

Each has its own setup and is rounded up to a full minute. See [§1](#1-formal-definition).

</details>

<details><summary>What is the difference between disabling and deleting a workflow?</summary>

Disabling keeps the file and stops new runs; deleting removes the file and keeps old runs. See [§5](#5-housekeeping).

</details>

<details><summary>Which rights does a second attempt have?</summary>

Those of the person who started the first one. See [§2](#2-finding-the-reason-of-a-failure).

</details>

<details><summary>What replaced `::set-output`?</summary>

Writing into the file `GITHUB_OUTPUT`. See [§6](#6-then-vs-now).

</details>
