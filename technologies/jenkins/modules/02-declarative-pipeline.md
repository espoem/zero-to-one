# Module 02: The declarative pipeline

A `Jenkinsfile` in the repository describes the pipeline. So a change of the build is reviewed like a change of the code and belongs to the same commit.

## 1. Formal definition

A declarative pipeline is a tree with fixed sections. Jenkins checks the structure before the first step runs.

```groovy
pipeline {
  agent { label 'linux' }
  options { timeout(time: 10, unit: 'MINUTES') }
  environment { SHOP_ENV = 'test' }
  stages {
    stage('Test') {
      steps { sh './build.sh test' }
      post { always { junit 'reports/*.xml' } }
    }
  }
}
```

| Section                           | Meaning                                  |
| :-------------------------------- | :--------------------------------------- |
| `agent`                           | where it runs; required at the top       |
| `stages` → `stage` → `steps`      | the work; stages run one after the other |
| `environment`                     | variables for all steps below            |
| `options`                         | limits and behaviour                     |
| `parameters`, `triggers`, `tools` | input, start, installed tools            |
| `when`                            | condition of a stage                     |
| `post`                            | what happens afterwards                  |

The **scripted** form (`node { stage('x') { … } }`) is Groovy without this structure. It also runs in the sandbox and is saved after each step. Use the declarative form, and `script { … }` for the few lines that need more.

## 2. Steps

`sh` starts a shell on the agent. A code other than 0 fails the step and with it the stage. `returnStatus: true` changes this, and `returnStdout: true` returns the output but still fails. In a declarative pipeline, these lines stand in a `script` block:

```groovy
def version = sh(script: 'git describe --tags', returnStdout: true).trim()
def code = sh(script: './check.sh', returnStatus: true)
```

`returnStatus` never fails, so you have to look at the number.

A script runs with `-xe`: it stops at the first failing command. In a chain `a | b`, only the last command counts, unless the script uses bash with `pipefail`. For bash, begin the script with `#!/usr/bin/env bash` and write `set -eo pipefail`, because Jenkins leaves out `-xe` when a script names its own shell.

Keep the work in scripts of the project, such as `./build.sh test`. They run on every laptop, and the Jenkinsfile stays short.

## 3. Quotes

| Text             | Who replaces the variable?                        |
| :--------------- | :------------------------------------------------ |
| `'echo $NAME'`   | the shell on the agent                            |
| `"echo ${name}"` | Groovy on the controller, before the shell starts |

With double quotes, a value becomes part of the command. A branch with the name `x; rm -rf ~` would then run as code. The same way, a secret appears in the command line. Use single quotes, and pass values through the environment:

```groovy
withEnv(["NAME=${name}"]) { sh 'echo "$NAME"' }
```

## 4. After the work

`post` runs after the stage or the pipeline. The conditions in their fixed order: `always`, `changed`, `fixed`, `regression`, `aborted`, `failure`, `success`, `unstable`, `unsuccessful`, `cleanup`.

`cleanup` comes last and always. `fixed` and `regression` compare with the previous build. They fit messages well: one when it breaks, one when it works again, and none in between.

With `agent none` at the top, the `post` section of the pipeline has no agent. A `junit` or `sh` there fails, so put it into the `post` of the stage.

## 5. Options worth knowing

| Option | Effect |
| :-- | :-- |
| `timeout` | stops a build that hangs; with an agent at the top, the time in the queue does not count |
| `buildDiscarder(logRotator(numToKeepStr: '20'))` | deletes old builds, or the disk fills up |
| `disableConcurrentBuilds(abortPrevious: true)` | a new build of the branch stops the old one |
| `skipDefaultCheckout()` | no automatic checkout in the whole pipeline; in the `options` of a stage, only there |
| `timestamps()` | the time in each line of the log |
| `retry(2)` | repeats after a failure; hides unstable tests |

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The pipe that hid the failure**

- **Naive assumption / failure mode:** `sh "./test.sh | tee test.log"` fails when the tests fail.
- **Mechanism and observable signal:** the result of a pipe is the result of the last command, and `tee` always works. The stage is green with failed tests.
- **Production practice and trade-off:** write the log to a file, keep the exit code and print the file (`rc=0; ./test.sh > test.log 2>&1 || rc=$?; cat test.log; exit $rc`), or use bash with `set -eo pipefail`. The first form works in every shell.

**Case 2: The branch name that was a command**

- **Naive assumption / failure mode:** a branch name contains only harmless characters.
- **Mechanism and observable signal:** `sh "deploy ${env.BRANCH_NAME}"` with a branch that contains `;` or `$(…)` runs foreign code with the rights of the agent.
- **Production practice and trade-off:** single quotes, and the variable in quotes inside the script. The rule costs nothing and also protects secrets.

## Expert and Niche Boundary Cases

- **Two sections on one line — Trigger:** `when { … } steps { … }` stands on a single line. **Observable signal:** the controller refuses the file with `Expected a symbol` or `Unknown stage section`, although each section is right. **Blast radius:** the whole pipeline does not start. **Decision/containment rule:** one section per line, because Groovy reads the second word as a call on the result of the first. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"two sections on one line are read as a chain of calls"` asserts the exception that the simulated pipeline throws for the one-line form.
- **Report after a failure — Trigger:** a step with tests fails before the step that publishes the report. **Observable signal:** the build is red, and the page shows no failed test. **Blast radius:** everybody has to search the log. **Decision/containment rule:** `junit` belongs into `post { always { … } }` of the same stage. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"a failed test still publishes its report and stops the deployment"` asserts that the report is published and nothing is deployed.

## Continuity

- **Previous module:** [Module 01: Controller, agents and builds](01-controller-agents-and-builds.md).
- **Next module:** [Module 03: Conditions, parallel stages and matrix](03-conditions-parallel-and-matrix.md) decides which stages run, and which ones at the same time.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 2 of 12.
- **Owned here:** [jenkins · Module 02 §3 Quotes](#3-quotes).

## Interview Drill

<details><summary>What is the difference between declarative and scripted?</summary>

Declarative has a checked structure with fixed sections. Scripted is plain Groovy. See [§1](#1-formal-definition).

</details>

<details><summary>What does `sh "echo ${x}"` do differently from `sh 'echo $x'`?</summary>

Groovy puts the value into the command before the shell starts. That allows injection and shows secrets. See [§3](#3-quotes).

</details>

<details><summary>Which `post` condition fits a message "it works again"?</summary>

`fixed`. See [§4](#4-after-the-work).

</details>

<details><summary>Why does a failed test in a pipe not fail the stage?</summary>

Only the last command of a pipe counts. See [§2](#2-steps).

</details>

<details><summary>Which options does every pipeline need?</summary>

`timeout` and `buildDiscarder`. See [§5](#5-options-worth-knowing).

</details>
