# GitHub Actions study path

Navigation for [the GitHub Actions track](README.md). Start with [Module 01](modules/01-events-workflows-jobs-and-runners.md), or choose a route for the task that you have now.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Events and jobs"] --> M02["02 Steps and data"]
    M02["02 Steps and data"] --> M03["03 Expressions"]
    M03["03 Expressions"] --> M04["04 Triggers and trust"]
    M04["04 Triggers and trust"] --> M05["05 Matrix, services"]
    M05["05 Matrix, services"] --> M06["06 Caches, artifacts"]
    M06["06 Caches, artifacts"] --> M07["07 Reuse"]
    M07["07 Reuse"] --> M08["08 Own actions"]
    M08["08 Own actions"] --> M09["09 Security"]
    M09["09 Security"] --> M10["10 Deployments"]
    M10["10 Deployments"] --> M11["11 Runners, governance"]
    M11["11 Runners, governance"] --> M12["12 Operation, cost"]
```

- **After Modules 01–03:** you can write a workflow whose required check does not lie. Run `npm run demo:e2e`, then remove `always()` from the gate in a copy of [ci.yml](examples/shop/.github/workflows/ci.yml) and say what changes.
- **After Modules 04–06:** you can choose the right event, test many versions and pass files. Run `npm run test:ts` and change a rule in [matrix-jobs.ts](examples/lib/matrix-jobs.ts) until a test fails.
- **After Modules 07–09:** you can share pipelines, release an action and defend both. Correct the files in `examples/insecure` until zizmor is silent.
- **After Modules 10–12:** you can deploy safely and run the platform of an organization. Run `npm run test:tla`, then take [the mock exam](exams/gh-200.md#mock-exam).

## Mastery Ladder

| Module | Fundamental | Advanced | Expert and niche | Study cases |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-events-workflows-jobs-and-runners.md) | Event, job, runner | Checks, fresh machines | [A label that moves](modules/01-events-workflows-jobs-and-runners.md#expert-and-niche-boundary-cases) | [The file that was built and then missing](modules/01-events-workflows-jobs-and-runners.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-steps-shells-and-data.md) | Outputs, variables | `pipefail`, delimiters, masks | [One value becomes two outputs](modules/02-steps-shells-and-data.md#expert-and-niche-boundary-cases) | [The test run that was always green](modules/02-steps-shells-and-data.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-expressions-and-conditions.md) | Contexts, conditions | Gates, status functions | [An old skip far away](modules/03-expressions-and-conditions.md#expert-and-niche-boundary-cases) | [The gate that opened the door](modules/03-expressions-and-conditions.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-triggers-and-pull-request-trust.md) | Events, filters | Privileged runs, two workflows | [The checkout of a fork](modules/04-triggers-and-pull-request-trust.md#expert-and-niche-boundary-cases) | [The filter that blocked the documentation](modules/04-triggers-and-pull-request-trust.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-matrix-containers-and-services.md) | Axes, services | `include`, dynamic matrix | [Two entries for one new job](modules/05-matrix-containers-and-services.md#expert-and-niche-boundary-cases) | [The one red test that cancelled the others](modules/05-matrix-containers-and-services.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-caches-and-artifacts.md) | Key, artifact | Scopes, `cache-mode`, build once | [A near entry before an exact one](modules/06-caches-and-artifacts.md#expert-and-niche-boundary-cases) | [The cache that never helped](modules/06-caches-and-artifacts.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-reusing-workflows.md) | Composite, reusable | Rights, versions, templates | [A caller that cancels itself](modules/07-reusing-workflows.md#expert-and-niche-boundary-cases) | [The deploy that lost its variables](modules/07-reusing-workflows.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-writing-and-releasing-actions.md) | `action.yml`, inputs | Bundles, tests, immutable releases | [A name with a hyphen](modules/08-writing-and-releasing-actions.md#expert-and-niche-boundary-cases) | [The limit that was never checked](modules/08-writing-and-releasing-actions.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-security.md) | Token, injection | Lock file, OpenID Connect, proof of origin | [A star in the trust](modules/09-security.md#expert-and-niche-boundary-cases) | [The role that trusted everybody](modules/09-security.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-deployments-and-concurrency.md) | Environments, groups | Queue, order of versions | [The version in between](modules/10-deployments-and-concurrency.md#expert-and-niche-boundary-cases) | [The old version after the new one](modules/10-deployments-and-concurrency.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-runners-and-governance.md) | Kinds of runners, groups | Ephemeral runners, ARC, policies | [Labels that nobody has](modules/11-runners-and-governance.md#expert-and-niche-boundary-cases) | [The runner with a memory](modules/11-runners-and-governance.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-operation-limits-and-cost.md) | Logs, limits | Cost, second attempts, migration | [A second attempt has old rights](modules/12-operation-limits-and-cost.md#expert-and-niche-boundary-cases) | [Forty jobs that were faster and too expensive](modules/12-operation-limits-and-cost.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-Be-Done Routes

- **Write a first pipeline:** [Module 01 §3](modules/01-events-workflows-jobs-and-runners.md#3-the-first-workflow), then [Module 02 §2](modules/02-steps-shells-and-data.md#2-the-shell) and [Module 03 §4](modules/03-expressions-and-conditions.md#4-conditions-between-jobs).
- **A pull request waits forever for a check:** [Module 04 §3](modules/04-triggers-and-pull-request-trust.md#3-filters).
- **A public project with forks:** [Module 04 §5](modules/04-triggers-and-pull-request-trust.md#5-pull-requests-from-strangers), then [Module 09 §3](modules/09-security.md#3-text-that-becomes-code).
- **An old version went live:** [Module 10 §4](modules/10-deployments-and-concurrency.md#4-which-group-for-which-work).
- **Remove the keys of the cloud:** [Module 09 §5](modules/09-security.md#5-secrets-or-better-none).
- **The same pipeline in fifty repositories:** [Module 07 §1](modules/07-reusing-workflows.md#1-formal-definition), then [Module 11 §5](modules/11-runners-and-governance.md#5-rules-for-an-organization).
- **The bill is too high:** [Module 12 §4](modules/12-operation-limits-and-cost.md#4-cost).
- **Renew old workflows:** [Module 12 §6](modules/12-operation-limits-and-cost.md#6-then-vs-now).
- **Prepare for GH-200:** [the coverage matrix](exams/README.md), all modules, then [the question bank](exams/gh-200.md).

## Ownership Boundaries

| Topic | Where it is taught |
| :-- | :-- |
| Workflows, events, matrix, caches, own actions, runners, policies of GitHub Actions | This track |
| Pipelines on GitLab, signing with cosign, SBOM and the SLSA levels in general | Optional reading: [GitLab CI/CD](../gitlab-ci/README.md) |
| Pipelines with an own controller | Optional reading: [Jenkins](../jenkins/README.md) |
| Images and containers | Optional reading: [Containers](../containers/README.md) |
| Pods, operators and permissions in a cluster | Optional reading: [Kubernetes](../kubernetes/README.md) |
| Branches, tags and hooks | Optional reading: [Git](../git/README.md) |

## Navigation Hygiene

- Each module links to the previous and the next one in its Continuity section.
- A link that leaves the track is marked as optional reading.
- A renamed heading changes its anchor. Run `npm run lint:links` at the root of the repository after each change.
