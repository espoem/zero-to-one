# Jenkins: interview question bank

60 original questions for technical interviews, five for each module. 8 of them are hands-on tasks with a runnable check in `examples`. Answer first, then open the answer.

### Q-JENKINS-001 · Controller, agents and builds · difficulty 1 · single

What does an executor represent?

- A) A person who may start builds
- B) A slot on an agent that runs one build at a time
- C) One stage of a pipeline
- D) A process that plans the queue

<details><summary>Answer</summary>

**B.** The number of executors limits how many builds an agent runs at once.

- Why not A: That is a user with the permission to build.
- Why not C: A stage may need an executor, but it is none.
- Why not D: The controller plans.
- Ref: [modules/01-controller-agents-and-builds.md](../modules/01-controller-agents-and-builds.md#1-formal-definition), https://www.jenkins.io/doc/book/scaling/

</details>

### Q-JENKINS-002 · Controller, agents and builds · difficulty 2 · single

Why should the built-in node have 0 executors?

- A) It makes the builds repeatable
- B) Pipelines cannot start without it
- C) A build there runs as the Jenkins user and can read the keys and secrets
- D) The controller has no shell

<details><summary>Answer</summary>

**C.** Files such as `credentials.xml` and `secrets/` belong to the user that runs Jenkins.

- Why not A: Repeatability depends on the agent and its tools.
- Why not B: They run on other agents.
- Why not D: It has one, and this is the problem.
- Ref: [modules/01-controller-agents-and-builds.md](../modules/01-controller-agents-and-builds.md#3-do-not-build-on-the-controller), https://www.jenkins.io/doc/book/scaling/

</details>

### Q-JENKINS-003 · Controller, agents and builds · difficulty 2 · scenario

The tests of a build failed and set `UNSTABLE`. A later step sets `currentBuild.result = "SUCCESS"`. What is the result?

- A) `UNSTABLE`
- B) `SUCCESS`
- C) `FAILURE`
- D) `NOT_BUILT`

<details><summary>Answer</summary>

**A.** Jenkins keeps the worse one of the old and the new value.

- Why not B: A result can only become worse.
- Why not C: No step failed.
- Why not D: The build ran.
- Ref: [modules/01-controller-agents-and-builds.md](../modules/01-controller-agents-and-builds.md#1-formal-definition), https://www.jenkins.io/doc/book/scaling/

</details>

### Q-JENKINS-004 · Controller, agents and builds · difficulty 3 · scenario

An agent stands in a network that allows only outgoing HTTPS. How do you connect it?

- A) As an inbound agent over the fixed TCP port
- B) Over SSH from the controller
- C) With a shared `JENKINS_HOME`
- D) As an inbound agent over WebSocket

<details><summary>Answer</summary>

**D.** With WebSocket, the agent opens the connection to the normal HTTPS address.

- Why not A: The port is not HTTPS and is blocked.
- Why not B: This needs an incoming connection.
- Why not C: Only one controller may use this folder.
- Ref: [modules/01-controller-agents-and-builds.md](../modules/01-controller-agents-and-builds.md#4-how-an-agent-connects), https://www.jenkins.io/doc/book/scaling/

</details>

### Q-JENKINS-005 · Controller, agents and builds · difficulty 2 · multi

Which two statements about `JENKINS_HOME` are true?

- A) Two active controllers can share it
- B) It contains the history of the builds as files
- C) A slow disk makes the whole controller slow
- D) It only caches data from a database

<details><summary>Answer</summary>

**B,C.** All data are files in this folder.

- Why not A: The open source version has no second active controller.
- Why not D: There is no database.
- Ref: [modules/01-controller-agents-and-builds.md](../modules/01-controller-agents-and-builds.md#2-where-everything-is-stored), https://www.jenkins.io/doc/book/scaling/

</details>

### Q-JENKINS-006 · The declarative pipeline · difficulty 1 · single

Which section says what happens after a stage, whatever its result is?

- A) `post`
- B) `when`
- C) `options`
- D) `environment`

<details><summary>Answer</summary>

**A.** `post` has conditions such as `always` and `failure`.

- Why not B: It decides before the stage.
- Why not C: It holds limits and behaviour.
- Why not D: It sets variables.
- Ref: [modules/02-declarative-pipeline.md](../modules/02-declarative-pipeline.md#1-formal-definition), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-007 · The declarative pipeline · difficulty 2 · single

A branch name comes from outside. Which call is safe?

- A) `sh "./deploy.sh '${env.BRANCH_NAME}'"`
- B) `sh './deploy.sh $BRANCH_NAME'`
- C) `sh "./deploy.sh ${env.BRANCH_NAME}"`
- D) `sh './deploy.sh "$BRANCH_NAME"'`

<details><summary>Answer</summary>

**D.** With single quotes, the shell reads the value from the environment and does not run it.

- Why not A: A quote in the name ends the text.
- Why not B: Without quotes, the shell splits the value and expands patterns.
- Why not C: Groovy puts the name into the command, and the shell may run parts of it.
- Ref: [modules/02-declarative-pipeline.md](../modules/02-declarative-pipeline.md#3-quotes), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-008 · The declarative pipeline · difficulty 2 · scenario

`sh "./test.sh | tee test.log"` is green although the tests fail. Why?

- A) Double quotes hide the code
- B) `tee` changes the code to 0 on purpose
- C) The result of a pipe is the result of its last command
- D) `sh` ignores codes above 1

<details><summary>Answer</summary>

**C.** Write to a file first, or use bash with `set -eo pipefail`.

- Why not A: Quotes do not change it.
- Why not B: It only reports that it could write itself.
- Why not D: Each code other than 0 fails.
- Ref: [modules/02-declarative-pipeline.md](../modules/02-declarative-pipeline.md#2-steps), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-009 · The declarative pipeline · difficulty 2 · hands-on

Write a pipeline with a stage whose first step fails and whose second step must not run. Add `success`, `failure` and `cleanup` to the `post` section of the pipeline, and print a word in each. Which words appear?

- A) Those of `failure` and `cleanup`
- B) None, because the stage stopped
- C) Only the one of `failure`
- D) Those of all three

<details><summary>Answer</summary>

**A.** `cleanup` comes last and does not depend on the result.

- Why not B: `post` also runs after a failure.
- Why not C: `cleanup` runs always.
- Why not D: `success` does not match.
- Ref: [modules/02-declarative-pipeline.md](../modules/02-declarative-pipeline.md#4-after-the-work), https://www.jenkins.io/doc/book/pipeline/syntax/
- Verification: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"the cleanup section runs after a failed step"`

</details>

### Q-JENKINS-010 · The declarative pipeline · difficulty 3 · scenario

A pipeline has `agent { label 'big' }` at the top and a global `timeout` of 10 minutes. No agent `big` is online. What happens?

- A) It ends after 10 minutes
- B) It fails at once
- C) It runs on another agent
- D) The build waits without a limit

<details><summary>Answer</summary>

**D.** With an agent in a stage, the timeout of this stage includes the waiting time.

- Why not A: The time starts only after the agent was found.
- Why not B: Jenkins waits for a matching agent.
- Why not C: The label must match.
- Ref: [modules/02-declarative-pipeline.md](../modules/02-declarative-pipeline.md#5-options-worth-knowing), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-011 · Conditions, parallel stages and matrix · difficulty 1 · single

Two conditions stand directly in `when`. When does the stage run?

- A) Always, with a warning
- B) When both are true
- C) When the first one is true
- D) When one is true

<details><summary>Answer</summary>

**B.** Without another word, the conditions are combined with "and".

- Why not A: A false condition skips the stage.
- Why not C: The order does not matter.
- Why not D: This needs `anyOf`.
- Ref: [modules/03-conditions-parallel-and-matrix.md](../modules/03-conditions-parallel-and-matrix.md#2-conditions), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-012 · Conditions, parallel stages and matrix · difficulty 2 · hands-on

A matrix has the systems `linux`, `mac`, `windows` and the versions `21`, `25`. Exclude only the pair `mac` and `21`. How many cells remain?

- A) 5
- B) 4
- C) 6
- D) 3

<details><summary>Answer</summary>

**A.** 3 × 2 = 6 cells, minus one.

- Why not B: Only one of the two cells with `mac` is removed.
- Why not C: One pair is removed.
- Why not D: An exclude removes only cells that match all of its axes.
- Ref: [modules/03-conditions-parallel-and-matrix.md](../modules/03-conditions-parallel-and-matrix.md#4-matrix), https://www.jenkins.io/doc/book/pipeline/syntax/
- Verification: [`../examples/matrix-cells.test.ts`](../examples/matrix-cells.test.ts) › `"an exclude removes only cells that match all of its axes"`

</details>

### Q-JENKINS-013 · Conditions, parallel stages and matrix · difficulty 2 · scenario

The test program returns 0 and writes a report with failures. `junit` reads it. The next stage deploys. What prevents this?

- A) `catchError` around `junit`
- B) `beforeAgent true`
- C) `failFast true`
- D) `skipStagesAfterUnstable()` in the options

<details><summary>Answer</summary>

**D.** `junit` sets `UNSTABLE`, and stages continue after that by default.

- Why not A: It lets even more continue.
- Why not B: It changes only when an agent is taken.
- Why not C: It concerns parallel branches.
- Ref: [modules/03-conditions-parallel-and-matrix.md](../modules/03-conditions-parallel-and-matrix.md#5-failures-on-purpose), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-014 · Conditions, parallel stages and matrix · difficulty 2 · hands-on

Write two stages: one runs only on `main`, one on every other branch. Run the pipeline for `feature/price`. What do the steps of the first stage do?

- A) They wait for the branch `main`
- B) Nothing, because the stage is skipped
- C) They fail
- D) They run and are marked as unstable

<details><summary>Answer</summary>

**B.** A false condition skips the stage together with its `post` section.

- Why not A: Jenkins does not wait.
- Why not C: A false condition is no error.
- Why not D: A skipped stage has no steps that run.
- Ref: [modules/03-conditions-parallel-and-matrix.md](../modules/03-conditions-parallel-and-matrix.md#2-conditions), https://www.jenkins.io/doc/book/pipeline/syntax/
- Verification: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"a stage with a condition that is false does not run its steps"`

</details>

### Q-JENKINS-015 · Conditions, parallel stages and matrix · difficulty 3 · scenario

Two parallel stages have no own agent. Sometimes a file is missing. What is the likely reason?

- A) `failFast` is missing
- B) The stash was deleted
- C) Both work in the same workspace
- D) They run on different agents

<details><summary>Answer</summary>

**C.** One stage deletes or changes the files of the other one.

- Why not A: It only stops the others after a failure.
- Why not B: No stash is needed inside one workspace.
- Why not D: Without an own agent, both use the outer one.
- Ref: [modules/03-conditions-parallel-and-matrix.md](../modules/03-conditions-parallel-and-matrix.md#3-parallel-stages), https://www.jenkins.io/doc/book/pipeline/syntax/

</details>

### Q-JENKINS-016 · Agents, workspaces and files · difficulty 1 · single

Which step passes a small folder to another agent in the same build?

- A) `archiveArtifacts`
- B) `stash` and `unstash`
- C) `junit`
- D) `dir`

<details><summary>Answer</summary>

**B.** A stash lives until the end of the build.

- Why not A: It stores results after the build and does not put them into another workspace.
- Why not C: It reads test reports.
- Why not D: It changes the folder on the same agent.
- Ref: [modules/04-agents-workspaces-and-files.md](../modules/04-agents-workspaces-and-files.md#2-files-between-stages), https://www.jenkins.io/doc/book/pipeline/docker/

</details>

### Q-JENKINS-017 · Agents, workspaces and files · difficulty 2 · scenario

`Deploy` runs without `unstash` and finds a `dist` folder. The deployed version is old. Why?

- A) The stash was too large
- B) The label was wrong
- C) The workspace still had the files of an earlier build
- D) `archiveArtifacts` restored it

<details><summary>Answer</summary>

**C.** A workspace is a cache. Name the files that move between stages.

- Why not A: No stash was used here.
- Why not B: A wrong label makes the build wait.
- Why not D: It never writes into a workspace.
- Ref: [modules/04-agents-workspaces-and-files.md](../modules/04-agents-workspaces-and-files.md#1-formal-definition), https://www.jenkins.io/doc/book/pipeline/docker/

</details>

### Q-JENKINS-018 · Agents, workspaces and files · difficulty 3 · multi

Which two statements about the Docker socket on an agent are true?

- A) A build with access can become root on the host
- B) It is safe when the image is small
- C) Only the controller can use it
- D) Agents with it should be separate from the others

<details><summary>Answer</summary>

**A,D.** Who controls the daemon can start a container with the disk of the host.

- Why not B: The size does not matter.
- Why not C: Each build on this agent can.
- Ref: [modules/04-agents-workspaces-and-files.md](../modules/04-agents-workspaces-and-files.md#3-containers-for-tools), https://www.jenkins.io/doc/book/pipeline/docker/

</details>

### Q-JENKINS-019 · Agents, workspaces and files · difficulty 2 · hands-on

Run the pipeline of the shop for a feature branch without a server. Which part does not happen?

- A) The archive of the files
- B) The deployment with its lock
- C) The package
- D) The tests

<details><summary>Answer</summary>

**B.** Only the last stage has a condition for `main`.

- Why not A: It belongs to the stage of the package.
- Why not C: It is built for each branch.
- Why not D: They run for each branch.
- Ref: [modules/04-agents-workspaces-and-files.md](../modules/04-agents-workspaces-and-files.md#2-files-between-stages), https://www.jenkins.io/doc/book/pipeline/docker/
- Verification: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"a feature branch checks and packages but does not deploy"`

</details>

### Q-JENKINS-020 · Agents, workspaces and files · difficulty 3 · scenario

Six parallel stages each need 2 GB of installed packages. A stash makes the controller slow. What is better?

- A) `archiveArtifacts` instead of `stash`
- B) One executor for the controller
- C) A larger heap for the controller
- D) A cache near the agents, and each stage installs from it

<details><summary>Answer</summary>

**D.** A stash is packed, sent to the controller, stored and sent again.

- Why not A: These files also go through the controller.
- Why not B: Builds there are a risk and do not help.
- Why not C: The data still go through its disk and network.
- Ref: [modules/04-agents-workspaces-and-files.md](../modules/04-agents-workspaces-and-files.md#2-files-between-stages), https://www.jenkins.io/doc/book/pipeline/docker/

</details>

### Q-JENKINS-021 · Multibranch projects and triggers · difficulty 1 · single

What marks a branch as a part of a multibranch project?

- A) A `Jenkinsfile` in the branch
- B) A tag on its last commit
- C) The label of the branch
- D) A job that was created by hand

<details><summary>Answer</summary>

**A.** The scan looks for this file in each branch.

- Why not B: Tags are found separately.
- Why not C: Branches have no labels.
- Why not D: The project creates the jobs itself.
- Ref: [modules/05-multibranch-and-triggers.md](../modules/05-multibranch-and-triggers.md#1-formal-definition), https://www.jenkins.io/doc/book/pipeline/multibranch/

</details>

### Q-JENKINS-022 · Multibranch projects and triggers · difficulty 2 · single

What does `H` in `H 2 * * *` do?

- A) It means half an hour
- B) It means each hour
- C) It picks a fixed minute from the name of the job
- D) It picks a new random minute each day

<details><summary>Answer</summary>

**C.** Many jobs with `H` spread over the hour.

- Why not A: It is a hash.
- Why not B: The hour is the second field.
- Why not D: The value stays the same.
- Ref: [modules/05-multibranch-and-triggers.md](../modules/05-multibranch-and-triggers.md#2-webhooks-before-polling), https://www.jenkins.io/doc/book/pipeline/multibranch/

</details>

### Q-JENKINS-023 · Multibranch projects and triggers · difficulty 3 · scenario

Strangers can open pull requests. Which setting is right?

- A) Run the Jenkinsfile of the target branch and give no secrets
- B) Run them on the agent for production
- C) Give secrets only as files
- D) Run their Jenkinsfile, because the log is masked

<details><summary>Answer</summary>

**A.** The scripts of the pull request run in any case, so there must be nothing to steal.

- Why not B: This agent has the most rights.
- Why not C: The build can read files too.
- Why not D: Masking does not stop a build that sends the value away.
- Ref: [modules/05-multibranch-and-triggers.md](../modules/05-multibranch-and-triggers.md#3-pull-requests-from-strangers), https://www.jenkins.io/doc/book/pipeline/multibranch/

</details>

### Q-JENKINS-024 · Multibranch projects and triggers · difficulty 2 · scenario

You changed the `cron` line in the Jenkinsfile. When does the new time apply?

- A) After a restart of the controller
- B) At once after the push
- C) Never, triggers belong only in the interface
- D) After a build has run with this file

<details><summary>Answer</summary>

**D.** Triggers and parameters are saved in the job when a build reads them.

- Why not A: A restart does not read the branch.
- Why not B: Jenkins must first read the file in a build.
- Why not C: The pipeline can define them.
- Ref: [modules/05-multibranch-and-triggers.md](../modules/05-multibranch-and-triggers.md#4-other-starts), https://www.jenkins.io/doc/book/pipeline/multibranch/

</details>

### Q-JENKINS-025 · Multibranch projects and triggers · difficulty 3 · scenario

All executors run jobs that call another job with `wait: true` inside a `node`. The queue does not move. What is the solution?

- A) Set a higher priority for the calling job
- B) Call the other job outside of an agent
- C) Add `retry`
- D) Use `H` in the schedule

<details><summary>Answer</summary>

**B.** The calling job then holds no executor while it waits.

- Why not A: It already has the executor.
- Why not C: A repeat waits again.
- Why not D: It changes the start and not the waiting.
- Ref: [modules/05-multibranch-and-triggers.md](../modules/05-multibranch-and-triggers.md#4-other-starts), https://www.jenkins.io/doc/book/pipeline/multibranch/

</details>

### Q-JENKINS-026 · Credentials and secrets · difficulty 1 · single

Where does the secret of a `withCredentials` block exist?

- A) In the Jenkinsfile
- B) In all later stages
- C) In variables inside the block
- D) In the archive of the build

<details><summary>Answer</summary>

**C.** Keep the block as small as possible.

- Why not A: The file has only the id.
- Why not B: The variables end with the block.
- Why not D: Unless a step writes it there.
- Ref: [modules/06-credentials-and-secrets.md](../modules/06-credentials-and-secrets.md#2-use-a-secret), https://www.jenkins.io/doc/book/using/using-credentials/

</details>

### Q-JENKINS-027 · Credentials and secrets · difficulty 2 · scenario

The log shows `****` for a token. A colleague says that nobody can read it now. What is right?

- A) Whoever may change the pipeline can still print or send another form
- B) It is right for administrators only
- C) It is right when single quotes are used
- D) It is right, the value is encrypted in the log

<details><summary>Answer</summary>

**A.** Masking protects against accidents and not against intention.

- Why not B: The log is the same for all.
- Why not C: Quotes prevent other mistakes.
- Why not D: It is only replaced by text.
- Ref: [modules/06-credentials-and-secrets.md](../modules/06-credentials-and-secrets.md#3-what-masking-does), https://www.jenkins.io/doc/book/using/using-credentials/

</details>

### Q-JENKINS-028 · Credentials and secrets · difficulty 2 · single

Which place fits a token that only one team needs?

- A) The `environment` section as text
- B) The credentials of its folder
- C) A parameter with a default value
- D) The global store with the scope `GLOBAL`

<details><summary>Answer</summary>

**B.** Only jobs inside the folder can use them.

- Why not A: It would be in Git.
- Why not C: It would be readable.
- Why not D: Each job could use it.
- Ref: [modules/06-credentials-and-secrets.md](../modules/06-credentials-and-secrets.md#1-formal-definition), https://www.jenkins.io/doc/book/using/using-credentials/

</details>

### Q-JENKINS-029 · Credentials and secrets · difficulty 2 · scenario

A token was printed in a public log. What comes first?

- A) Delete the build
- B) Change the id of the credential
- C) Make the token invalid and create a new one
- D) Restart the controller

<details><summary>Answer</summary>

**C.** The secret is dangerous as long as the other system accepts it.

- Why not A: Others may have copied the log already.
- Why not B: The value is the same.
- Why not D: The token stays valid.
- Ref: [modules/06-credentials-and-secrets.md](../modules/06-credentials-and-secrets.md#5-after-a-leak), https://www.jenkins.io/doc/book/using/using-credentials/

</details>

### Q-JENKINS-030 · Credentials and secrets · difficulty 3 · hands-on

Run the pipeline of the shop for `main` without a server and list the steps of the deployment. When does the token appear?

- A) In every stage
- B) Before the first milestone
- C) Between the lock and the second milestone
- D) After the lock and the second milestone

<details><summary>Answer</summary>

**D.** The order is milestone, lock, milestone, credentials.

- Why not A: Only the deployment uses it.
- Why not B: This would keep it available while the build waits.
- Why not C: The build could still be cancelled there.
- Ref: [modules/06-credentials-and-secrets.md](../modules/06-credentials-and-secrets.md#2-use-a-secret), https://www.jenkins.io/doc/book/using/using-credentials/
- Verification: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"the main branch deploys inside a lock with a milestone on both sides"`

</details>

### Q-JENKINS-031 · Shared libraries and tests · difficulty 1 · single

`vars/deployShop.groovy` contains a method `call`. How does a pipeline use it?

- A) With `load "deployShop"`
- B) As the step `deployShop`
- C) With `sh "deployShop"`
- D) As `new deployShop()`

<details><summary>Answer</summary>

**B.** The name of the file is the name of the step.

- Why not A: `load` reads a file from the workspace.
- Why not C: It is no program on the agent.
- Why not D: Classes belong in `src`.
- Ref: [modules/07-shared-libraries-and-tests.md](../modules/07-shared-libraries-and-tests.md#1-formal-definition), https://www.jenkins.io/doc/book/pipeline/shared-libraries/

</details>

### Q-JENKINS-032 · Shared libraries and tests · difficulty 3 · scenario

Thirty people can push to a global trusted library. What does this mean?

- A) Only administrators can use the library
- B) Each of them can only change steps in the sandbox
- C) The library cannot use credentials
- D) Each of them can run any code on the controller

<details><summary>Answer</summary>

**D.** Protect the branch and forbid other versions, or make the library untrusted.

- Why not A: Each pipeline can use it.
- Why not B: A trusted library runs without it.
- Why not C: It can use all of them.
- Ref: [modules/07-shared-libraries-and-tests.md](../modules/07-shared-libraries-and-tests.md#3-trust), https://www.jenkins.io/doc/book/pipeline/shared-libraries/

</details>

### Q-JENKINS-033 · Shared libraries and tests · difficulty 2 · scenario

A change in the library broke forty projects within a minute. Which change prevents this?

- A) A longer quiet period
- B) Every project copies the library
- C) Projects use a version branch, and it moves only after a trial
- D) The library becomes trusted

<details><summary>Answer</summary>

**C.** A version decides when a change arrives.

- Why not A: It only delays the builds.
- Why not B: Then a correction has to happen forty times.
- Why not D: This changes rights and not versions.
- Ref: [modules/07-shared-libraries-and-tests.md](../modules/07-shared-libraries-and-tests.md#4-versions), https://www.jenkins.io/doc/book/pipeline/shared-libraries/

</details>

### Q-JENKINS-034 · Shared libraries and tests · difficulty 2 · hands-on

Call the step `deployShop` with `environment: "prod"` in a test. What should the test see?

- A) An exception with a clear message, and no lock
- B) A green build without a deployment
- C) A deployment to a new environment `prod`
- D) A lock with the name `deploy-prod`

<details><summary>Answer</summary>

**A.** The class checks its arguments before the first step with an effect.

- Why not B: A silent error is hard to find.
- Why not C: A typing error would create an environment.
- Why not D: The check must come first.
- Ref: [modules/07-shared-libraries-and-tests.md](../modules/07-shared-libraries-and-tests.md#2-a-step), https://www.jenkins.io/doc/book/pipeline/shared-libraries/
- Verification: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"the library refuses an unknown environment before it takes the lock"`

</details>

### Q-JENKINS-035 · Shared libraries and tests · difficulty 3 · multi

Which two problems does a simulated pipeline not find?

- A) A wrong condition for a branch
- B) A method that the sandbox refuses
- C) A step in the wrong order
- D) An object that cannot be saved over a step

<details><summary>Answer</summary>

**B,D.** Both need a real controller.

- Why not A: The simulation evaluates `when`.
- Why not C: The recorded steps show it.
- Ref: [modules/07-shared-libraries-and-tests.md](../modules/07-shared-libraries-and-tests.md#5-tests-without-a-server), https://www.jenkins.io/doc/book/pipeline/shared-libraries/

</details>

### Q-JENKINS-036 · Groovy, saved programs and the sandbox · difficulty 1 · single

Why does Jenkins translate Groovy into another form?

- A) To save the program at steps and continue after a restart
- B) To hide secrets
- C) To make it faster
- D) To run it on the agent

<details><summary>Answer</summary>

**A.** Each step gets the rest of the program as a value.

- Why not B: This is done by the credentials plugin.
- Why not C: It becomes slower.
- Why not D: It runs on the controller.
- Ref: [modules/08-groovy-cps-and-the-sandbox.md](../modules/08-groovy-cps-and-the-sandbox.md#1-formal-definition), https://www.jenkins.io/doc/book/pipeline/cps-method-mismatches/

</details>

### Q-JENKINS-037 · Groovy, saved programs and the sandbox · difficulty 2 · scenario

`def m = (text =~ /v(.)/)` stands before a `sh` step. The build fails with `NotSerializableException`. What helps?

- A) Add `retry(3)`
- B) Put `sh` into the `@NonCPS` method
- C) Read the group in a `@NonCPS` method and keep only the text
- D) Approve the signature in the sandbox

<details><summary>Answer</summary>

**C.** A `Matcher` cannot be saved, and text can.

- Why not A: It fails each time.
- Why not B: Such a method must not call a step.
- Why not D: The sandbox is not the reason.
- Ref: [modules/08-groovy-cps-and-the-sandbox.md](../modules/08-groovy-cps-and-the-sandbox.md#2-what-is-saved), https://www.jenkins.io/doc/book/pipeline/cps-method-mismatches/

</details>

### Q-JENKINS-038 · Groovy, saved programs and the sandbox · difficulty 3 · scenario

The controller is slow. A pipeline reads a JSON file of 200 MB with `readFile`. What do you change?

- A) Add executors to the controller
- B) Use `stash` for the file
- C) Use `jq` on the agent and return only the small result
- D) Move the code into a `@NonCPS` method

<details><summary>Answer</summary>

**C.** Groovy runs on the controller that all builds share.

- Why not A: This adds load and a risk.
- Why not B: It goes through the controller too.
- Why not D: It is faster, but the file still fills the memory of the controller.
- Ref: [modules/08-groovy-cps-and-the-sandbox.md](../modules/08-groovy-cps-and-the-sandbox.md#3-light-groovy), https://www.jenkins.io/doc/book/pipeline/cps-method-mismatches/

</details>

### Q-JENKINS-039 · Groovy, saved programs and the sandbox · difficulty 2 · single

A pipeline fails with `Scripts not permitted to use staticMethod jenkins.model.Jenkins get`. What is the right answer?

- A) Refuse the approval and offer a small step in a trusted library
- B) Turn off the sandbox for this job
- C) Restart the controller
- D) Approve it, because the sandbox is only a warning

<details><summary>Answer</summary>

**A.** This object gives access to all jobs and secrets.

- Why not B: The script then needs an approval for each change.
- Why not C: The rule stays.
- Why not D: It would open the controller for all pipelines.
- Ref: [modules/08-groovy-cps-and-the-sandbox.md](../modules/08-groovy-cps-and-the-sandbox.md#4-the-sandbox), https://www.jenkins.io/doc/book/pipeline/cps-method-mismatches/

</details>

### Q-JENKINS-040 · Groovy, saved programs and the sandbox · difficulty 3 · scenario

Which setting for durability fits a pipeline that changes production?

- A) `PERFORMANCE_OPTIMIZED` with `retry`
- B) None, because the agent stores the state
- C) `PERFORMANCE_OPTIMIZED`
- D) `MAX_SURVIVABILITY`

<details><summary>Answer</summary>

**D.** It writes at each step, and the slower speed does not matter here.

- Why not A: A lost program cannot repeat.
- Why not B: The state is on the controller.
- Why not C: It can lose its state after a crash.
- Ref: [modules/08-groovy-cps-and-the-sandbox.md](../modules/08-groovy-cps-and-the-sandbox.md#5-durability), https://www.jenkins.io/doc/book/pipeline/cps-method-mismatches/

</details>

### Q-JENKINS-041 · Safe deployments · difficulty 2 · single

What does a lock alone not guarantee?

- A) That the lock is given back after a failure
- B) That an older build does not deploy after a newer one
- C) That other jobs with the same name wait
- D) That only one build deploys at a time

<details><summary>Answer</summary>

**B.** A milestone adds the order.

- Why not A: The block gives it back.
- Why not C: They do.
- Why not D: This is exactly its task.
- Ref: [modules/09-safe-deployments.md](../modules/09-safe-deployments.md#1-formal-definition), https://www.jenkins.io/doc/pipeline/steps/pipeline-milestone-step/

</details>

### Q-JENKINS-042 · Safe deployments · difficulty 2 · hands-on

Model the gate with a lock and a milestone. Build 3 enters, build 2 waits, and build 3 finishes. What happens with build 2?

- A) It waits for build 4
- B) It is cancelled
- C) It deploys as the next one
- D) It starts build 3 again

<details><summary>Answer</summary>

**B.** The newest number that entered is 3, and 2 is older.

- Why not A: It does not wait for others.
- Why not C: This is the error of a lock without a milestone.
- Why not D: A gate starts no builds.
- Ref: [modules/09-safe-deployments.md](../modules/09-safe-deployments.md#3-lock-and-milestone), https://www.jenkins.io/doc/pipeline/steps/pipeline-milestone-step/
- Verification: [`../examples/deploy-gate.test.ts`](../examples/deploy-gate.test.ts) › `"an older build that waited for the lock is cancelled after a newer one"`

</details>

### Q-JENKINS-043 · Safe deployments · difficulty 3 · hands-on

In the same model, build 3 enters and its deployment fails. Which build may enter next?

- A) Build 2
- B) None until a restart
- C) Build 4
- D) Build 3 again

<details><summary>Answer</summary>

**C.** The milestone counts who entered and not who succeeded.

- Why not A: The milestone was passed by build 3.
- Why not B: Newer builds may enter.
- Why not D: The same number does not enter twice.
- Ref: [modules/09-safe-deployments.md](../modules/09-safe-deployments.md#3-lock-and-milestone), https://www.jenkins.io/doc/pipeline/steps/pipeline-milestone-step/
- Verification: [`../examples/deploy-gate.test.ts`](../examples/deploy-gate.test.ts) › `"a failed deployment also closes the way for older builds"`

</details>

### Q-JENKINS-044 · Safe deployments · difficulty 2 · scenario

Three builds wait for an `input`, and no other build starts. What is wrong?

- A) `submitter` is missing
- B) The milestone is outside of the lock
- C) The time limit is too short
- D) The question runs on an agent and holds an executor

<details><summary>Answer</summary>

**D.** Use `agent none` at the top and ask in a stage without an agent.

- Why not A: It limits who answers.
- Why not B: This concerns the order.
- Why not C: A short limit would free the executors.
- Ref: [modules/09-safe-deployments.md](../modules/09-safe-deployments.md#4-a-question-to-a-person), https://www.jenkins.io/doc/pipeline/steps/pipeline-milestone-step/

</details>

### Q-JENKINS-045 · Safe deployments · difficulty 3 · scenario

Production has an error. Version 1.4.1 was good. How do you go back?

- A) Deploy the existing version 1.4.1 under the same lock
- B) Restart the last build from the stage `Deploy`
- C) Delete the milestone
- D) Build the old commit again

<details><summary>Answer</summary>

**A.** The version already exists and was tested.

- Why not B: It uses the new commit.
- Why not C: It does not bring a version.
- Why not D: The result can differ from what was tested.
- Ref: [modules/09-safe-deployments.md](../modules/09-safe-deployments.md#5-going-back), https://www.jenkins.io/doc/pipeline/steps/pipeline-milestone-step/

</details>

### Q-JENKINS-046 · Configuration as code and plugins · difficulty 1 · single

Which plugin sets the configuration of the controller from YAML?

- A) Job DSL
- B) Matrix Authorization
- C) Configuration as Code
- D) Pipeline Graph View

<details><summary>Answer</summary>

**C.** It reads the file that `CASC_JENKINS_CONFIG` names.

- Why not A: It creates jobs.
- Why not B: It checks permissions.
- Why not D: It shows stages.
- Ref: [modules/10-configuration-as-code-and-plugins.md](../modules/10-configuration-as-code-and-plugins.md#1-formal-definition), https://www.jenkins.io/doc/book/managing/casc/

</details>

### Q-JENKINS-047 · Configuration as code and plugins · difficulty 2 · scenario

An administrator adds an agent in the interface. The controller uses configuration as code. What happens at the next start?

- A) Both are merged for ever
- B) Jenkins does not start
- C) The YAML file is updated
- D) The state of the file applies again

<details><summary>Answer</summary>

**D.** Write the change into the file on the same day.

- Why not A: The file is the source.
- Why not B: A change by hand is no error.
- Why not C: The plugin does not write it.
- Ref: [modules/10-configuration-as-code-and-plugins.md](../modules/10-configuration-as-code-and-plugins.md#1-formal-definition), https://www.jenkins.io/doc/book/managing/casc/

</details>

### Q-JENKINS-048 · Configuration as code and plugins · difficulty 3 · scenario

You changed `ref/jenkins.yaml` in the image. The controller with the old volume still uses the old values. Why?

- A) Existing files in `JENKINS_HOME` are not replaced by default
- B) The plugin must be installed again
- C) YAML files are read only once a day
- D) The image has a wrong Java version

<details><summary>Answer</summary>

**A.** Point the variable to the path inside of the image.

- Why not B: It works.
- Why not C: They are read at each start.
- Why not D: It would not start.
- Ref: [modules/10-configuration-as-code-and-plugins.md](../modules/10-configuration-as-code-and-plugins.md#2-an-own-image), https://www.jenkins.io/doc/book/managing/casc/

</details>

### Q-JENKINS-049 · Configuration as code and plugins · difficulty 2 · multi

Which two rules make plugins less dangerous?

- A) Update them only together with a new operating system
- B) Fix the versions and test an update in a new image
- C) Install few and look at their security notes
- D) Install all of the suggested ones to be complete

<details><summary>Answer</summary>

**B,C.** Each plugin runs in the process of the controller.

- Why not A: Security corrections would come too late.
- Why not D: Each one is more code with all rights.
- Ref: [modules/10-configuration-as-code-and-plugins.md](../modules/10-configuration-as-code-and-plugins.md#3-plugins), https://www.jenkins.io/doc/book/managing/casc/

</details>

### Q-JENKINS-050 · Configuration as code and plugins · difficulty 2 · scenario

A team starts new pipelines and asks for Blue Ocean. What do you say?

- A) It is the only way to see parallel stages
- B) It is marked as deprecated; the graph on the normal pages is enough
- C) It replaces the Jenkinsfile
- D) It is required for declarative pipelines

<details><summary>Answer</summary>

**B.** The update center gives this mark to the plugin.

- Why not A: Pipeline Graph View shows them.
- Why not C: It was an interface.
- Why not D: The pipeline does not need it.
- Ref: [modules/10-configuration-as-code-and-plugins.md](../modules/10-configuration-as-code-and-plugins.md#3-plugins), https://www.jenkins.io/doc/book/managing/casc/

</details>

### Q-JENKINS-051 · Security · difficulty 1 · single

Which part decides what a user may do?

- A) The security realm
- B) The crumb
- C) The agent protocol
- D) The authorization strategy

<details><summary>Answer</summary>

**D.** Examples are the matrix and roles.

- Why not A: It decides who the user is.
- Why not B: It protects requests.
- Why not C: It connects agents.
- Ref: [modules/11-security.md](../modules/11-security.md#1-formal-definition), https://www.jenkins.io/doc/book/security/

</details>

### Q-JENKINS-052 · Security · difficulty 3 · scenario

Somebody has `Job/Configure` for a job on an agent with a key for production. What can this person do?

- A) Read the key by changing a step
- B) Only change the name and the schedule
- C) Only see the masked log
- D) Nothing without `Overall/Administer`

<details><summary>Answer</summary>

**A.** The right to change a job is the right to run code.

- Why not B: The steps belong to the configuration too.
- Why not C: Other output is possible.
- Why not D: The job runs the steps for them.
- Ref: [modules/11-security.md](../modules/11-security.md#1-formal-definition), https://www.jenkins.io/doc/book/security/

</details>

### Q-JENKINS-053 · Security · difficulty 2 · scenario

A script gets 403 with `No valid crumb was included in the request`. What is the best solution?

- A) Send the request as GET
- B) Turn off the protection
- C) Give the account the right to administer
- D) Use an API token of an own account

<details><summary>Answer</summary>

**D.** Requests with an API token need no crumb.

- Why not A: Starting a build needs POST.
- Why not B: All users lose it.
- Why not C: The right is not the reason.
- Ref: [modules/11-security.md](../modules/11-security.md#4-requests-from-outside), https://www.jenkins.io/doc/book/security/

</details>

### Q-JENKINS-054 · Security · difficulty 3 · scenario

A person without the right to deploy changes a job that calls the deployment. It works. Why?

- A) The matrix was not saved
- B) The build runs as `SYSTEM` by default
- C) Calls between jobs skip the queue
- D) The crumb was reused

<details><summary>Answer</summary>

**B.** The plugin Authorize Project lets a build run with the rights of the person who started it.

- Why not A: The direct start is refused correctly.
- Why not C: They use the queue.
- Why not D: A crumb gives no rights.
- Ref: [modules/11-security.md](../modules/11-security.md#3-builds-and-their-rights), https://www.jenkins.io/doc/book/security/

</details>

### Q-JENKINS-055 · Security · difficulty 2 · single

Why must the script console be open for few people only?

- A) It works only with one user at a time
- B) It changes the Jenkinsfiles in Git
- C) It runs any Groovy code in the process that knows all secrets
- D) It stops the queue

<details><summary>Answer</summary>

**C.** One line can show a stored secret in clear text.

- Why not A: There is no such limit.
- Why not B: It works on the controller.
- Why not D: It does not.
- Ref: [modules/11-security.md](../modules/11-security.md#5-the-keys-to-everything), https://www.jenkins.io/doc/book/security/

</details>

### Q-JENKINS-056 · Operation and upgrades · difficulty 2 · scenario

60 builds per hour take 20 minutes each. How many executors are busy on average?

- A) 20
- B) 12
- C) 60
- D) 3

<details><summary>Answer</summary>

**A.** 60 × 1/3 hour = 20. Plan about 29 for a load of 70 percent.

- Why not B: 60 × 20 minutes are 20 hours of work.
- Why not C: A build does not last a full hour.
- Why not D: This is the number of builds that one executor does in an hour.
- Ref: [modules/12-operation-and-upgrades.md](../modules/12-operation-and-upgrades.md#1-formal-definition), https://www.jenkins.io/doc/book/system-administration/

</details>

### Q-JENKINS-057 · Operation and upgrades · difficulty 2 · single

Which file belongs in a separate, safe place and not in the normal backup?

- A) The logs of the builds
- B) `plugins.txt`
- C) `master.key`
- D) `config.xml` of a job

<details><summary>Answer</summary>

**C.** With it, all stored secrets of the backup can be read.

- Why not A: They are part of the history.
- Why not B: It is in Git.
- Why not D: It is part of the backup.
- Ref: [modules/12-operation-and-upgrades.md](../modules/12-operation-and-upgrades.md#3-backup), https://www.jenkins.io/doc/book/system-administration/

</details>

### Q-JENKINS-058 · Operation and upgrades · difficulty 2 · scenario

You update from one LTS line to the third next one. What do you read first?

- A) Only the list of new functions
- B) Only the guide of the last line
- C) Nothing, LTS lines are always compatible
- D) The upgrade guides of all lines between them

<details><summary>Answer</summary>

**D.** Each line can require its own steps.

- Why not A: It does not name the needed steps.
- Why not B: Earlier changes would be missing.
- Why not C: Some need another Java version or have other plugins.
- Ref: [modules/12-operation-and-upgrades.md](../modules/12-operation-and-upgrades.md#4-updates), https://www.jenkins.io/doc/book/system-administration/

</details>

### Q-JENKINS-059 · Operation and upgrades · difficulty 3 · scenario

A restored test controller has started the nightly deployment. What was missing?

- A) A start without a network and with stopped triggers
- B) The file `master.key`
- C) More executors
- D) A newer version of Jenkins

<details><summary>Answer</summary>

**A.** A full copy also has the schedules and secrets.

- Why not B: It would only make credentials readable.
- Why not C: They would only start more.
- Why not D: The version was not the reason.
- Ref: [modules/12-operation-and-upgrades.md](../modules/12-operation-and-upgrades.md#3-backup), https://www.jenkins.io/doc/book/system-administration/

</details>

### Q-JENKINS-060 · Operation and upgrades · difficulty 2 · multi

Which two points speak for several small controllers?

- A) An error or an update concerns only one area
- B) Each area chooses its own time for updates
- C) Plugins need no more updates
- D) They share one `JENKINS_HOME`

<details><summary>Answer</summary>

**A,B.** Configuration as code makes many controllers bearable.

- Why not C: Each controller still needs them.
- Why not D: Each one needs its own.
- Ref: [modules/12-operation-and-upgrades.md](../modules/12-operation-and-upgrades.md#5-several-controllers-or-another-tool), https://www.jenkins.io/doc/book/system-administration/

</details>

## Mock exam

This track defines the format, because no official exam could be confirmed: 36 questions in 60 minutes, three for each module, without notes. **Scoring:** one point for each completely right answer. **Passing score:** 26 points of 36.

| Question ID   | Domain                                 | Difficulty |
| :------------ | :------------------------------------- | :--------- |
| Q-JENKINS-002 | Controller, agents and builds          | 2          |
| Q-JENKINS-004 | Controller, agents and builds          | 3          |
| Q-JENKINS-005 | Controller, agents and builds          | 2          |
| Q-JENKINS-007 | The declarative pipeline               | 2          |
| Q-JENKINS-009 | The declarative pipeline               | 2          |
| Q-JENKINS-010 | The declarative pipeline               | 3          |
| Q-JENKINS-012 | Conditions, parallel stages and matrix | 2          |
| Q-JENKINS-014 | Conditions, parallel stages and matrix | 2          |
| Q-JENKINS-015 | Conditions, parallel stages and matrix | 3          |
| Q-JENKINS-017 | Agents, workspaces and files           | 2          |
| Q-JENKINS-019 | Agents, workspaces and files           | 2          |
| Q-JENKINS-020 | Agents, workspaces and files           | 3          |
| Q-JENKINS-022 | Multibranch projects and triggers      | 2          |
| Q-JENKINS-024 | Multibranch projects and triggers      | 2          |
| Q-JENKINS-025 | Multibranch projects and triggers      | 3          |
| Q-JENKINS-027 | Credentials and secrets                | 2          |
| Q-JENKINS-029 | Credentials and secrets                | 2          |
| Q-JENKINS-030 | Credentials and secrets                | 3          |
| Q-JENKINS-032 | Shared libraries and tests             | 3          |
| Q-JENKINS-034 | Shared libraries and tests             | 2          |
| Q-JENKINS-035 | Shared libraries and tests             | 3          |
| Q-JENKINS-037 | Groovy, saved programs and the sandbox | 2          |
| Q-JENKINS-039 | Groovy, saved programs and the sandbox | 2          |
| Q-JENKINS-040 | Groovy, saved programs and the sandbox | 3          |
| Q-JENKINS-042 | Safe deployments                       | 2          |
| Q-JENKINS-044 | Safe deployments                       | 2          |
| Q-JENKINS-045 | Safe deployments                       | 3          |
| Q-JENKINS-047 | Configuration as code and plugins      | 2          |
| Q-JENKINS-049 | Configuration as code and plugins      | 2          |
| Q-JENKINS-050 | Configuration as code and plugins      | 2          |
| Q-JENKINS-052 | Security                               | 3          |
| Q-JENKINS-054 | Security                               | 3          |
| Q-JENKINS-055 | Security                               | 2          |
| Q-JENKINS-057 | Operation and upgrades                 | 2          |
| Q-JENKINS-059 | Operation and upgrades                 | 3          |
| Q-JENKINS-060 | Operation and upgrades                 | 2          |

| Points | What to do next                                  |
| :----- | :----------------------------------------------- |
| 32–36  | Explain your answers aloud, as in an interview   |
| 26–31  | Read the modules of the wrong answers            |
| 0–25   | Follow the ordered route of the study path again |

## Scoring key

| Question ID   | Domain                                 | Type     | Difficulty | Answer |
| :------------ | :------------------------------------- | :------- | :--------- | :----- |
| Q-JENKINS-001 | Controller, agents and builds          | single   | 1          | B      |
| Q-JENKINS-002 | Controller, agents and builds          | single   | 2          | C      |
| Q-JENKINS-003 | Controller, agents and builds          | scenario | 2          | A      |
| Q-JENKINS-004 | Controller, agents and builds          | scenario | 3          | D      |
| Q-JENKINS-005 | Controller, agents and builds          | multi    | 2          | B,C    |
| Q-JENKINS-006 | The declarative pipeline               | single   | 1          | A      |
| Q-JENKINS-007 | The declarative pipeline               | single   | 2          | D      |
| Q-JENKINS-008 | The declarative pipeline               | scenario | 2          | C      |
| Q-JENKINS-009 | The declarative pipeline               | hands-on | 2          | A      |
| Q-JENKINS-010 | The declarative pipeline               | scenario | 3          | D      |
| Q-JENKINS-011 | Conditions, parallel stages and matrix | single   | 1          | B      |
| Q-JENKINS-012 | Conditions, parallel stages and matrix | hands-on | 2          | A      |
| Q-JENKINS-013 | Conditions, parallel stages and matrix | scenario | 2          | D      |
| Q-JENKINS-014 | Conditions, parallel stages and matrix | hands-on | 2          | B      |
| Q-JENKINS-015 | Conditions, parallel stages and matrix | scenario | 3          | C      |
| Q-JENKINS-016 | Agents, workspaces and files           | single   | 1          | B      |
| Q-JENKINS-017 | Agents, workspaces and files           | scenario | 2          | C      |
| Q-JENKINS-018 | Agents, workspaces and files           | multi    | 3          | A,D    |
| Q-JENKINS-019 | Agents, workspaces and files           | hands-on | 2          | B      |
| Q-JENKINS-020 | Agents, workspaces and files           | scenario | 3          | D      |
| Q-JENKINS-021 | Multibranch projects and triggers      | single   | 1          | A      |
| Q-JENKINS-022 | Multibranch projects and triggers      | single   | 2          | C      |
| Q-JENKINS-023 | Multibranch projects and triggers      | scenario | 3          | A      |
| Q-JENKINS-024 | Multibranch projects and triggers      | scenario | 2          | D      |
| Q-JENKINS-025 | Multibranch projects and triggers      | scenario | 3          | B      |
| Q-JENKINS-026 | Credentials and secrets                | single   | 1          | C      |
| Q-JENKINS-027 | Credentials and secrets                | scenario | 2          | A      |
| Q-JENKINS-028 | Credentials and secrets                | single   | 2          | B      |
| Q-JENKINS-029 | Credentials and secrets                | scenario | 2          | C      |
| Q-JENKINS-030 | Credentials and secrets                | hands-on | 3          | D      |
| Q-JENKINS-031 | Shared libraries and tests             | single   | 1          | B      |
| Q-JENKINS-032 | Shared libraries and tests             | scenario | 3          | D      |
| Q-JENKINS-033 | Shared libraries and tests             | scenario | 2          | C      |
| Q-JENKINS-034 | Shared libraries and tests             | hands-on | 2          | A      |
| Q-JENKINS-035 | Shared libraries and tests             | multi    | 3          | B,D    |
| Q-JENKINS-036 | Groovy, saved programs and the sandbox | single   | 1          | A      |
| Q-JENKINS-037 | Groovy, saved programs and the sandbox | scenario | 2          | C      |
| Q-JENKINS-038 | Groovy, saved programs and the sandbox | scenario | 3          | C      |
| Q-JENKINS-039 | Groovy, saved programs and the sandbox | single   | 2          | A      |
| Q-JENKINS-040 | Groovy, saved programs and the sandbox | scenario | 3          | D      |
| Q-JENKINS-041 | Safe deployments                       | single   | 2          | B      |
| Q-JENKINS-042 | Safe deployments                       | hands-on | 2          | B      |
| Q-JENKINS-043 | Safe deployments                       | hands-on | 3          | C      |
| Q-JENKINS-044 | Safe deployments                       | scenario | 2          | D      |
| Q-JENKINS-045 | Safe deployments                       | scenario | 3          | A      |
| Q-JENKINS-046 | Configuration as code and plugins      | single   | 1          | C      |
| Q-JENKINS-047 | Configuration as code and plugins      | scenario | 2          | D      |
| Q-JENKINS-048 | Configuration as code and plugins      | scenario | 3          | A      |
| Q-JENKINS-049 | Configuration as code and plugins      | multi    | 2          | B,C    |
| Q-JENKINS-050 | Configuration as code and plugins      | scenario | 2          | B      |
| Q-JENKINS-051 | Security                               | single   | 1          | D      |
| Q-JENKINS-052 | Security                               | scenario | 3          | A      |
| Q-JENKINS-053 | Security                               | scenario | 2          | D      |
| Q-JENKINS-054 | Security                               | scenario | 3          | B      |
| Q-JENKINS-055 | Security                               | single   | 2          | C      |
| Q-JENKINS-056 | Operation and upgrades                 | scenario | 2          | A      |
| Q-JENKINS-057 | Operation and upgrades                 | single   | 2          | C      |
| Q-JENKINS-058 | Operation and upgrades                 | scenario | 2          | D      |
| Q-JENKINS-059 | Operation and upgrades                 | scenario | 3          | A      |
| Q-JENKINS-060 | Operation and upgrades                 | multi    | 2          | A,B    |
