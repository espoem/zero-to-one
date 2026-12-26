# GitHub Actions: exam format and coverage

## 1. The exam

[GH-200 GitHub Actions](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/gh-200) is an exam of GitHub and Microsoft. This page follows the skills measured as of January 2026, read on 2026-12-26. The exam lasts 100 minutes, is proctored and may have interactive parts. 700 points are needed. The number of questions is not published. The exam names no version, because the service has none.

## 2. Coverage

| Domain | Weight | Modules | Questions | Status |
| :-- | :-- | :-- | :-- | :-- |
| Author and manage workflows | 20–25 % | [01](../modules/01-events-workflows-jobs-and-runners.md), [02](../modules/02-steps-shells-and-data.md), [03](../modules/03-expressions-and-conditions.md), [04](../modules/04-triggers-and-pull-request-trust.md), [05](../modules/05-matrix-containers-and-services.md), [06](../modules/06-caches-and-artifacts.md), [07](../modules/07-reusing-workflows.md), [10](../modules/10-deployments-and-concurrency.md), [11](../modules/11-runners-and-governance.md) | Q-GH200-001 to Q-GH200-015 | ✅ |
| Consume and troubleshoot workflows | 15–20 % | [03](../modules/03-expressions-and-conditions.md), [04](../modules/04-triggers-and-pull-request-trust.md), [06](../modules/06-caches-and-artifacts.md), [07](../modules/07-reusing-workflows.md), [12](../modules/12-operation-limits-and-cost.md) | Q-GH200-016 to Q-GH200-027 | ✅ |
| Author and maintain actions | 15–20 % | [02](../modules/02-steps-shells-and-data.md), [08](../modules/08-writing-and-releasing-actions.md) | Q-GH200-028 to Q-GH200-039 | ✅ |
| Manage GitHub Actions for the enterprise | 20–25 % | [07](../modules/07-reusing-workflows.md), [09](../modules/09-security.md), [11](../modules/11-runners-and-governance.md) | Q-GH200-040 to Q-GH200-054 | 🟡 |
| Secure and optimize automation | 10–15 % | [06](../modules/06-caches-and-artifacts.md), [09](../modules/09-security.md), [10](../modules/10-deployments-and-concurrency.md), [11](../modules/11-runners-and-governance.md), [12](../modules/12-operation-limits-and-cost.md) | Q-GH200-055 to Q-GH200-062 | ✅ |

The row with 🟡 is taught completely, but it needs an organization, so you cannot practise it with the examples of this track. A free organization on GitHub is enough for the basic settings; runner groups of your own and the enterprise level need a paid plan.

The objectives of each domain and where they are taught:

**Author and manage workflows**

- Triggers: events, schedules, manual start with inputs, webhooks, calls: [04](../modules/04-triggers-and-pull-request-trust.md), [07](../modules/07-reusing-workflows.md). Example: `shop/.github/workflows`.
- Jobs, steps, conditions, dependencies: [01](../modules/01-events-workflows-jobs-and-runners.md), [02](../modules/02-steps-shells-and-data.md), [03](../modules/03-expressions-and-conditions.md). Example: `run-step.test.ts`, `job-graph.test.ts`.
- Runners, containers and service containers in a workflow: [05](../modules/05-matrix-containers-and-services.md), [11](../modules/11-runners-and-governance.md). Example: `shop/.github/workflows/integration.yml`.
- Matrix with `include`, `exclude`, `fail-fast`, `max-parallel`: [05](../modules/05-matrix-containers-and-services.md). Example: `matrix-jobs.test.ts`.
- YAML anchors and aliases, merges: [07](../modules/07-reusing-workflows.md). No example here.
- Contexts, expressions, variables, environment files, summaries: [02](../modules/02-steps-shells-and-data.md), [03](../modules/03-expressions-and-conditions.md). Example: `expressions.test.ts`.
- Caches, artifacts, outputs, badges, protection of environments: [01](../modules/01-events-workflows-jobs-and-runners.md), [06](../modules/06-caches-and-artifacts.md), [10](../modules/10-deployments-and-concurrency.md). Example: `cache-lookup.test.ts`.

**Consume and troubleshoot workflows**

- Reading triggers, runs, logs, matrix results and debug logs: [12](../modules/12-operation-limits-and-cost.md). Example: `demo/demo.test.ts`.
- Failed, skipped and missing runs; second attempts: [03](../modules/03-expressions-and-conditions.md), [04](../modules/04-triggers-and-pull-request-trust.md), [12](../modules/12-operation-limits-and-cost.md). Example: `job-graph.test.ts`.
- Artifacts and logs by page and API, retention: [06](../modules/06-caches-and-artifacts.md). No example here.
- Templates, reusable workflows and composite actions: use and difference: [07](../modules/07-reusing-workflows.md). Example: `shop/.github/workflows/build.yml`.
- Disabling and deleting workflows: [12](../modules/12-operation-limits-and-cost.md). No example here.

**Author and maintain actions**

- Types of actions, metadata, inputs and outputs: [08](../modules/08-writing-and-releasing-actions.md). Example: `size-limit.test.ts`.
- Troubleshooting of actions, exit codes, annotations: [02](../modules/02-steps-shells-and-data.md), [08](../modules/08-writing-and-releasing-actions.md). Example: `size-limit.test.ts`.
- Distribution, Marketplace, versions, immutable releases: [08](../modules/08-writing-and-releasing-actions.md). No example here.

**Manage GitHub Actions for the enterprise**

- Sharing actions and workflows, access, templates: [07](../modules/07-reusing-workflows.md), [11](../modules/11-runners-and-governance.md). No example here.
- Policies for actions and workflows: [11](../modules/11-runners-and-governance.md). No example here.
- Hosted, larger and self-hosted runners, groups, IP allow lists, tool cache: [11](../modules/11-runners-and-governance.md). No example here.
- Secrets and variables of the organization, repository and environment, also by API: [09](../modules/09-security.md), [11](../modules/11-runners-and-governance.md). No example here.

**Secure and optimize automation**

- Environments and approvals: [10](../modules/10-deployments-and-concurrency.md). Example: `shop/.github/workflows/deploy.yml`.
- Script injection, permissions of the token, tokens of Apps and people: [09](../modules/09-security.md). Example: `run-step.test.ts`, `workflows.test.ts`.
- OpenID Connect, pinned actions, attestations, policies: [09](../modules/09-security.md), [11](../modules/11-runners-and-governance.md). Example: `oidc-subject.test.ts`.
- Speed and cost: caches, retention, groups: [06](../modules/06-caches-and-artifacts.md), [10](../modules/10-deployments-and-concurrency.md), [12](../modules/12-operation-limits-and-cost.md). Example: `concurrency-group.test.ts`.

## 3. Exam delta

The documentation of December 2026 has functions that the skills of January 2026 do not name, and one case the other way round:

- `pull_request_target` is blocked in public repositories, and `actions/checkout` refuses the code of forks. The exam expects: the danger itself and the safe design with two workflows. See [04 §5](../modules/04-triggers-and-pull-request-trust.md#5-pull-requests-from-strangers).
- `cache-mode`. The exam expects: scopes, keys and eviction. See [06 §3](../modules/06-caches-and-artifacts.md#3-who-can-read-and-write).
- `$/` for the own repository. The exam expects: `./` with a checkout. See [07 §2](../modules/07-reusing-workflows.md#2-a-reusable-workflow).
- merge keys `<<`: named in the guide, not in the documentation. The exam expects: what a merge is in YAML. See [07 §4](../modules/07-reusing-workflows.md#4-anchors-and-templates).
- lock file for actions. The exam expects: pinning to a full commit. See [09 §4](../modules/09-security.md#4-the-code-of-others).
- `sub` with numbers. The exam expects: `sub` with names. See [09 §5](../modules/09-security.md#5-secrets-or-better-none).
- `queue: max`. The exam expects: one running and one waiting run. See [10 §3](../modules/10-deployments-and-concurrency.md#3-concurrency-groups).
- Actions policies for people and events. The exam expects: lists of allowed actions. See [11 §5](../modules/11-runners-and-governance.md#5-rules-for-an-organization).

## 4. Mock exam

The [question bank](gh-200.md#mock-exam) ends with a mock: 50 questions in 100 minutes with the weights of the domains, and a key.

## 5. Practice

Take [ci.yml](../examples/shop/.github/workflows/ci.yml), remove one protection, such as `always()` at the gate or `permissions`, and say what can go wrong before you run `npm run demo:e2e` or `npm run test:ts`.
