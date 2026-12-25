# Module 09: Safe deployments

Two builds that deploy at the same time, or an old build that overtakes a new one, break production although each build is green. Locks, milestones and questions prevent this.

## 1. Formal definition

Builds have increasing numbers. A safe deployment needs two properties:

1. **Mutual exclusion:** at most one build changes an environment at a time.
2. **Order:** after build $n$ was deployed, no build $m < n$ is deployed.

A `lock` gives the first one, a `milestone` the second one. The first one alone is not enough: a waiting older build gets the lock after the newer one.

## 2. Lock

```groovy
lock(resource: 'deploy-production', inversePrecedence: true) {
  sh './deploy.sh'
}
```

The step comes from the plugin Lockable Resources. A resource with this name is created when needed. `inversePrecedence: true` gives the lock to the newest waiting build first.

With `label` and `quantity: 1`, a build takes one of several equal things, for example one of three test devices. The variable named in `variable` tells which one. Without `quantity`, it takes all of them.

The lock belongs to Jenkins. A person who deploys by hand or a second controller does not see it.

## 3. Lock and milestone

A `milestone` is a line that builds pass in order. When build 7 has passed it, all older builds that have not passed it yet are cancelled at once with the result `NOT_BUILT`, wherever they are. A milestone counts only in its own job.

<!-- algorithm: DEPLOY_GATE lib=../examples/lib/deploy-gate.ts#DeployGate -->

```text
DEPLOY_GATE(build)
1  wait until holder == none
2  // invariant: every deployed build is <= newest
3  if build <= newest
4      return cancelled
5  holder = build; newest = build
6  success = deploy(build)
7  holder = none
8  return success
```

**Optimizations:** giving the lock to the newest waiting build (`inversePrecedence`) lets all older ones be cancelled at once, instead of deploying each version in between; the price is that these versions never reach the environment and are not tested there.

The milestone must stand **inside** the lock. The step of the lab has a second one before the lock, so that older builds which still test do not come to the lock.

The [TypeScript class](../examples/lib/deploy-gate.ts) follows this procedure. A bounded model checks that deployments only go forward, and the version without the milestone fails this check.

## 4. A question to a person

```groovy
stage('Approve') {
  when {
    beforeOptions true
    branch 'main'
  }
  options { timeout(time: 1, unit: 'DAYS') }
  input {
    message 'Deploy to production?'
    submitter 'release-managers'
  }
  steps { echo 'approved' }
}
```

Four rules:

- Look at the condition first. By default, Jenkins asks the question before it reads `when`, so each branch would wait for an answer. `beforeInput true` changes this, and `beforeOptions true` also comes before the time limit.
- Ask without an agent. A build that waits on an agent blocks an executor for a day. So use `agent none` at the top.
- Always set a time limit, or old questions stay for months.
- `submitter` limits who may answer. Administrators can always do it.

A question is no replacement for a check. People click "yes" when they are asked ten times a day.

## 5. Going back

Deploy a version that already exists, instead of building an old commit again:

```groovy
pipeline {
  agent none
  parameters { string(name: 'VERSION', description: 'A released version, for example 1.4.2') }
  stages {
    stage('Deploy') {
      options { lock(resource: 'deploy-production') }
      agent { label 'linux' }
      steps { sh './deploy.sh "$VERSION"' }
    }
  }
}
```

This job has no milestone, because it goes back on purpose. It uses the same lock as the normal deployment, so the two never run at the same time. The lock in the `options` is taken before the agent, so a waiting build holds no executor. Let `deploy.sh` refuse a value that is no released version. And stop normal deployments that still wait, or the next one replaces the old version again.

Restarting a build from a stage (`Restart from Stage`) uses the same commit and needs `preserveStashes()` for its files. It is good after a network error and wrong as a way back.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The old version on Friday evening**

- **Naive assumption / failure mode:** the lock makes the deployment safe.
- **Mechanism and observable signal:** build 41 had a slow test and waited for the lock behind build 42. It got the lock afterwards and deployed the older version. Both builds are green.
- **Production practice and trade-off:** a milestone inside the lock. Build 41 then ends as `NOT_BUILT`, which must be explained to the team once.

**Case 2: The question that blocked everything**

- **Naive assumption / failure mode:** `input` waits without a cost.
- **Mechanism and observable signal:** the pipeline had `agent any` at the top. Three open questions held all three executors, and no build started.
- **Production practice and trade-off:** ask outside of an agent, with a time limit. The next stage then needs `stash` for its files.

## Expert and Niche Boundary Cases

- **A failed deployment and the older build — Trigger:** build 3 passed the milestone and failed while it deployed. **Observable signal:** build 2, which was still waiting, is cancelled too. **Blast radius:** the environment stays in a half state, and no older build repairs it. **Decision/containment rule:** correct forward with a new build, or use the job that goes back. Proof: [`../examples/deploy-gate.test.ts`](../examples/deploy-gate.test.ts) › `"a failed deployment also closes the way for older builds"` asserts that build 2 is cancelled and build 4 may enter.
- **Waiting at the lock — Trigger:** an older build waits while a newer one deploys. **Observable signal:** as soon as the newer one passes the milestone, the older one is cancelled and does not deploy. **Blast radius:** without the milestone, the old version would go live. **Decision/containment rule:** keep the milestone as the first step inside of the lock. Proof: [`../examples/deploy-gate.test.ts`](../examples/deploy-gate.test.ts) › `"an older build that waited for the lock is cancelled after a newer one"` asserts the cancellation and that only build 3 was deployed.

## Continuity

- **Previous module:** [Module 08: Groovy, saved programs and the sandbox](08-groovy-cps-and-the-sandbox.md).
- **Next module:** [Module 10: Configuration as code and plugins](10-configuration-as-code-and-plugins.md) describes the controller itself in files.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 9 of 12.
- **Owned here:** [jenkins · Module 09 §3 Lock and milestone](#3-lock-and-milestone).

## Interview Drill

<details><summary>Why is a lock alone not enough for a deployment?</summary>

An older build can get it after a newer one and deploy the older version. See [§1](#1-formal-definition).

</details>

<details><summary>What result has a build that a milestone stopped?</summary>

`NOT_BUILT`. See [§3](#3-lock-and-milestone).

</details>

<details><summary>Where must the milestone stand?</summary>

Inside the lock, as the first step. See [§3](#3-lock-and-milestone).

</details>

<details><summary>Why should `input` not run on an agent?</summary>

It holds an executor while it waits. See [§4](#4-a-question-to-a-person).

</details>

<details><summary>How do you go back to an old version?</summary>

Deploy the existing version with a job that uses the same lock, and do not build the old commit again. See [§5](#5-going-back).

</details>
