# Module 03: Conditions, parallel stages and matrix

Not every stage belongs to every build, and independent stages do not have to wait for each other. Both make feedback faster, and both have traps.

## 1. Formal definition

A pipeline is a series of stages. A stage with `parallel` or `matrix` splits into branches and ends when all of them have ended. Its result is the worst result of the branches. The time is the time of the slowest one, if enough executors are free.

```mermaid
flowchart LR
    S["start"] --> T["Test"] --> P["Package"]
    S --> L["Lint"] --> P
    P --> D{"branch main?"}
    D -->|"yes"| E["Deploy"]
    D -->|"no"| X["end"]
```

## 2. Conditions

```groovy
stage('Deploy') {
  when {
    beforeAgent true
    branch 'main'
    not { changeRequest() }
  }
  agent { label 'linux' }
  steps { sh './deploy.sh' }
}
```

Several conditions together mean "and". `anyOf`, `allOf` and `not` build others. Frequent ones are `branch`, `tag`, `changeRequest`, `changeset`, `environment` and `expression`.

By default, Jenkins first takes the agent and then looks at the condition. `beforeAgent true` turns this around, so no agent is started for a skipped stage. The `options` of a stage come even earlier: with a `lock` there, use `beforeOptions true`, or each branch takes the lock before it skips the stage. `beforeInput true` does the same for a question to a person.

`branch` needs a multibranch project. In a simple job, the variable `BRANCH_NAME` does not exist, and the condition is never true.

## 3. Parallel stages

```groovy
stage('Check') {
  failFast true
  parallel {
    stage('Test') {
      agent { label 'linux' }
      steps { sh './build.sh test' }
    }
    stage('Lint') {
      agent { label 'linux' }
      steps { sh './build.sh lint' }
    }
  }
}
```

- `failFast true` stops the other branches after the first failure. This saves time and hides further errors.
- Without an own agent, all branches share one workspace. Two compilers then write into the same folder.
- Each branch with an own agent needs an executor. With one free executor, these branches run one after the other. Use `agent none` for the pipeline then, or the outer agent holds an executor while its branches wait for one.

## 4. Matrix

A matrix builds the branches from axes:

```groovy
stage('Test all') {
  matrix {
    axes {
      axis { name 'OS';  values 'linux', 'mac', 'windows' }
      axis { name 'JDK'; values '21', '25' }
    }
    excludes {
      exclude {
        axis { name 'OS';  values 'mac' }
        axis { name 'JDK'; values '21' }
      }
    }
    agent { label "${OS}" }
    stages {
      stage('Test') {
        steps {
          script { isUnix() ? sh('./build.sh test') : bat('build.cmd test') }
        }
      }
    }
  }
}
```

<!-- algorithm: MATRIX_CELLS lib=../examples/lib/matrix-cells.ts#matrixCells -->

```text
MATRIX_CELLS(axes, excludes)
1  cells = [empty cell]
2  for each axis A in axes
3      // invariant: cells holds each combination of the earlier axes once
4      next = []
5      for each cell c in cells
6          for each value v of A
7              append c with A = v to next
8      cells = next
9  return the cells c for which no exclude has all of its rules true for c
```

**Optimizations:** the excluded cells can be left out while the list grows, which saves memory when a rule only uses early axes; the price is more code, and with fewer than a hundred cells nobody notices. The number of cells is the product of the axes, so a third axis with four values makes a build four times as expensive. Test the full matrix at night and a few cells for each change.

Implementations: [TypeScript](../examples/lib/matrix-cells.ts), [Python](../examples/python/lib/matrix_cells.py), [Scala](../examples/scala/lib/MatrixCells.scala).

## 5. Failures on purpose

```groovy
catchError(buildResult: 'UNSTABLE', stageResult: 'FAILURE') { sh './slow-check.sh' }
warnError('The check of the links failed') { sh './links.sh' }
```

Both let the pipeline continue. The stage is marked, and the result of the build is worse than `SUCCESS`. Use them for checks that inform, and not for tests that must hold.

`skipStagesAfterUnstable()` in the options stops after an unstable stage, so a build with failed tests never deploys. Without it, `junit` marks the build as unstable, and the next stage runs as if nothing had happened.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The deployment of an unstable build**

- **Naive assumption / failure mode:** failed tests stop the pipeline.
- **Mechanism and observable signal:** the test program returned 0 and only wrote a report. `junit` set the result to `UNSTABLE`. The stage `Deploy` ran.
- **Production practice and trade-off:** let the test command fail, or set `skipStagesAfterUnstable()`. A build with one unstable test then blocks the release, so unstable tests need an owner.

**Case 2: Two branches in one folder**

- **Naive assumption / failure mode:** parallel stages are independent.
- **Mechanism and observable signal:** both used the workspace of the outer agent. One deleted `dist` while the other one packed it. The error appears once in twenty builds.
- **Production practice and trade-off:** an own agent for each branch, or an own folder with `ws` or `dir`. More checkouts take a little time.

## Expert and Niche Boundary Cases

- **An exclude with two axes — Trigger:** somebody wants to remove a system and a version and writes both into one `exclude`. **Observable signal:** only the combination of both is missing. **Blast radius:** the matrix is larger than planned, and unsupported cells fail. **Decision/containment rule:** one `exclude` for each independent rule. Proof: [`../examples/matrix-cells.test.ts`](../examples/matrix-cells.test.ts) › `"an exclude removes only cells that match all of its axes"` asserts that five of six cells stay.
- **A skipped stage — Trigger:** the condition of a stage is false. **Observable signal:** the stage is grey, and its steps and its `post` section do nothing. Its agent is still taken, unless `beforeAgent true` is set. **Blast radius:** a cleanup in this `post` section does not run either. **Decision/containment rule:** put a cleanup that must always run into the `post` section of the pipeline. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"a stage with a condition that is false does not run its steps"` asserts that only the other stage calls its shell.

## Continuity

- **Previous module:** [Module 02: The declarative pipeline](02-declarative-pipeline.md).
- **Next module:** [Module 04: Agents, workspaces and files](04-agents-workspaces-and-files.md) gives the stages machines and moves files between them.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 3 of 12.
- **Owned here:** [jenkins · Module 03 §2 Conditions](#2-conditions).

## Interview Drill

<details><summary>What does `beforeAgent true` save?</summary>

The start of an agent for a stage that is then skipped. See [§2](#2-conditions).

</details>

<details><summary>How do two conditions in `when` combine?</summary>

Both must be true. For "or", use `anyOf`. See [§2](#2-conditions).

</details>

<details><summary>A matrix has axes with 3, 2 and 4 values. How many cells does it have?</summary>

24 without excludes. See [§4](#4-matrix).

</details>

<details><summary>Tests failed, and the build still deployed. Why?</summary>

The result was only `UNSTABLE`, and stages continue then. See [§5](#5-failures-on-purpose).

</details>

<details><summary>When do parallel stages bring nothing?</summary>

When too few executors are free or one branch takes nearly all the time. See [§1](#1-formal-definition).

</details>
