# Module 05: Multibranch projects and triggers

A multibranch project finds the branches of a repository by itself. Each branch with a `Jenkinsfile` gets its own job, with the pipeline of exactly this branch.

## 1. Formal definition

A multibranch project has a **branch source** and a rule which file marks a branch. A **scan** compares the branches of the repository with the jobs: it creates jobs for new ones and marks removed ones as orphans. A push starts a build in the job of its branch, when a webhook or the next scan tells Jenkins about it.

```mermaid
flowchart LR
    R["repository"] -->|"scan or webhook"| M["multibranch project"]
    M --> A["job main"]
    M --> B["job feature/price"]
    M --> P["job PR-17"]
```

An **organization folder** does the same one level higher: it finds repositories.

In such a job, `BRANCH_NAME` is set. For a pull request, `CHANGE_ID`, `CHANGE_TARGET` and `CHANGE_BRANCH` exist too. `checkout scm` gets the commit of this build. For a pull request that is not trusted, the Jenkinsfile comes from the target branch and the files from the pull request, see [§3](#3-pull-requests-from-strangers).

## 2. Webhooks before polling

| Trigger                   | Delay            | Load                         |
| :------------------------ | :--------------- | :--------------------------- |
| webhook of the Git server | seconds          | only when something happens  |
| `pollSCM('H/5 * * * *')`  | minutes          | each job asks all the time   |
| periodic scan             | minutes to a day | safety net for lost webhooks |

Use webhooks and a daily scan. A webhook can get lost while Jenkins restarts.

`H` in a schedule is a number computed from the name of the job. `H 2 * * *` starts all nightly jobs at different minutes between 2:00 and 2:59. With `0 2 * * *`, all of them start at once.

## 3. Pull requests from strangers

A pull request can change the `Jenkinsfile`, and with it everything that the build does. For pull requests from forks, the setting **trust** of the branch source decides which version runs. A pull request from a branch of the same repository always runs its own one, because its author can write there.

| Trust                    | Whose Jenkinsfile runs?                                |
| :----------------------- | :----------------------------------------------------- |
| nobody                   | always the one of the target branch                    |
| people with write access | their own one, for others the one of the target branch |
| everyone                 | the one of the pull request, dangerous                 |

Even with a trusted Jenkinsfile, the build scripts and tests of the pull request run. The setting does not hold back secrets or choose an agent. This is your task: give builds of foreign pull requests no secrets, and run them on agents for one build.

## 4. Other starts

```groovy
triggers { cron(env.BRANCH_NAME == 'main' ? 'H 3 * * 1-5' : '') }

build job: 'shop-e2e', parameters: [string(name: 'VERSION', value: version)], wait: true
```

A trigger or a parameter in the `Jenkinsfile` becomes valid only after a build has read the file. The first build of a new branch therefore asks for no parameters, and a changed schedule is valid after the next build. In a multibranch project, a schedule without the condition above would start each branch and pull request every night.

`build` starts another job. With `wait: true`, the calling build keeps its executor while it waits. If all executors wait for jobs that need an executor, nothing moves. Call it outside of an agent.

## 5. Clean up jobs

The settings for orphans say how long the jobs of deleted branches stay. Without them, an old project has thousands of jobs, and each start of the controller reads them.

```groovy
multibranchPipelineJob('shop') {
  branchSources { git { id('shop'); remote('https://git.example.com/shop.git') } }
  orphanedItemStrategy { discardOldItems { numToKeep(5) } }
}
```

The fixed `id` matters. Without it, a change of the project creates a new source, and all branches are built again.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: All builds at two o'clock**

- **Naive assumption / failure mode:** `0 2 * * *` is a clear schedule.
- **Mechanism and observable signal:** eighty jobs start in the same minute. The queue is long until four, and the Git server refuses connections.
- **Production practice and trade-off:** `H 2 * * *` spreads them. The exact minute is then a surprise, which only matters for jobs that depend on each other.

**Case 2: The helpful pull request**

- **Naive assumption / failure mode:** builds for pull requests of everybody are friendly.
- **Mechanism and observable signal:** somebody changes a test so that it sends the environment to a server. The build had a token for the registry.
- **Production practice and trade-off:** no secrets in builds of foreign pull requests, and agents without access to the internal network. A maintainer starts the full test after a look at the change.

## Expert and Niche Boundary Cases

- **Parameters of the first build — Trigger:** a new branch has a `Jenkinsfile` with parameters. **Observable signal:** the first build runs without a question, and `params.X` has the default value. **Blast radius:** a deployment to the default target, or to an empty one if there is no default. **Decision/containment rule:** give each parameter a safe default, and check values in the pipeline. Proof: non-executable — the parameters are saved by a real job after its first build; the live job `older` needs this first run for the same reason.
- **A branch with a slash — Trigger:** the branch is called `feature/price`. **Observable signal:** the URL contains `feature%252Fprice`, encoded twice. **Blast radius:** scripts that call the API get the answer 404. **Decision/containment rule:** encode the name twice, or read the URL of the job from the API. Proof: non-executable — it needs a real multibranch project; the live test of the project `shop` uses this address.

## Continuity

- **Previous module:** [Module 04: Agents, workspaces and files](04-agents-workspaces-and-files.md).
- **Next module:** [Module 06: Credentials and secrets](06-credentials-and-secrets.md) explains how a build gets its secrets.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 5 of 12.
- **Owned here:** [jenkins · Module 05 §3 Pull requests from strangers](#3-pull-requests-from-strangers).

## Interview Drill

<details><summary>What does a scan of a multibranch project do?</summary>

It compares branches with jobs, creates new ones and marks removed ones. See [§1](#1-formal-definition).

</details>

<details><summary>What does `H` mean in a schedule?</summary>

A fixed value computed from the job name that spreads the load. See [§2](#2-webhooks-before-polling).

</details>

<details><summary>Which Jenkinsfile should run for a pull request of a stranger?</summary>

The one of the target branch, and without secrets. See [§3](#3-pull-requests-from-strangers).

</details>

<details><summary>A job calls another job and both need an executor. What can happen?</summary>

All executors wait and nothing continues. Call it outside of an agent. See [§4](#4-other-starts).

</details>

<details><summary>Why does the first build of a branch not know its parameters?</summary>

Jenkins learns them only by running the file. See [§4](#4-other-starts).

</details>
