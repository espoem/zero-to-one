# Certification Examination Question Bank: GitLab CI/CD, Runners, and Supply-Chain Security

This question bank contains **66 original examination questions** (`Q-GLCI-001` through `Q-GLCI-066`) covering all six domains of the GitLab CI/CD and Software Supply-Chain Security curriculum, followed by a full timed **Mock Exam**.

---

## Domain 1: CI/CD Fundamentals, DORA Metrics & GitLab Pipeline DAG Architecture (12 Questions)

### Q-GLCI-001 · D1 · difficulty 1 · single

Which of the following best defines Lead Time for Changes, a core DORA metric?

- A) The total number of pull requests opened per developer per week.
- B) The duration from code commit entering version control to successful production deployment.
- C) The time required to restore service after a production outage.
- D) The percentage of deployments that cause a production failure.

<details><summary>Answer</summary>

**B.** Lead Time for Changes measures the elapsed time from a developer committing code to that code running successfully in production, reflecting end-to-end software delivery velocity.

- Why not A: PR count is an activity metric, not a delivery velocity metric.
- Why not C: Service restoration time is Mean Time to Recovery (MTTR).
- Why not D: Deployment failure rate is Change Failure Rate (CFR).
- Ref: [modules/01-cicd-fundamentals-and-dora.md](../modules/01-cicd-fundamentals-and-dora.md#1-formal-foundations-continuous-integration-continuous-delivery-and-continuous-deployment), https://dora.dev/research/

</details>

### Q-GLCI-002 · D1 · difficulty 2 · single

What distinguishes trunk-based development from traditional GitFlow branching models in a CI/CD context?

- A) Developers work on long-lived feature branches for months before merging.
- B) Releases are performed manually by a release manager once a quarter.
- C) Code is merged frequently (at least daily) into a shared central branch with automated testing gating every commit.
- D) Feature branches are merged only after a change advisory board approves each release.

<details><summary>Answer</summary>

**C.** Trunk-based development relies on short-lived branches merged frequently into the trunk, enabling rapid continuous integration feedback loops.

- Why not A: Long-lived feature branches delay integration and let branches diverge; trunk-based development keeps branches short-lived and merges frequently.
- Why not B: Quarterly manual releases are a batch release cadence, not the continuous integration flow of trunk-based development.
- Why not D: A change advisory board is a release-governance gate; it does not replace the continuous small-batch integration and automated tests that trunk-based development requires.
- Ref: [modules/01-cicd-fundamentals-and-dora.md](../modules/01-cicd-fundamentals-and-dora.md#21-gitflow-vs-github-flow-vs-trunk-based-development), https://trunkbaseddevelopment.com/short-lived-feature-branches/

</details>

### Q-GLCI-003 · D1 · difficulty 1 · single

In GitLab CI/CD YAML parsing, what is the primary function of the `stages` keyword?

- A) To define environment variable scope for runner jobs.
- B) To configure SSH authentication credentials for remote runners.
- C) To specify container registry authentication secrets.
- D) To define the global ordered sequence of execution phases across the pipeline.

<details><summary>Answer</summary>

**D.** The `stages` keyword defines the global order of stages in a pipeline; all jobs assigned to a stage execute in parallel (up to concurrency limits) and must complete before the next stage begins.

- Why not A: Variables are configured via `variables:`, not `stages`.
- Why not B: SSH keys are managed via CI/CD secrets or settings.
- Why not C: Registry credentials are configured in GitLab Project Settings or CI variables.
- Ref: [modules/01-cicd-fundamentals-and-dora.md](../modules/01-cicd-fundamentals-and-dora.md#3-pipeline-as-code-and-declarative-execution-models), https://docs.gitlab.com/ci/yaml/

</details>

### Q-GLCI-004 · D1 · difficulty 2 · scenario

An engineering team notices that their CI/CD pipeline stage barrier causes `build-backend` (taking 2 seconds) and `lint-docs` (taking 10 minutes) to block a fast integration test job. How can this bottleneck be resolved using GitLab CI/CD features?

- A) Convert the pipeline stage dependency into a Directed Acyclic Graph (DAG) using the `needs` keyword.
- B) Increase runner machine CPU cores.
- C) Set `allow_failure: true` on lint-docs so downstream stages start while it runs.
- D) Add `dependencies: [lint-docs]` to the integration test so it starts before lint-docs completes.

<details><summary>Answer</summary>

**A.** The `needs` keyword allows jobs to start as soon as their explicit predecessor jobs finish, bypassing strict stage barrier sequencing.

- Why not B: More CPU cores speed up individual jobs but do not remove the stage barrier that makes the integration test wait for lint-docs.
- Why not C: `allow_failure` only controls how a failed job affects pipeline status; downstream stages still wait for the stage to finish unless `needs` is used.
- Why not D: `dependencies` selects which artifacts a job downloads; it does not control when the job starts.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#12-the-asynchronous-directed-acyclic-graph-dag-model), https://docs.gitlab.com/ci/yaml/#needs

</details>

### Q-GLCI-005 · D1 · difficulty 2 · multi

Which of the following are recognized DORA core metrics? (Select all that apply)

- A) Deployment Frequency
- B) Lead Time for Changes
- C) Lines of Code Written per Day
- D) Mean Time to Recovery (MTTR)
- E) Change Failure Rate

<details><summary>Answer</summary>

**A, B, D, E.** The four core DORA metrics are Deployment Frequency, Lead Time for Changes, Mean Time to Recovery, and Change Failure Rate.

- Why not C: Lines of code is an anti-pattern metric that does not measure software delivery performance.
- Ref: [modules/01-cicd-fundamentals-and-dora.md](../modules/01-cicd-fundamentals-and-dora.md#6-dora-metrics-deep-dive-definitions-mathematical-formulations-and-performance-clusters), https://dora.dev/guides/dora-metrics-four-keys/

</details>

### Q-GLCI-006 · D1 · difficulty 3 · ordering

Order the following pipeline execution lifecycle events from first to last:

1. Job transitions to `pending` queue state.
2. GitLab Runner polls and acquires job.
3. Pipeline triggered by git push event.
4. Runner executes script commands and uploads artifacts.

- A) 1 -> 3 -> 2 -> 4
- B) 3 -> 2 -> 1 -> 4
- C) 3 -> 1 -> 2 -> 4
- D) 4 -> 3 -> 2 -> 1

<details><summary>Answer</summary>

**C.** First a push event creates the pipeline (3), jobs enter the pending queue (1), a runner polls and acquires the job (2), and finally the runner executes the script and uploads artifacts (4).

- Why not A: Starts with a pending job before the push creates the pipeline, so pipeline creation (3) is placed too late.
- Why not B: Places runner polling and acquisition before the job enters the pending queue; a runner cannot acquire a job that is not queued yet.
- Why not D: Puts script execution and artifact upload first and pipeline creation last, reversing the lifecycle.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#52-artifact-handoff-semantics-in-dag-pipelines), https://docs.gitlab.com/ci/pipelines/

</details>

### Q-GLCI-007 · D1 · difficulty 2 · single

What is the primary purpose of `workflow:rules` in a GitLab CI/CD pipeline?

- A) To restrict which developers can push to the main branch.
- B) To determine whether an entire pipeline should be created or skipped when a git event occurs.
- C) To define container registry image tag formats.
- D) To configure Kubernetes RBAC permissions for runners.

<details><summary>Answer</summary>

**B.** Top-level `workflow:rules` evaluate rules to control pipeline creation, preventing duplicate or unwanted pipelines (such as duplicate branch and merge request pipelines).

- Why not A: Branch permissions are managed in GitLab Protected Branches settings.
- Why not C: Image tags are defined in job script commands.
- Why not D: Runner RBAC is configured in Kubernetes cluster manifests.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#32-top-level-workflowrules-vs-job-level-rules), https://docs.gitlab.com/ci/yaml/#workflowrules

</details>

### Q-GLCI-008 · D1 · difficulty 1 · single

Which variable precedence tier overrides project, group, instance, and `.gitlab-ci.yml` variables in GitLab CI/CD when name collisions occur?

- A) Job-level YAML variables (`variables:` or `rules:variables` in a job)
- B) Project-level CI/CD variables
- C) Manual job variables and pipeline variables from the Run new pipeline page, schedules, pipelines API, `ci.variable` push option, triggers API, or an upstream pipeline
- D) Predefined variables (e.g., `CI_COMMIT_SHA`)

<details><summary>Answer</summary>

**C.** In GitLab's documented precedence order, manual job variables (tier 2) and pipeline variables from the Run new pipeline page, pipeline schedules, pipelines API, triggers API, `ci.variable` push option, or an upstream pipeline (tier 3) outrank project variables (tiers 4–5), group variables (tiers 6–7), instance variables (tier 8), and every `.gitlab-ci.yml` source (tiers 10–13). Tier numbers follow Module 02's 15-tier expansion of GitLab's 10-item order, which splits environment-scoped from unscoped settings and lists the four YAML sources separately. Policy variables are the only higher tier (tier 1) and apply only to jobs a policy adds to the pipeline.

- Why not A: Job-level YAML variables rank below project, group, instance, and dotenv variables; they override only `workflow:rules:variables` and root-level (global) `variables:`.
- Why not B: Project variables are overridden by manual job variables and pipeline variables.
- Why not D: Predefined variables sit at tier 15 (lowest), though `CI_ENVIRONMENT_ID`, `CI_ENVIRONMENT_SLUG`, `CI_ENVIRONMENT_URL`, and `CI_PAGES_URL` cannot be overridden.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#4-variable-precedence-hierarchy), https://docs.gitlab.com/ci/variables/#cicd-variable-precedence

</details>

### Q-GLCI-009 · D1 · difficulty 2 · scenario

A team wants to ensure that CI jobs on feature branches are automatically cancelled when a newer commit is pushed to the same branch. Which keyword enables this behavior?

- A) `retry: 3`
- B) `allow_failure: true`
- C) `resource_group: main`
- D) `interruptible: true`

<details><summary>Answer</summary>

**D.** Setting `interruptible: true` on a job tells GitLab to cancel that job if a newer pipeline starts on the same branch, saving runner compute resources.

- Why not A: `retry` re-runs failed jobs.
- Why not B: `allow_failure` allows pipeline to pass even if the job fails.
- Why not C: `resource_group` serializes deployments.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#1-formal-foundations-the-gitlab-ci-execution-model), https://docs.gitlab.com/ci/yaml/#interruptible

</details>

### Q-GLCI-010 · D1 · difficulty 3 · single

How do explicit DAG dependencies (`needs`) interact with traditional stages in GitLab CI/CD?

- A) Jobs using `needs` can execute as soon as their required predecessor jobs complete, regardless of stage boundaries.
- B) `needs` completely disables stages, causing all jobs to execute simultaneously.
- C) `needs` only works within the same stage; it cannot cross stage boundaries.
- D) `needs` enforces that predecessor jobs must be in a later stage.

<details><summary>Answer</summary>

**A.** The `needs` keyword allows a job to start as soon as its listed dependencies finish, bypassing traditional stage barrier order.

- Why not B: Stages still govern overall pipeline grouping; jobs without `needs` follow stage order.
- Why not C: Cross-stage dependencies are the primary use case of `needs`.
- Why not D: Predecessors must be in earlier or same stages, never later.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#11-the-synchronous-stage-barrier-model), https://docs.gitlab.com/ci/yaml/#needs

</details>

### Q-GLCI-011 · D1 · difficulty 1 · single

What is the main advantage of Pipeline-as-Code stored in `.gitlab-ci.yml` compared to external UI-driven CI configurations?

- A) It eliminates the need for GitLab Runners.
- B) Version control history tracks pipeline definition changes alongside application source code changes.
- C) It lets GitLab skip runner capacity limits because pipeline definitions are stored with the code.
- D) It guarantees every pipeline uses the same cached dependencies across all runners.

<details><summary>Answer</summary>

**B.** Pipeline-as-Code stores CI/CD definitions in git version control, ensuring auditability, reviewability, and version alignment with application code.

- Why not A: Runners still execute every job; storing the definition in git does not remove the runner fleet.
- Why not C: Runner concurrency limits are a runner/infrastructure setting and are unaffected by where the YAML is stored.
- Why not D: Caches are configured separately with `cache:` and runner storage; versioning `.gitlab-ci.yml` does not share caches across runners.
- Ref: [modules/01-cicd-fundamentals-and-dora.md](../modules/01-cicd-fundamentals-and-dora.md#41-the-git-push-to-job-dispatch-control-loop), https://docs.gitlab.com/ci/

</details>

### Q-GLCI-012 · D1 · difficulty 2 · multi

Which of the following artifact behaviors are true in GitLab CI/CD? (Select all that apply)

- A) Artifacts persist indefinitely without expiration unless explicitly deleted.
- B) Artifacts are automatically uploaded to object storage after a job succeeds by default.
- C) Downstream jobs in later stages download upstream artifacts by default unless `dependencies: []` is set.
- D) Artifacts can be configured with an expiration time using `expire_in`.

<details><summary>Answer</summary>

**B, C, D.** Artifacts are uploaded to storage, passed downstream by default, and configured via `expire_in`.

- Why not A: Artifacts have default retention periods and expire unless configured otherwise.
- Ref: [modules/02-gitlab-ci-execution-model-and-dag.md](../modules/02-gitlab-ci-execution-model-and-dag.md#52-artifact-handoff-semantics-in-dag-pipelines), https://docs.gitlab.com/ci/yaml/#artifacts

</details>

---

## Domain 2: Pipeline Composition, CI/CD Components (`spec:inputs`) & Dynamic Child Pipelines (10 Questions)

### Q-GLCI-013 · D2 · difficulty 2 · single

What is the primary role of CI/CD Components in GitLab 19?

- A) To provide self-contained, reusable, parameterized pipeline templates published in the CI/CD Catalog.
- B) To replace Kubernetes cluster nodes with GitLab-managed runner pods.
- C) To compile every project's source code inside the GitLab server before jobs run.
- D) To authenticate Docker container registries using short-lived OIDC tokens.

<details><summary>Answer</summary>

**A.** CI/CD components use `spec:inputs` to provide modular, versioned, and reusable pipeline configuration blocks published to the GitLab CI/CD Catalog.

- Why not B: Runner infrastructure and Kubernetes nodes are managed by runners and cluster tooling, not by CI/CD components.
- Why not C: Compilation runs in job scripts on runners; GitLab server-side pipeline creation only resolves YAML configuration.
- Why not D: Registry authentication uses credentials such as `CI_REGISTRY_USER`/`CI_REGISTRY_PASSWORD` or OIDC configured in jobs; components are reusable pipeline configuration templates.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#2-the-gitlab-cicd-components-architecture-and-the-cicd-catalog), https://docs.gitlab.com/ci/components/

</details>

### Q-GLCI-014 · D2 · difficulty 2 · scenario

An engineering platform team wants to require all microservice repositories to use a standardized security scanning pipeline template with a configurable vulnerability severity threshold. How should this be implemented?

- A) Copy-paste the YAML file into all 500 repositories manually and rely on code review to keep them synchronized.
- B) Define the threshold in a project CI/CD variable and require every repository to paste the scanner job definition into its own `.gitlab-ci.yml`.
- C) Author a CI/CD Component with `spec:inputs` defining `severity_threshold`, and have repositories include it via `include: component`.
- D) Add a global `before_script` that downloads the scanner in every job and hardcodes the threshold separately in each repository.

<details><summary>Answer</summary>

**C.** CI/CD components with `spec:inputs` enable centralized maintenance and parameterized reuse across hundreds of repositories.

- Why not A: Manual copy-pasting duplicates configuration across hundreds of repositories and drifts over time.
- Why not B: A project variable still requires each repository to duplicate the scanner job definition.
- Why not D: A global before_script hardcodes the threshold separately in each repository and provides no typed component inputs.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#81-compile-time--inputsx--vs-runtime-variable-expansion-failure), https://docs.gitlab.com/ci/components/

</details>

### Q-GLCI-015 · D2 · difficulty 3 · single

In a CI/CD Component header, how do you define a required string input named `environment`?

- A) `inputs: environment: string`
- B) `spec:inputs: [environment]`
- C) `parameters: { environment: type: string }`
- D) `spec: { inputs: { environment: { type: string } } }`

<details><summary>Answer</summary>

**D.** CI/CD components use the `spec:inputs` block with `type: string` (inputs without `default` are mandatory; `type` defaults to `string`) to define inputs.

- Why not A: `inputs: environment: string` has no required top-level `spec:` / `spec:inputs` mapping and is not valid component header syntax.
- Why not B: `spec:inputs: [environment]` uses a sequence where GitLab expects a mapping of input names to definitions.
- Why not C: `parameters:` is not a GitLab CI/CD component keyword; inputs are declared under `spec:inputs`.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#41-monolithic-monorepo-failure-modes-vs-child-pipelines), https://docs.gitlab.com/ci/components/#define-inputs-for-a-component

</details>

### Q-GLCI-016 · D2 · difficulty 2 · single

What is the difference between `include:local` and `include:project` in GitLab CI?

- A) `include:local` references files in the same repository, while `include:project` references files in another GitLab project.
- B) `include:local` runs on runners, while `include:project` runs on the GitLab server.
- C) There is no difference; both are aliases.
- D) `include:local` requires external API tokens.

<details><summary>Answer</summary>

**A.** `include:local` loads files from the current repository branch, whereas `include:project` retrieves configuration files from a different repository within GitLab.

- Why not B: Include mechanisms are processed when the pipeline is created; neither `include:local` nor `include:project` runs the included YAML itself.
- Why not C: `include:local` and `include:project` are distinct keywords; `include:project` requires a `project` plus `file` reference.
- Why not D: `include:local` reads from the same repository checkout and does not call an external API or require a token.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#41-monolithic-monorepo-failure-modes-vs-child-pipelines), https://docs.gitlab.com/ci/yaml/#includelocal

</details>

### Q-GLCI-017 · D2 · difficulty 3 · scenario

A monorepo contains 30 independent microservices. A parent pipeline needs to dynamically generate a child pipeline containing only the build and test jobs for microservices that have changed in the current commit. How is this achieved?

- A) Run all 30 microservice pipelines every time regardless of changes.
- B) Use a job to analyze git diffs, generate a dynamic YAML file as an artifact, and trigger a child pipeline using `trigger: include: artifact`.
- C) Use shell `if` statements inside a single monolithic job.
- D) Configure GitLab PR review bots.

<details><summary>Answer</summary>

**B.** Dynamic child pipelines generated via artifact handoff (`trigger: include: artifact`) allow pipelines to dynamically build execution graphs based on runtime discovery (such as monorepo change detection).

- Why not A: Running all pipelines wastes massive compute resources.
- Why not C: Monolithic jobs cannot dynamically spawn scalable sub-pipelines.
- Why not D: Review bots do not construct pipeline graphs.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#41-monolithic-monorepo-failure-modes-vs-child-pipelines), https://docs.gitlab.com/ci/pipelines/downstream_pipelines.html#dynamic-child-pipelines

</details>

### Q-GLCI-018 · D2 · difficulty 1 · single

How are CI/CD component inputs referenced inside the component template body?

- A) `$INPUT_NAME`
- B) `{{ inputs.input_name }}`
- C) `$[[ inputs.input_name ]]`
- D) `${{ inputs.input_name }}`

<details><summary>Answer</summary>

**C.** CI/CD components use the interpolation syntax `$[[ inputs.input_name ]]` to evaluate and substitute input values into the YAML configuration.

- Why not A: `$INPUT_NAME` is shell-style variable expansion and is not the component interpolation syntax.
- Why not B: `{{ inputs.input_name }}` is templating syntax from other tools such as Helm or Jinja, not GitLab CI/CD.
- Why not D: `${{ inputs.input_name }}` is GitHub Actions expression syntax, not GitLab component interpolation.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#81-compile-time--inputsx--vs-runtime-variable-expansion-failure), https://docs.gitlab.com/ci/components/#use-inputs-in-a-component

</details>

### Q-GLCI-019 · D2 · difficulty 2 · multi

Which of the following are valid `include` types supported in GitLab CI/CD? (Select all that apply)

- A) `local`
- B) `project`
- C) `database`
- D) `template`
- E) `remote`

<details><summary>Answer</summary>

**A, B, D, E.** GitLab supports `include` types: `local`, `project`, `template` (pre-configured GitLab templates), and `remote` (via HTTP/HTTPS URLs).

- Why not C: `database` is not a valid include source.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#41-monolithic-monorepo-failure-modes-vs-child-pipelines), https://docs.gitlab.com/ci/yaml/#include

</details>

### Q-GLCI-020 · D2 · difficulty 2 · single

What happens if an `include` file referenced in `.gitlab-ci.yml` cannot be found or fails to parse?

- A) The pipeline runs normally and ignores the missing file.
- B) GitLab treats the missing include as an empty file and creates the pipeline, but jobs that reference its hidden jobs fail at runtime.
- C) The pipeline creation fails with a YAML configuration error before any jobs are scheduled.
- D) GitLab retries pipeline creation three times and then queues the pipeline with the include omitted.

<details><summary>Answer</summary>

**C.** GitLab validates all included configuration files during pipeline creation; missing or malformed include files cause pipeline creation to fail immediately.

- Why not A: Missing include files fail pipeline creation; they are not silently ignored.
- Why not B: GitLab does not treat a missing include as empty; the configuration is invalid and no pipeline is created.
- Why not D: GitLab does not retry include resolution with the include omitted; the pipeline fails to create.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#41-monolithic-monorepo-failure-modes-vs-child-pipelines), https://docs.gitlab.com/ci/yaml/#include

</details>

### Q-GLCI-021 · D2 · difficulty 3 · single

What is the relationship between parent pipelines and downstream child pipelines in GitLab?

- A) Downstream child pipelines execute completely isolated without reporting status back to the parent.
- B) Child pipelines can only be triggered manually by administrators.
- C) Child pipelines run on the same runner process synchronously.
- D) Downstream child pipelines report their execution status back to the parent bridge job, allowing the parent pipeline to succeed or fail based on child outcome.

<details><summary>Answer</summary>

**D.** Parent-child pipelines establish a bridge where the parent pipeline waits for the child pipeline status, providing unified visibility and gate control.

- Why not A: Parent pipelines track child status.
- Why not B: Triggers can be automated.
- Why not C: Child pipelines execute asynchronously.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#4-dynamic-child-pipelines-and-parent-child-architecture), https://docs.gitlab.com/ci/pipelines/downstream_pipelines.html

</details>

### Q-GLCI-022 · D2 · difficulty 2 · scenario

An organization wants to publish internal CI/CD templates so that any project in the organization can consume them without copying files. Where should these templates be hosted?

- A) In a designated GitLab project configured as a CI/CD Component catalog source.
- B) In a public GitHub repository consumed over the network with `include:remote`.
- C) In each consuming project's `.gitlab-ci.yml` under a hidden `.templates` job.
- D) In a GitLab instance-level instance template directory on the server.

<details><summary>Answer</summary>

**A.** GitLab CI/CD components are published from projects within the GitLab instance or GitLab.com, allowing organization-wide catalog discovery and versioning.

- Why not B: A public GitHub repository is not an internal GitLab CI/CD Catalog source; `include:remote` adds network dependence and cannot provide organization catalog discovery/versioning.
- Why not C: Duplicating templates inside each project's `.gitlab-ci.yml` requires copy maintenance and provides no organization-wide versioned catalog.
- Why not D: Server-level instance templates require administrator maintenance and are not published per organization through the CI/CD Catalog.
- Ref: [modules/03-pipeline-reuse-components-and-child-pipelines.md](../modules/03-pipeline-reuse-components-and-child-pipelines.md#2-the-gitlab-cicd-components-architecture-and-the-cicd-catalog), https://docs.gitlab.com/ci/components/

</details>

---

## Domain 3: GitLab Runner Architecture, Executors, Autoscaling & Rootless Image Builds (10 Questions)

### Q-GLCI-023 · D3 · difficulty 2 · single

What is the primary function of GitLab Runner?

- A) To execute only Kubernetes-native jobs and reject shell or Docker executor jobs.
- B) A lightweight Go daemon that polls GitLab instances for pending jobs, executes them in configured executors, and reports status.
- C) To schedule pipeline creation from Git pushes and merge request events.
- D) To store job artifacts and caches in the GitLab database for project downloads.

<details><summary>Answer</summary>

**B.** GitLab Runner is the worker agent that polls the GitLab API for pending jobs, provisions the execution environment, runs scripts, and returns logs and artifacts.

- Why not A: The runner supports multiple executors, including shell and Docker, and does not reject them.
- Why not C: GitLab Rails schedules pipeline creation on push and merge request events; the runner does not create pipelines.
- Why not D: GitLab stores artifacts and caches; the runner uploads and downloads them.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#61-runner-job-polling-and-dispatch-engine), https://docs.gitlab.com/runner/

</details>

### Q-GLCI-024 · D3 · difficulty 3 · scenario

A platform security engineer discovers that a CI job running Docker-in-Docker (DinD) with privileged container mode enabled allowed a compromised workload to escape container isolation and access the underlying Kubernetes node kernel. How should this risk be mitigated?

- A) Switch the runner to the shell executor on the same node and keep privileged DinD enabled for compatibility.
- B) Move the build to a dedicated privileged DinD runner triggered only on protected branches.
- C) Replace privileged DinD with rootless BuildKit daemon architecture or Kaniko for building container images without privileged mode.
- D) Set `DOCKER_TLS_CERTDIR` and mount the host Docker socket into the build container.

<details><summary>Answer</summary>

**C.** Privileged DinD disables container isolation mechanisms; migrating to rootless BuildKit, Kaniko, or Podman eliminates the need for privileged container execution.

- Why not A: The shell executor still runs privileged Docker-in-Docker on the node and does not fix the kernel escape risk.
- Why not B: A dedicated privileged DinD runner still exposes the node kernel to untrusted workloads, and protected branches are not a sandbox.
- Why not D: Mounting the host Docker socket grants access to the host Docker daemon and ignores the rootless build boundary.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#53-modern-secure-image-building-rootless-buildkit-kaniko-and-buildah), https://docs.gitlab.com/ci/docker/using_docker_build.html

</details>

### Q-GLCI-025 · D3 · difficulty 2 · single

What is the role of the `docker-autoscaler` executor in GitLab Runner 17/19?

- A) To provide a compatibility shim for the deprecated `docker+machine` executor without calling cloud APIs.
- B) To autoscale GitLab Rails application workers based on CI job queue depth.
- C) To cache build dependencies in object storage for distributed runners.
- D) To dynamically provision and autoscale cloud VM worker instances through Fleeting plugins based on job queue depth.

<details><summary>Answer</summary>

**D.** The `docker-autoscaler` executor (replacing deprecated `docker-machine`) dynamically provisions ephemeral runner instances to scale compute capacity up and down with job demand.

- Why not A: Docker-Autoscaler replaces the legacy docker+machine executor and calls cloud APIs through Fleeting.
- Why not B: Rails application worker scaling is outside the runner executor; docker-autoscaler provisions job worker instances.
- Why not C: Cache storage is configured separately; the docker-autoscaler provisions instances for jobs.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#41-in-depth-configuration-configtoml-distributed-cache), https://docs.gitlab.com/runner/executors/docker_autoscaler.html

</details>

### Q-GLCI-026 · D3 · difficulty 2 · multi

Which of the following are supported GitLab Runner executors? (Select all that apply)

- A) AWS Lambda
- B) Kubernetes
- C) Docker
- D) Shell
- E) SSH

<details><summary>Answer</summary>

**B, C, D, E.** GitLab Runner natively supports Kubernetes, Docker, Shell, SSH, and VirtualBox executors.

- Why not A: AWS Lambda executes event-driven functions and is not a GitLab Runner executor; supported executors include Kubernetes, Docker, Shell, SSH, and VirtualBox.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#1-formal-foundations-the-gitlab-runner-system-architecture), https://docs.gitlab.com/runner/executors/

</details>

### Q-GLCI-027 · D3 · difficulty 3 · single

How does distributed caching work across multiple ephemeral GitLab Runners?

- A) Runners upload and download cache archives to a centralized object storage backend (e.g., AWS S3, MinIO) configured in runner settings.
- B) Runners share local hard drives via NFS.
- C) Caching is impossible across multiple runners.
- D) Caching is handled entirely by git commit hashes in the repository.

<details><summary>Answer</summary>

**A.** Distributed caching relies on object storage (S3 compatible) so that ephemeral runners spun up on different nodes can retrieve and store dependency caches.

- Why not B: NFS does not scale efficiently across distributed ephemeral cloud runners.
- Why not C: Object storage enables distributed caching.
- Why not D: Git stores version history, not build dependency caches.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#4-distributed-caching-topology-and-minio--s3-object-storage), https://docs.gitlab.com/runner/configuration/advanced-configuration.html#the-caches3-section

</details>

### Q-GLCI-028 · D3 · difficulty 1 · single

What security improvement does rootless BuildKit provide over legacy privileged Docker daemon builds?

- A) It runs container image building processes without requiring root privileges inside the container or host daemon, preventing root container escapes.
- B) It compresses and uploads the built image to a registry without invoking the Docker daemon.
- C) It lets builds use the host Docker socket without privileged mode inside the job container.
- D) It signs the resulting image with Sigstore using the runner host identity.

<details><summary>Answer</summary>

**A.** Rootless BuildKit runs without root user privileges, neutralizing kernel vulnerability exploitation vectors associated with root-privileged daemon socket sharing.

- Why not B: BuildKit still performs the build through its worker; compressing and pushing an image is a separate registry step and is not the rootless security property.
- Why not C: Rootless BuildKit deliberately avoids the host Docker socket; mounting that socket is the legacy daemon-sharing path that rootless builds replace.
- Why not D: Rootless BuildKit builds images; image signing is a separate Cosign step using an explicit identity or OIDC token.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#53-modern-secure-image-building-rootless-buildkit-kaniko-and-buildah), https://docs.gitlab.com/ci/docker/using_docker_build.html

</details>

### Q-GLCI-029 · D3 · difficulty 2 · scenario

An enterprise runner cluster in Kubernetes experiences severe pod scheduling delays during peak hours because jobs request static runner pods. How can runner responsiveness and resource efficiency be optimized?

- A) Set up cluster autoscaling combined with GitLab Runner Kubernetes executor ephemeral pod provisioning (`pod_selector` and concurrency tuning).
- B) Pre-provision one static runner pod per project so each project always has dedicated capacity.
- C) Reduce runner concurrency to one so the Kubernetes scheduler can place pods more predictably.
- D) Switch every job to `when: manual` so pods are created only after approval.

<details><summary>Answer</summary>

**A.** Configuring the GitLab Runner Kubernetes executor to dynamically provision ephemeral pods on demand leverages Kubernetes cluster autoscaling for efficient queue management.

- Why not B: Permanent static pods per project reproduce the idle capacity and scheduling delay the scenario describes.
- Why not C: Lowering concurrency reduces throughput and does not add ephemeral pod capacity.
- Why not D: Manual jobs delay work without making pod provisioning responsive or efficient.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#61-runner-job-polling-and-dispatch-engine), https://docs.gitlab.com/runner/executors/kubernetes.html

</details>

### Q-GLCI-030 · D3 · difficulty 3 · ordering

Order the steps of a GitLab Runner job acquisition and execution cycle:

1. Runner polls GitLab server via long-polling API.
2. Runner receives job payload and provisions executor container/pod.
3. Runner clones git repository and executes script steps.
4. Runner uploads job logs, artifacts, and status (success/failure) back to GitLab.

- A) 2 -> 1 -> 3 -> 4
- B) 1 -> 2 -> 3 -> 4
- C) 1 -> 3 -> 2 -> 4
- D) 4 -> 3 -> 2 -> 1

<details><summary>Answer</summary>

**B.** Polling occurs first (1), followed by job acquisition and container provisioning (2), repository cloning and script execution (3), and final status/artifact upload (4).

- Why not A: Provisions the executor before polling for work; the runner must poll and acquire the job before it can provision an executor.
- Why not C: Clones and runs the script before receiving the job payload and provisioning the executor; payload acquisition must precede execution.
- Why not D: Starts with log and artifact upload and ends with polling, reversing the acquisition cycle.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#61-runner-job-polling-and-dispatch-engine), https://docs.gitlab.com/runner/

</details>

### Q-GLCI-031 · D3 · difficulty 2 · single

What is the purpose of runner tags (e.g., `tags: [linux, GPU]`) in GitLab CI/CD?

- A) To encrypt environment variables injected into the job.
- B) To declare which artifact paths are uploaded after the job succeeds.
- C) To match jobs to specific runners or runner pools capable of executing specialized hardware or software requirements.
- D) To name the temporary branch GitLab creates for merge request pipelines.

<details><summary>Answer</summary>

**C.** Tags route jobs to specific runners possessing matching capabilities (such as GPU nodes, specialized OS environments, or internal network access).

- Why not A: Variable encryption and masking are controlled by variable settings, not by runner tags.
- Why not B: Artifact paths are configured with `artifacts:paths`, not runner tags.
- Why not D: Temporary merge request branch naming comes from source refs and pipeline metadata, not from runner tags.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#61-runner-job-polling-and-dispatch-engine), https://docs.gitlab.com/ci/yaml/#tags

</details>

### Q-GLCI-032 · D3 · difficulty 2 · single

What happens to a GitLab Runner that authenticates with a runner authentication token (`glrt-`) when that token is revoked or rotated?

- A) Already-registered runners using the revoked token continue polling indefinitely until the host is rebooted.
- B) GitLab converts the runner to a shared instance runner and leaves its queue intact.
- C) Only the runner's tags are cleared while job polling continues with the old token.
- D) New job authentication with the revoked authentication token fails, and the runner must be configured with the new token before it can poll for jobs again.

<details><summary>Answer</summary>

**D.** Runner authentication tokens (`glrt-`) authenticate the runner to GitLab; revoking or rotating one requires updating the runner configuration before polling resumes. Revoking a legacy registration token does not de-authenticate already-registered runners, which is why the authentication token is the correct control.

- Why not A: The revoked token no longer authenticates poll requests.
- Why not B: Token revocation does not change runner scope or type.
- Why not C: Tags are metadata and do not substitute for authentication.
- Ref: [modules/04-runners-executors-and-container-builds.md](../modules/04-runners-executors-and-container-builds.md#61-runner-job-polling-and-dispatch-engine), https://docs.gitlab.com/runner/register/

</details>

---

## Domain 4: Quality Gates, Matrix Parallelism, Flaky Tests & Merge Trains (9 Questions)

### Q-GLCI-033 · D4 · difficulty 2 · single

What is the primary benefit of using `parallel: matrix` in GitLab CI/CD?

- A) It automatically provisions one runner per matrix entry without respecting configured concurrency limits.
- B) It generates combinatorial job variants across multiple environmental axes (e.g., Node versions, OS platforms) from a single job template.
- C) It runs matrix jobs sequentially so they can share a single persistent workspace.
- D) It skips stages for matrix jobs so they do not wait for earlier stage barriers.

<details><summary>Answer</summary>

**B.** Matrix parallelism multiplies job execution across specified parameter sets (e.g., OS and browser combinations), reducing YAML duplication.

- Why not A: Matrix jobs remain subject to runner concurrency and runner capacity; matrix does not create unlimited runners.
- Why not C: Matrix jobs run as separate jobs, often in parallel on different runners, and do not share a workspace.
- Why not D: Matrix jobs still belong to the job's stage; bypassing stage order requires `needs`, not `parallel: matrix`.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#2-parallel-execution-and-test-matrix-parallelism), https://docs.gitlab.com/ci/yaml/#parallelmatrix

</details>

### Q-GLCI-034 · D4 · difficulty 3 · scenario

An engineering team is plagued by "flaky" integration tests that fail intermittently due to external network latency. Rerunning failed jobs manually slows down delivery. How should this be handled robustly in GitLab CI/CD?

- A) Set `allow_failure: true` on the flaky integration test jobs so pipelines no longer block on transient failures.
- B) Increase runner memory and CPU so external network latency cannot cause timeouts.
- C) Configure automatic job retries using the `retry` keyword while investigating and quarantining flaky tests.
- D) Move all integration tests to a nightly schedule so merge request pipelines stop running them.

<details><summary>Answer</summary>

**C.** The `retry` keyword automatically re-runs transient job failures, while test telemetry identifies and quarantines flaky tests.

- Why not A: `allow_failure` hides the failures instead of retrying transient errors or quarantining flaky tests.
- Why not B: More hardware does not remove external dependency latency or test flakiness.
- Why not D: Nightly scheduling delays feedback and still leaves flaky failures unresolved.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#93-flaky-test-retry-cascades-hiding-production-race-conditions), https://docs.gitlab.com/ci/yaml/#retry

</details>

### Q-GLCI-035 · D4 · difficulty 2 · single

How does GitLab process JUnit test report XML files generated during test execution?

- A) It stores the XML as a build artifact only and ignores it for merge request views unless a separate dashboard job parses it.
- B) It converts JUnit XML into a JUnit report artifact that must be downloaded manually before failures appear.
- C) It parses only the last test suite in each file and reports prior suites as skipped.
- D) It parses the XML to display test failure summaries, trends, and failed test tabs directly in the Merge Request UI.

<details><summary>Answer</summary>

**D.** GitLab ingests JUnit XML reports (`artifacts:reports:junit`) to render test failure summaries directly in Merge Requests for fast triage.

- Why not A: JUnit reports are parsed by GitLab and surfaced in merge request views; they are not opaque artifacts only.
- Why not B: GitLab parses JUnit XML automatically rather than requiring manual download.
- Why not C: GitLab ingests all suites in the report, not only the last one.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#92-malformed-junit-xml-causing-silent-report-dropping), https://docs.gitlab.com/ci/yaml/artifacts_reports.html#artifactsreportsjunit

</details>

### Q-GLCI-036 · D4 · difficulty 3 · single

What is a Merge Train in GitLab, and what problem does it solve?

- A) An automated queuing mechanism that tests multiple merge requests sequentially against the target branch HEAD plus the preceding queued merge requests (speculative merged results) to prevent broken master builds caused by race conditions.
- B) A scheduled nightly branch that batches releases into a single deploy after all merge requests are approved.
- C) A merge request approval rule that requires two reviewers before the merge button is enabled.
- D) A feature-branch workflow that rebases every open branch onto main hourly.

<details><summary>Answer</summary>

**A.** Merge trains queue approved merge requests and test them in order against the target branch HEAD, ensuring that concurrent merges do not break main.

- Why not B: A nightly release batch is a deployment cadence, not sequential merge verification.
- Why not C: Reviewer approval rules govern who can merge, not whether merged code is tested sequentially.
- Why not D: Hourly rebasing changes branch history but does not test merge requests against the target HEAD.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#5-merge-trains-concurrency-and-merge-request-approval-policies), https://docs.gitlab.com/ci/pipelines/merge_trains/

</details>

### Q-GLCI-037 · D4 · difficulty 2 · single

How is code coverage percentage parsed and displayed in GitLab Merge Requests?

- A) Coverage is imported from a sidecar metrics exporter configured in the runner's `config.toml`.
- B) GitLab parses job logs using regular expressions defined in the `coverage` keyword.
- C) Coverage is computed by a server-side job that executes the project's source files and test files.
- D) Coverage is only shown in the job log and cannot be surfaced in merge requests.

<details><summary>Answer</summary>

**B.** The `coverage` keyword uses regex to extract test coverage figures from job output logs, displaying coverage trends in MR widgets.

- Why not A: Coverage parsing is a GitLab server-side `coverage` regex over job logs; runners do not need a sidecar exporter.
- Why not C: GitLab does not execute source or tests to compute coverage; tests run in jobs and emit logs.
- Why not D: GitLab displays coverage in merge request widgets and trends when parsed from job logs.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#3-test-reporting-ingestion-junit-xml-cobertura-and-code-coverage), https://docs.gitlab.com/ci/yaml/#coverage

</details>

### Q-GLCI-038 · D4 · difficulty 2 · multi

Which quality gate artifacts are natively parsed by GitLab CI/CD? (Select all that apply)

- A) JUnit test reports (`artifacts:reports:junit`)
- B) SARIF static-analysis logs (`artifacts:reports:sarif`)
- C) Code quality reports (`artifacts:reports:codequality`)
- D) Security vulnerability reports (`artifacts:reports:sast`)

<details><summary>Answer</summary>

**A, C, D.** GitLab natively parses JUnit test reports, code quality JSON, and security scanning (SAST, secret detection, container scanning) reports.

- Why not B: SARIF is not a GitLab-native report artifact keyword; the native security report is `artifacts:reports:sast` (with related scanners), alongside JUnit and code quality reports.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#1-formal-foundations-the-automated-testing-quality-gate-architecture), https://docs.gitlab.com/ci/yaml/artifacts_reports.html

</details>

### Q-GLCI-039 · D4 · difficulty 3 · scenario

Two developers merge their independent MRs into `main` within seconds of each other. Both MR pipelines passed individually, but combined they introduce a broken build on `main`. Which GitLab feature prevents this race condition?

- A) Protected branches
- B) Merge Trains
- C) Git commit signing
- D) Fork synchronization

<details><summary>Answer</summary>

**B.** Merge trains test MRs in a serial queue against the latest cumulative state of the target branch, preventing race-condition regressions on `main`.

- Why not A: Protected branches restrict who can push or merge, not the race between concurrent merges.
- Why not C: Git commit signing proves who authored a commit but does not serialize or test merges.
- Why not D: Fork synchronization updates branches between repositories but does not queue merge pipelines.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#93-flaky-test-retry-cascades-hiding-production-race-conditions), https://docs.gitlab.com/ci/pipelines/merge_trains/

</details>

### Q-GLCI-040 · D4 · difficulty 2 · single

What happens when a quality gate job fails (e.g., SAST finds a Critical vulnerability) and `allow_failure` is set to `false` (default)?

- A) The pipeline continues and merges automatically.
- B) The job is marked as a warning and the pipeline still succeeds.
- C) The pipeline status becomes failed, blocking merge execution.
- D) The failure is logged only on the job page while the merge request stays mergeable.

<details><summary>Answer</summary>

**C.** A failed mandatory quality gate job fails the pipeline and blocks merge requests from being merged until resolved.

- Why not A: A mandatory job with `allow_failure: false` fails the pipeline; the merge is blocked rather than continuing automatically.
- Why not B: A failed mandatory gate is not downgraded to a warning; only `allow_failure: true` lets the pipeline succeed.
- Why not D: A failed gate is surfaced on the pipeline and merge request status, not only on the job page, and the merge stays blocked.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#1-formal-foundations-the-automated-testing-quality-gate-architecture), https://docs.gitlab.com/ci/yaml/#allow_failure

</details>

### Q-GLCI-041 · D4 · difficulty 1 · single

What is the purpose of test report badge generation in GitLab CI?

- A) To archive raw JUnit XML from every job into a project-level build report.
- B) To generate pipeline status badges that list runner tags and executor types.
- C) To publish test coverage percentages only when a job fails.
- D) To display real-time test pass/fail status badges in README files or project dashboards.

<details><summary>Answer</summary>

**D.** Test badges provide visual status indicators (passing/failing) that can be embedded in documentation READMEs.

- Why not A: Archiving raw JUnit XML is a test report artifact function, not badge generation.
- Why not B: Pipeline badges report pipeline status; they do not list runner tags.
- Why not C: Coverage reporting surfaces coverage values independently of pass/fail badges.
- Ref: [modules/05-testing-quality-gates-and-merge-trains.md](../modules/05-testing-quality-gates-and-merge-trains.md#3-test-reporting-ingestion-junit-xml-cobertura-and-code-coverage), https://docs.gitlab.com/user/project/badges/

</details>

---

## Domain 5: Software Supply-Chain Security: SBOMs, Keyless Cosign v3 Signing & SLSA Provenance (13 Questions)

### Q-GLCI-042 · D5 · difficulty 2 · single

What is a Software Bill of Materials (SBOM), and why is it critical for supply-chain security?

- A) A formal inventory containing all software components, libraries, licenses, and dependency relationships used in an application artifact.
- B) A cost inventory of cloud services and monthly spend consumed by the application.
- C) The release changelog and contributor credits for a version.
- D) A backup and restore runbook for the application database.

<details><summary>Answer</summary>

**A.** An SBOM provides a machine-readable catalog of all dependencies in a software artifact, enabling rapid vulnerability impact assessment during zero-day CVE disclosures.

- Why not B: A cost inventory tracks cloud spend, not the components, dependencies, and licenses inside an artifact.
- Why not C: A changelog records changes and credits; it lacks the component dependency graph and license inventory.
- Why not D: A backup runbook describes recovery operations, not the software components in an artifact.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#3-software-bill-of-materials-sbom-cyclonedx-v16-vs-spdx-v2330), https://www.cisa.gov/sbom

</details>

### Q-GLCI-043 · D5 · difficulty 3 · scenario

A platform engineer needs to generate a CycloneDX SBOM for a built container image inside a GitLab CI job without installing heavy dependencies. Which tool and command are standard for this task?

- A) `trivy fs --scanners vuln --format table .`
- B) `syft scan oci-registry:myimage:latest -o cyclonedx-json=sbom.json`
- C) `cosign download sbom myimage:latest > sbom.json`
- D) `docker buildx imagetools inspect myimage:latest`

<details><summary>Answer</summary>

**B.** Anchore Syft (`syft scan ... -o cyclonedx-json=...`) is the industry-standard tool for generating CycloneDX and SPDX SBOMs from container images and filesystems.

- Why not A: That Trivy command scans a filesystem for vulnerabilities in table format; it does not emit a CycloneDX SBOM.
- Why not C: `cosign download sbom` downloads an attached SBOM attestation if one exists; it does not inspect the image or generate an SBOM.
- Why not D: `docker buildx imagetools inspect` prints the image manifest or index; it does not enumerate packages or produce CycloneDX.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#generating-cyclonedx-sboms-in-gitlab-ci-with-syft), https://github.com/anchore/syft

</details>

### Q-GLCI-044 · D5 · difficulty 3 · single

Which command correctly performs Cosign v3 keyless container signing authenticated via GitLab OIDC `id_tokens`?

- A) `cosign sign --private-key key.pem myimage:v1`
- B) `cosign sign --yes registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`
- C) `cosign sign --yes --identity-token="$SIGSTORE_ID_TOKEN" registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`
- D) `cosign attach attestation --predicate sbom.json --type cyclonedx registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`

<details><summary>Answer</summary>

**C.** Cosign keyless signing uses `--yes`, `--identity-token="$SIGSTORE_ID_TOKEN"` (using the active OIDC token since `CI_JOB_JWT_V2` was removed), and signs immutable `@sha256:...` digests to authenticate against Sigstore Fulcio and Rekor.

- Why not A: A static private key requires manual key management and is key-based signing, not keyless OIDC signing; the tag is also mutable rather than an immutable digest.
- Why not B: `--yes` alone does not supply an OIDC identity token in GitLab CI, so Cosign has no Fulcio identity to authenticate the keyless signing flow.
- Why not D: `cosign attach attestation` attaches an attestation such as an SBOM; it does not create a keyless signature over the image digest.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#4-keyless-sigstore-cosign-v3-architecture--oidc-federation), https://docs.sigstore.dev/cosign/signing/overview/

</details>

### Q-GLCI-045 · D5 · difficulty 2 · single

What does SLSA (Supply-chain Levels for Software Artifacts) Level 3 provenance guarantee?

- A) That every dependency in the artifact has zero known CVEs.
- B) That the artifact was produced by a reproducible build on a developer workstation.
- C) That the release was reviewed and approved by two maintainers before signing.
- D) That the build process is tamper-proof, non-falsifiable, and generated by an isolated, verifiable CI/CD platform recording all build inputs.

<details><summary>Answer</summary>

**D.** SLSA Level 3 verifies build integrity, guaranteeing that artifacts were produced by a hardened build platform from verifiable source control without tampering.

- Why not A: Dependency vulnerability scanning is an SCA/SBOM concern, not a SLSA build provenance guarantee.
- Why not B: SLSA Level 3 requires a hardened hosted build platform; developer workstation builds are lower assurance.
- Why not C: Four-eyes review is a process control; SLSA provenance attests build platform integrity and inputs, not reviewer approval.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#slsa-v10-build-track-levels), https://slsa.dev/spec/v1.0/levels

</details>

### Q-GLCI-046 · D5 · difficulty 2 · multi

Which of the following are standard SBOM output formats supported by tools like Syft and Trivy? (Select all that apply)

- A) OpenAPI 3.1 (JSON)
- B) SARIF (JSON)
- C) CycloneDX (JSON / XML)
- D) SPDX (JSON / Tag-Value)

<details><summary>Answer</summary>

**C, D.** CycloneDX and SPDX are the two global standard machine-readable SBOM formats.

- Why not A: OpenAPI describes HTTP APIs, not the components and dependencies inside an artifact.
- Why not B: SARIF carries static-analysis findings for code scanners, not an SBOM component inventory.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#3-software-bill-of-materials-sbom-cyclonedx-v16-vs-spdx-v2330), https://cyclonedx.org/specification/overview/, https://spdx.dev/use/specifications/

</details>

### Q-GLCI-047 · D5 · difficulty 3 · single

How does Sigstore Cosign keyless signing eliminate the security risks of long-lived private signing keys?

- A) By issuing ephemeral cryptographic keys valid for only a few minutes, bound to authenticated OIDC identity tokens (such as GitLab CI job tokens) and recorded in a public transparency log (Rekor).
- B) By storing long-lived signing keys in a hardware security module and rotating them quarterly.
- C) By encrypting long-lived private keys with a passphrase and storing them as CI variables.
- D) By deriving a deterministic signing key from the GitLab CI job ID so every job uses the same key.

<details><summary>Answer</summary>

**A.** Keyless signing avoids static private key leakage by issuing short-lived ephemeral keys tied to verified OIDC identity claims and logging attestations in Rekor.

- Why not B: HSM-backed keys remain long-lived static keys and do not provide OIDC-bound ephemeral identity or Rekor transparency entries.
- Why not C: Encrypted static keys still require secret distribution and rotation and lack short-lived OIDC binding.
- Why not D: Deterministic shared keys are long-lived and leak across jobs; keyless signing uses per-signing ephemeral keys bound to OIDC identity.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#4-keyless-sigstore-cosign-v3-architecture--oidc-federation), https://docs.sigstore.dev/cosign/signing/overview/

</details>

### Q-GLCI-048 · D5 · difficulty 2 · scenario

An auditor requests proof that a production container deployment in Kubernetes was built from exact commit `abc1234` in the official GitLab repository without manual interference. What artifact satisfies this requirement?

- A) A CI job log showing `git rev-parse HEAD` next to the `docker build` command.
- B) A verified SLSA provenance attestation signed cryptographically via Cosign linked to the GitLab CI OIDC token.
- C) A CycloneDX SBOM attached to the image listing packages and licenses.
- D) A signed Git tag on commit `abc1234` pushed by the release manager.

<details><summary>Answer</summary>

**B.** A cryptographically signed SLSA provenance attestation records exact source commit hashes, build pipelines, and repository metadata, providing non-repudiable audit proof.

- Why not A: Job logs are mutable text and do not cryptographically bind the built digest to the source and build platform.
- Why not C: An SBOM inventories components and licenses; it does not prove which commit or platform built the artifact.
- Why not D: A signed tag attests the commit object, not that the deployed image was built from it by the official pipeline.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#5-in-toto-and-slsa-v10-provenance-attestation), https://slsa.dev/spec/v1.0/provenance

</details>

### Q-GLCI-049 · D5 · difficulty 3 · single

What is the function of Aqua Security Trivy in a GitLab CI supply-chain security pipeline?

- A) To scan container images, filesystems, and SBOMs for known CVE vulnerabilities and misconfigurations.
- B) To sign container images and publish signatures to a public transparency log.
- C) To generate CycloneDX and SPDX SBOMs from container images and directories.
- D) To evaluate Kubernetes admission policies against signed provenance claims.

<details><summary>Answer</summary>

**A.** Trivy scans container images, filesystems, and SBOM documents for security vulnerabilities and IaC misconfigurations.

- Why not B: Image signing and transparency logging are Cosign/Sigstore functions, not Trivy.
- Why not C: SBOM generation is handled by Syft in this pipeline; Trivy consumes SBOMs and images for scanning.
- Why not D: Admission policy enforcement belongs to Kyverno or Sigstore policy controller, not Trivy.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#7-kubernetes-admission-enforcement-kyverno--sigstore-policy-controller), https://github.com/aquasecurity/trivy

</details>

### Q-GLCI-050 · D5 · difficulty 1 · single

What does SAST stand for in DevSecOps pipelines?

- A) Software Architecture Security Testing
- B) Static Application Security Testing
- C) Security Audit and Static Testing
- D) Standardized Application Security Testing

<details><summary>Answer</summary>

**B.** SAST stands for Static Application Security Testing, analyzing source code for security flaws without executing the program.

- Why not A: Software Architecture Security Testing describes threat modeling or design review, not SAST source-code analysis.
- Why not C: Security Audit and Static Testing is a generic audit phrase, not the DevSecOps acronym SAST.
- Why not D: Standardized Application Security Testing is a made-up expansion; SAST stands for Static Application Security Testing.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#1-threat-modeling-the-software-supply-chain), https://docs.gitlab.com/user/application_security/sast/

</details>

### Q-GLCI-051 · D5 · difficulty 2 · multi

Which security checks are categorized under Software Composition Analysis (SCA)? (Select all that apply)

- A) Measuring source-code cyclomatic complexity and branch coverage.
- B) Scanning third-party open-source library dependencies for known CVE vulnerabilities.
- C) Checking open-source licenses for compliance risks.
- D) Identifying outdated third-party package versions.

<details><summary>Answer</summary>

**B, C, D.** SCA analyzes third-party dependencies, known vulnerabilities (CVEs), and license compliance.

- Why not A: Complexity and coverage metrics measure code quality and tests, not third-party dependency composition.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#software-composition-analysis-sca--secret-detection), https://docs.gitlab.com/user/application_security/dependency_scanning/

</details>

### Q-GLCI-052 · D5 · difficulty 3 · ordering

Order the secure software supply-chain pipeline steps from code commit to cluster deployment:

1. Generate CycloneDX SBOM via Syft.
2. Scan container image and SBOM for vulnerabilities via Trivy.
3. Sign container image and attach SLSA provenance attestation via Cosign OIDC.
4. Verify signature and provenance inside Kubernetes cluster prior to admission.

- A) 1 -> 2 -> 3 -> 4
- B) 4 -> 3 -> 2 -> 1
- C) 2 -> 1 -> 3 -> 4
- D) 1 -> 3 -> 2 -> 4

<details><summary>Answer</summary>

**A.** First generate SBOM (1), scan for vulnerabilities (2), sign and attest container image (3), and finally verify signatures at admission control before deployment in Kubernetes (4).

- Why not B: Reverses the pipeline: verification cannot precede signing and scanning, and SBOM generation comes first, not last.
- Why not C: Scans before the SBOM is generated, so scanning has no generated SBOM to consume and the order is wrong.
- Why not D: Signs and attests the image before the vulnerability scan; the image should be scanned before signing and admission.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#cosign-v2-vs-v3-architecture--sbom-generation), https://slsa.dev/spec/v1.0/provenance

</details>

### Q-GLCI-053 · D5 · difficulty 2 · single

What is the purpose of the Rekor transparency log in Sigstore architecture?

- A) To hold the short-lived private keys generated during keyless signing.
- B) To act as the certificate authority that binds an OIDC identity to an ephemeral signing key.
- C) To record tamper-proof, append-only cryptographic proofs of signature issuance and attestations for public auditing.
- D) To proxy container image pulls from registries and verify layer digests.

<details><summary>Answer</summary>

**C.** Rekor provides an immutable, transparent ledger of signatures and attestations, ensuring non-repudiation and auditability in keyless signing.

- Why not A: Private keys remain ephemeral with the signer; Rekor records public transparency proofs, not private keys.
- Why not B: Fulcio issues short-lived signing certificates; Rekor is the transparency log where entries are recorded.
- Why not D: Registries store and serve images; Rekor records signature and attestation metadata.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#4-keyless-sigstore-cosign-v3-architecture--oidc-federation), https://github.com/sigstore/rekor

</details>

### Q-GLCI-054 · D5 · difficulty 3 · single

Which command uses Cosign to verify a deployed image digest was signed by a specific GitLab CI pipeline identity and issuer?

- A) `cosign verify --certificate-identity "https://gitlab.com/<group>/<project>//.gitlab-ci.yml@refs/heads/main" --certificate-issuer "https://gitlab.com" registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`
- B) `docker inspect registry.example.com/app:v1.0.0`
- C) `trivy image --secure registry.example.com/app:v1.0.0`
- D) `cosign verify --key cosign.pub registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`

<details><summary>Answer</summary>

**A.** `cosign verify` with an exact `--certificate-identity` and `--certificate-issuer` validates the signature against the expected GitLab pipeline identity and OIDC issuer on the immutable digest. A regexp such as `https://gitlab.com/.*` is too broad because `.*` accepts any identity on `gitlab.com`; note that `/*` in regex matches only zero or more literal slashes, not arbitrary repository paths.

- Why not B: Docker inspection shows image metadata but does not verify a Cosign signature.
- Why not C: Trivy scans for vulnerabilities and does not verify Cosign identity claims.
- Why not D: Verifying against a static public key checks the signature but not the expected GitLab OIDC certificate identity and issuer.
- Ref: [modules/06-supply-chain-security-sbom-cosign-slsa.md](../modules/06-supply-chain-security-sbom-cosign-slsa.md#4-keyless-sigstore-cosign-v3-architecture--oidc-federation), https://docs.sigstore.dev/cosign/verifying/verify/

</details>

---

## Domain 6: Continuous Deployment, Cloud OIDC Federation, Secrets & Monorepo Performance (12 Questions)

### Q-GLCI-055 · D6 · difficulty 2 · single

What is the purpose of `resource_group` in GitLab deployment jobs?

- A) To group container images into Kubernetes namespaces.
- B) To limit how many jobs from the group can run on runners with matching tags.
- C) To assign the group's jobs to a protected environment with mandatory approvals.
- D) To serialize job execution for a given environment, ensuring that concurrent deployments do not run simultaneously and corrupt state.

<details><summary>Answer</summary>

**D.** `resource_group` acts as a mutual exclusion lock for deployment jobs, guaranteeing that only one deployment runs at a time per environment.

- Why not A: Kubernetes namespaces are cluster-scoped resources; `resource_group` only serializes CI/CD jobs with the same group name.
- Why not B: Runner tags and concurrency limits control runner placement and capacity; `resource_group` enforces one job at a time per group.
- Why not C: Protected environments and approvals are configured on environments and rules, not by `resource_group`.
- Ref: [modules/07-deployments-environments-and-gitops-handoff.md](../modules/07-deployments-environments-and-gitops-handoff.md#implementing-the-gitops-handoff-job-in-gitlab-ci), https://docs.gitlab.com/ci/yaml/#resource_group

</details>

### Q-GLCI-056 · D6 · difficulty 3 · scenario

An engineering organization wants to eliminate static cloud credentials (long-lived AWS IAM secret keys) stored in GitLab CI/CD variables. How can they authenticate securely against AWS?

- A) Store the IAM secret key in a masked, protected CI/CD variable scoped to the production environment.
- B) Use GitLab `id_tokens` to generate OIDC JSON Web Tokens and exchange them with AWS IAM for temporary session credentials via AssumeRoleWithWebIdentity.
- C) Commit a sealed-secrets encrypted IAM key pair into the repository and decrypt it inside the job.
- D) Store an AWS access key pair in HashiCorp Vault and inject it as `AWS_SECRET_ACCESS_KEY` via the `secrets:` keyword.

<details><summary>Answer</summary>

**B.** Keyless cloud federation uses GitLab `id_tokens` to authenticate directly with cloud IAM (AWS, GCP, Azure) via OpenID Connect, eliminating long-lived secrets.

- Why not A: Masking and protection reduce exposure but keep a long-lived static IAM secret that can be copied or leaked.
- Why not C: Sealing still stores a reusable static secret in version control and requires decryption credentials in the job or cluster.
- Why not D: Moving a long-lived key to Vault improves storage but does not eliminate the static credential; OIDC federation removes it.
- Ref: [modules/08-secrets-management-and-cloud-oidc.md](../modules/08-secrets-management-and-cloud-oidc.md#1-amazon-web-services-aws-iam-oidc-federation), https://docs.gitlab.com/ci/cloud_deployment/

</details>

### Q-GLCI-057 · D6 · difficulty 2 · single

What is a Review App in GitLab?

- A) A GitLab Pages site that publishes static code review reports for each merge request.
- B) A SAST report artifact attached to the merge request that flags changed lines.
- C) An ephemeral, dynamically provisioned environment created per Merge Request to preview code changes live, automatically destroyed when the MR is merged or closed.
- D) A protected environment that requires manual approval before production deployment.

<details><summary>Answer</summary>

**C.** Review Apps spin up isolated staging environments per MR for live preview and testing, tearing down automatically upon merge or close.

- Why not A: Pages hosts static sites; it is not an ephemeral per-merge-request runtime environment.
- Why not B: SAST reports analyze code security; they do not provision preview environments.
- Why not D: Protected environments gate production deployments; Review Apps are ephemeral preview environments created per merge request.
- Ref: [modules/07-deployments-environments-and-gitops-handoff.md](../modules/07-deployments-environments-and-gitops-handoff.md#implementing-the-gitops-handoff-job-in-gitlab-ci), https://docs.gitlab.com/ci/review_apps/

</details>

### Q-GLCI-058 · D6 · difficulty 2 · multi

Which of the following systems support native OIDC JWT federation with GitLab CI/CD `id_tokens`? (Select all that apply)

- A) Amazon Web Services (AWS IAM)
- B) Google Cloud Platform (GCP Workload Identity)
- C) Microsoft Azure (Azure AD / Entra ID)
- D) HashiCorp Vault
- E) Docker Hub robot accounts using static robot tokens

<details><summary>Answer</summary>

**A, B, C, D.** AWS, GCP, Azure, and HashiCorp Vault all natively support OIDC JWT federation with GitLab `id_tokens`.

- Why not E: Docker Hub robot accounts authenticate with long-lived static robot tokens, not OIDC JWT federation.
- Ref: [modules/08-secrets-management-and-cloud-oidc.md](../modules/08-secrets-management-and-cloud-oidc.md#1-amazon-web-services-aws-iam-oidc-federation), https://docs.gitlab.com/ci/cloud_deployment/

</details>

---

### Q-GLCI-059 · D6 · difficulty 3 · scenario

A monorepo with 50 packages experiences slow pipeline runtimes because every commit triggers tests for all 50 packages regardless of which files changed. How can pipeline performance be optimized?

- A) Increase runner concurrency only while still running every job on every commit.
- B) Merge all 50 packages into one job so a single runner processes them sequentially.
- C) Replace the pipeline with a nightly full-test schedule and skip merge-request validation.
- D) Implement path-based change detection using git diff filters (`rules: changes`) or tools like `git diff --name-only` to run tests only for packages affected by the commit.

<details><summary>Answer</summary>

**D.** Path-based change detection (`rules: changes`) ensures jobs run only when relevant files are modified, optimizing monorepo pipeline performance.

- Why not A: More concurrency speeds up jobs that already run, but every commit still triggers all 50 packages' tests.
- Why not B: Merging packages into one sequential job increases wall-clock runtime and removes parallelism across packages.
- Why not C: Nightly-only testing delays merge-request feedback and still runs all packages when it does run.
- Ref: [modules/09-pipeline-performance-monorepos-and-operations.md](../modules/09-pipeline-performance-monorepos-and-operations.md#static-change-detection-ruleschanges-with-compare_to), https://docs.gitlab.com/ci/yaml/#ruleschanges

</details>

### Q-GLCI-060 · D6 · difficulty 2 · single

What is the purpose of `gitlab-ci-local` tool in a developer's workflow?

- A) To run GitLab CI/CD pipelines locally on a developer workstation for fast debugging and iteration before pushing to remote.
- B) To push branches and trigger GitLab server-side pipelines without a network connection.
- C) To manage Kubernetes cluster nodes and runner autoscaling from a developer workstation.
- D) To generate database migration files from CI job definitions.

<details><summary>Answer</summary>

**A.** `gitlab-ci-local` enables developers to execute CI/CD jobs locally on their machine, providing instant feedback without pushing commits to trigger remote runners.

- Why not B: `gitlab-ci-local` runs jobs locally and does not push branches or replace GitLab's remote pipeline trigger.
- Why not C: Cluster node and runner autoscaling are handled by cluster autoscaler and Fleeting, not a local pipeline runner.
- Why not D: It interprets `.gitlab-ci.yml` jobs; it does not generate application migrations.
- Ref: [modules/09-pipeline-performance-monorepos-and-operations.md](../modules/09-pipeline-performance-monorepos-and-operations.md#4-local-pipeline-debugging-with-gitlab-ci-local-4770), https://github.com/firecow/gitlab-ci-local

</details>

### Q-GLCI-061 · D6 · difficulty 3 · single

How does GitLab CI/CD integrate with an external HashiCorp Vault server to inject secrets into jobs at runtime?

- A) By mirroring Vault secret values into project-level CI/CD variables referenced from `.gitlab-ci.yml`.
- B) By securely fetching secrets at runtime using OIDC JWT authentication or Vault secrets provider syntax (`secrets: vault: ...`), keeping secrets out of git and CI variables.
- C) By mounting Vault's storage backend as a shared NFS volume into every job container.
- D) By publishing Vault secrets as repository artifacts that jobs download with `dependencies`.

<details><summary>Answer</summary>

**B.** GitLab CI/CD's HashiCorp Vault secrets provider authenticates jobs to Vault with a JWT/OIDC token and injects the requested secrets at runtime, keeping them out of repository history and CI variables.

- Why not A: Mirroring copies secrets into GitLab variables, which is the storage pattern the integration avoids.
- Why not C: Jobs should authenticate to Vault at runtime; sharing the storage backend bypasses Vault audit and lease controls.
- Why not D: Artifacts are retained files, not dynamic short-lived secret injection.
- Ref: [modules/08-secrets-management-and-cloud-oidc.md](../modules/08-secrets-management-and-cloud-oidc.md#4-hashicorp-vault-jwtoidc-auth-engine), https://docs.gitlab.com/ci/secrets/

</details>

### Q-GLCI-062 · D6 · difficulty 2 · single

What is the function of GitOps handoff in a GitLab continuous deployment workflow?

- A) Starting a manual approval job that pauses the pipeline until an operator confirms the deployment succeeded.
- B) Uploading build artifacts to the GitLab Package Registry for each environment.
- C) Committing infrastructure or manifest changes automatically to an infrastructure repository (or ArgoCD target branch) to trigger declarative cluster synchronization.
- D) Running a second full test stage against the production environment before releasing.

<details><summary>Answer</summary>

**C.** GitOps handoff automates updates to configuration repositories, enabling declarative continuous deployment synchronized by tools like ArgoCD.

- Why not A: Manual approval pauses deployment; it is not a GitOps manifest handoff.
- Why not B: The Package Registry stores job artifacts, not declarative cluster manifests.
- Why not D: A second test stage gathers evidence but does not commit manifests to a GitOps repository.
- Ref: [modules/07-deployments-environments-and-gitops-handoff.md](../modules/07-deployments-environments-and-gitops-handoff.md#implementing-the-gitops-handoff-job-in-gitlab-ci), https://docs.gitlab.com/user/clusters/agent/gitops/

</details>

### Q-GLCI-063 · D6 · difficulty 2 · multi

Which strategies improve pipeline queue times and runner performance? (Select all that apply)

- A) Running every single job on a separate runner instance without caching.
- B) Caching package dependencies using effective cache keys (`cache: key`).
- C) Using Directed Acyclic Graphs (`needs`) to eliminate unnecessary stage delays.
- D) Autoscaling runner worker pools dynamically based on load.

<details><summary>Answer</summary>

**B, C, D.** Caching dependencies, using DAGs, and autoscaling runner pools optimize performance and reduce queue times.

- Why not A: Disabling caching and running separate uncached instances increases download times and queue pressure.
- Ref: [modules/09-pipeline-performance-monorepos-and-operations.md](../modules/09-pipeline-performance-monorepos-and-operations.md#1-pipeline-execution-models-stages-vs-needs-directed-acyclic-graph-dag), https://docs.gitlab.com/ci/pipelines/pipeline_efficiency.html

</details>

### Q-GLCI-064 · D6 · difficulty 3 · scenario

A Terraform deployment pipeline in GitLab runs concurrent plan and apply jobs across multiple branches, causing state file locking conflicts in Terraform backend storage. How should this be resolved?

- A) Use `resource_group` on Terraform deployment jobs to ensure sequential execution per environment, combined with remote state locking (e.g., AWS DynamoDB).
- B) Disable backend locking and let concurrent applies resolve conflicts automatically.
- C) Add `when: manual` to apply jobs while leaving concurrency unchanged.
- D) Use a separate state file per branch without a shared backend.

<details><summary>Answer</summary>

**A.** Combining `resource_group` serialization in GitLab CI with backend state locking prevents concurrent state modification conflicts.

- Why not B: Without backend locking, concurrent applies can corrupt state; disabling locking does not resolve lock conflicts.
- Why not C: `when: manual` requires clicks but does not serialize concurrent jobs, so two manual applies can still overlap.
- Why not D: A separate state per branch loses shared state and still permits concurrent applies from different branches to diverge.
- Ref: [modules/07-deployments-environments-and-gitops-handoff.md](../modules/07-deployments-environments-and-gitops-handoff.md#3-terraform-apply-failure-due-to-state-drift-between-plan-and-apply), https://docs.gitlab.com/ci/yaml/#resource_group

</details>

### Q-GLCI-065 · D6 · difficulty 1 · single

What is the primary purpose of defining deployment `environments` in GitLab?

- A) To assign runner tags automatically to any job that references the environment name.
- B) To enable a separate CI/CD variable scope for every branch that deploys to the environment.
- C) To require manual approval for every job in the pipeline that uses artifacts.
- D) To track deployments, monitor rollout status, view deployment history, and enable rollback capabilities per target environment (production, staging).

<details><summary>Answer</summary>

**D.** GitLab environments track deployment history, status, and health per target environment, enabling release tracking and rollback management.

- Why not A: Runner tags are configured on runners and jobs; environments do not assign tags automatically.
- Why not B: CI/CD variable scoping follows protected branches, environments, and refs; environments do not create per-branch scopes automatically.
- Why not C: Environment definitions track deployments; manual approval is configured with jobs and rules.
- Ref: [modules/07-deployments-environments-and-gitops-handoff.md](../modules/07-deployments-environments-and-gitops-handoff.md#6-protected-environments-and-multi-person-approval-gates), https://docs.gitlab.com/ci/environments/

</details>

---

### Q-GLCI-066 · D6 · difficulty 2 · scenario

A merge commit on `main` broke production. The team reverted it with `git revert -m 1`. The author then added one fix commit to the same branch and merged it again without squash. The fix is on `main`, but the rest of the feature is missing. Why?

- A) `-m 1` named the wrong parent, so the revert removed the fix.
- B) GitLab keeps a reverted branch locked until it is deleted.
- C) The first merge is still in history, so Git merges only the changes made after it; the revert must itself be reverted.
- D) The pipeline cache restored the reverted files.

<details><summary>Answer</summary>

**C.** A revert adds a commit that undoes file changes. It does not remove the merge from history, so the old branch commits count as merged.

- Why not A: Parent 1 is the target branch, which is the correct mainline here, and the fix was made after the revert.
- Why not B: GitLab has no such lock; the behaviour comes from Git.
- Why not D: A CI cache does not change the commits of a branch.
- Ref: [modules/07-deployments-environments-and-gitops-handoff.md](../modules/07-deployments-environments-and-gitops-handoff.md#reverting-a-merged-change-git-revert--m), https://docs.gitlab.com/user/project/merge_requests/revert_changes/

</details>

---

## Mock Examination

- **Question count**: 50 questions selected from the 66-question bank, matching the GitLab Certified CI/CD Associate written assessment of 50 multiple-choice questions verified on 2026-12-20 (https://www.credly.com/org/gitlab/badge/gitlab-certified-ci-cd-associate.1).
- **Time limit**: not published on the certification page (unverified); set a practice timer appropriate to your own study plan.
- **Passing score**: 75% (38 of 50 correct), matching the published 75% passing threshold.
- **Mock blueprint by domain**: D1 9 questions (Q-GLCI-001–009); D2 8 questions (Q-GLCI-013–020); D3 8 questions (Q-GLCI-023–030); D4 7 questions (Q-GLCI-033–039); D5 10 questions (Q-GLCI-042–051); D6 8 questions (Q-GLCI-055–062). The mock mixes single, multi-select, scenario, and ordering items as harder practice; the published exam description lists multiple-choice questions.

### Scoring Key & Question Breakdown

The scoring key covers the full 66-question bank; the `In Mock` column marks the 50 questions in the timed mock. Each row is generated from its question header and bold answer line, and `tools/check-questions.ts` validates that match.

| Question ID    | Domain | Type     | Difficulty | Correct Answer | Target Module | In Mock |
| :------------- | :----- | :------- | :--------- | :------------- | :------------ | :------ |
| **Q-GLCI-001** | D1     | Single   | 1          | B              | Module 01     | Yes     |
| **Q-GLCI-002** | D1     | Single   | 2          | C              | Module 01     | Yes     |
| **Q-GLCI-003** | D1     | Single   | 1          | D              | Module 01     | Yes     |
| **Q-GLCI-004** | D1     | Scenario | 2          | A              | Module 02     | Yes     |
| **Q-GLCI-005** | D1     | Multi    | 2          | A, B, D, E     | Module 01     | Yes     |
| **Q-GLCI-006** | D1     | Ordering | 3          | C              | Module 02     | Yes     |
| **Q-GLCI-007** | D1     | Single   | 2          | B              | Module 02     | Yes     |
| **Q-GLCI-008** | D1     | Single   | 1          | C              | Module 02     | Yes     |
| **Q-GLCI-009** | D1     | Scenario | 2          | D              | Module 02     | Yes     |
| **Q-GLCI-010** | D1     | Single   | 3          | A              | Module 02     | No      |
| **Q-GLCI-011** | D1     | Single   | 1          | B              | Module 01     | No      |
| **Q-GLCI-012** | D1     | Multi    | 2          | B, C, D        | Module 02     | No      |
| **Q-GLCI-013** | D2     | Single   | 2          | A              | Module 03     | Yes     |
| **Q-GLCI-014** | D2     | Scenario | 2          | C              | Module 03     | Yes     |
| **Q-GLCI-015** | D2     | Single   | 3          | D              | Module 03     | Yes     |
| **Q-GLCI-016** | D2     | Single   | 2          | A              | Module 03     | Yes     |
| **Q-GLCI-017** | D2     | Scenario | 3          | B              | Module 03     | Yes     |
| **Q-GLCI-018** | D2     | Single   | 1          | C              | Module 03     | Yes     |
| **Q-GLCI-019** | D2     | Multi    | 2          | A, B, D, E     | Module 03     | Yes     |
| **Q-GLCI-020** | D2     | Single   | 2          | C              | Module 03     | Yes     |
| **Q-GLCI-021** | D2     | Single   | 3          | D              | Module 03     | No      |
| **Q-GLCI-022** | D2     | Scenario | 2          | A              | Module 03     | No      |
| **Q-GLCI-023** | D3     | Single   | 2          | B              | Module 04     | Yes     |
| **Q-GLCI-024** | D3     | Scenario | 3          | C              | Module 04     | Yes     |
| **Q-GLCI-025** | D3     | Single   | 2          | D              | Module 04     | Yes     |
| **Q-GLCI-026** | D3     | Multi    | 2          | B, C, D, E     | Module 04     | Yes     |
| **Q-GLCI-027** | D3     | Single   | 3          | A              | Module 04     | Yes     |
| **Q-GLCI-028** | D3     | Single   | 1          | A              | Module 04     | Yes     |
| **Q-GLCI-029** | D3     | Scenario | 2          | A              | Module 04     | Yes     |
| **Q-GLCI-030** | D3     | Ordering | 3          | B              | Module 04     | Yes     |
| **Q-GLCI-031** | D3     | Single   | 2          | C              | Module 04     | No      |
| **Q-GLCI-032** | D3     | Single   | 2          | D              | Module 04     | No      |
| **Q-GLCI-033** | D4     | Single   | 2          | B              | Module 05     | Yes     |
| **Q-GLCI-034** | D4     | Scenario | 3          | C              | Module 05     | Yes     |
| **Q-GLCI-035** | D4     | Single   | 2          | D              | Module 05     | Yes     |
| **Q-GLCI-036** | D4     | Single   | 3          | A              | Module 05     | Yes     |
| **Q-GLCI-037** | D4     | Single   | 2          | B              | Module 05     | Yes     |
| **Q-GLCI-038** | D4     | Multi    | 2          | A, C, D        | Module 05     | Yes     |
| **Q-GLCI-039** | D4     | Scenario | 3          | B              | Module 05     | Yes     |
| **Q-GLCI-040** | D4     | Single   | 2          | C              | Module 05     | No      |
| **Q-GLCI-041** | D4     | Single   | 1          | D              | Module 05     | No      |
| **Q-GLCI-042** | D5     | Single   | 2          | A              | Module 06     | Yes     |
| **Q-GLCI-043** | D5     | Scenario | 3          | B              | Module 06     | Yes     |
| **Q-GLCI-044** | D5     | Single   | 3          | C              | Module 06     | Yes     |
| **Q-GLCI-045** | D5     | Single   | 2          | D              | Module 06     | Yes     |
| **Q-GLCI-046** | D5     | Multi    | 2          | C, D           | Module 06     | Yes     |
| **Q-GLCI-047** | D5     | Single   | 3          | A              | Module 06     | Yes     |
| **Q-GLCI-048** | D5     | Scenario | 2          | B              | Module 06     | Yes     |
| **Q-GLCI-049** | D5     | Single   | 3          | A              | Module 06     | Yes     |
| **Q-GLCI-050** | D5     | Single   | 1          | B              | Module 06     | Yes     |
| **Q-GLCI-051** | D5     | Multi    | 2          | B, C, D        | Module 06     | Yes     |
| **Q-GLCI-052** | D5     | Ordering | 3          | A              | Module 06     | No      |
| **Q-GLCI-053** | D5     | Single   | 2          | C              | Module 06     | No      |
| **Q-GLCI-054** | D5     | Single   | 3          | A              | Module 06     | No      |
| **Q-GLCI-055** | D6     | Single   | 2          | D              | Module 07     | Yes     |
| **Q-GLCI-056** | D6     | Scenario | 3          | B              | Module 08     | Yes     |
| **Q-GLCI-057** | D6     | Single   | 2          | C              | Module 07     | Yes     |
| **Q-GLCI-058** | D6     | Multi    | 2          | A, B, C, D     | Module 08     | Yes     |
| **Q-GLCI-059** | D6     | Scenario | 3          | D              | Module 09     | Yes     |
| **Q-GLCI-060** | D6     | Single   | 2          | A              | Module 09     | Yes     |
| **Q-GLCI-061** | D6     | Single   | 3          | B              | Module 08     | Yes     |
| **Q-GLCI-062** | D6     | Single   | 2          | C              | Module 07     | Yes     |
| **Q-GLCI-063** | D6     | Multi    | 2          | B, C, D        | Module 09     | No      |
| **Q-GLCI-064** | D6     | Scenario | 3          | A              | Module 07     | No      |
| **Q-GLCI-065** | D6     | Single   | 1          | D              | Module 07     | No      |
| **Q-GLCI-066** | D6     | Scenario | 2          | C              | Module 07     | No      |

### Per-Domain Score Breakdown & Remediation

GitLab publishes no official domain weights for the certification; the track weights below are derived coverage weights based on the badge skills list.

| Domain | Track Weight (derived; GitLab publishes no official domain weights) | Bank Questions | Mock Questions | Mock Passing Target | Target Remediation Module |
| :-- | :-- | :-- | :-- | :-- | :-- |
| **Domain 1: CI/CD Fundamentals & DAG** | 18% | 12 | 9 | $\ge 7 / 9$ | Modules 01, 02 |
| **Domain 2: Pipeline Composition & Components** | 16% | 10 | 8 | $\ge 6 / 8$ | Module 03 |
| **Domain 3: Runner Architecture & Autoscaling** | 16% | 10 | 8 | $\ge 6 / 8$ | Module 04 |
| **Domain 4: Quality Gates & Merge Trains** | 14% | 9 | 7 | $\ge 5 / 7$ | Module 05 |
| **Domain 5: Supply-Chain Security & Cosign** | 20% | 13 | 10 | $\ge 8 / 10$ | Module 06 |
| **Domain 6: Deployment, OIDC & Performance** | 16% | 12 | 8 | $\ge 6 / 8$ | Modules 07, 08, 09 |

Mock passing targets sum to 38 of 50 (75%).
