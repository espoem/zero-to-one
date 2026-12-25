# Jenkins study path

Navigation for [the Jenkins track](README.md). Start with [Module 01](modules/01-controller-agents-and-builds.md), or choose a route for the task that you have now.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Controller and agents"] --> M02["02 Declarative pipeline"]
    M02["02 Declarative pipeline"] --> M03["03 Conditions, matrix"]
    M03["03 Conditions, matrix"] --> M04["04 Agents and files"]
    M04["04 Agents and files"] --> M05["05 Multibranch"]
    M05["05 Multibranch"] --> M06["06 Credentials"]
    M06["06 Credentials"] --> M07["07 Shared libraries"]
    M07["07 Shared libraries"] --> M08["08 Saved programs"]
    M08["08 Saved programs"] --> M09["09 Safe deployments"]
    M09["09 Safe deployments"] --> M10["10 Configuration as code"]
    M10["10 Configuration as code"] --> M11["11 Security"]
    M11["11 Security"] --> M12["12 Operation"]
```

- **After Modules 01–03:** you can write a pipeline with conditions and parallel stages. Run `npm run test:scala` and change a condition in the [Jenkinsfile of the shop](examples/live/shop/Jenkinsfile) until a test fails.
- **After Modules 04–06:** you can move files, start builds for branches and use secrets with care. Start [the lab](examples/live/README.md).
- **After Modules 07–09:** you can share tested steps and deploy safely. Run `npm run test:ts` and `npm run test:tla`.
- **After Modules 10–12:** you can run a controller. Change [`jenkins.yaml`](examples/live/controller/jenkins.yaml) and run `npm run demo:e2e`.

## Mastery Ladder

| Module | Fundamental | Advanced | Expert and niche | Study cases |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-controller-agents-and-builds.md) | Controller, agent, executor | Files in `JENKINS_HOME` | [A waiting build without an agent](modules/01-controller-agents-and-builds.md#expert-and-niche-boundary-cases) | [The build that could read every password](modules/01-controller-agents-and-builds.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-declarative-pipeline.md) | Sections, steps | Quotes, `post`, options | [Two sections on one line](modules/02-declarative-pipeline.md#expert-and-niche-boundary-cases) | [The pipe that hid the failure](modules/02-declarative-pipeline.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-conditions-parallel-and-matrix.md) | Conditions, parallel | Matrix, `catchError` | [An exclude with two axes](modules/03-conditions-parallel-and-matrix.md#expert-and-niche-boundary-cases) | [The deployment of an unstable build](modules/03-conditions-parallel-and-matrix.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-agents-workspaces-and-files.md) | Labels, workspace | Stash, containers, agents for one build | [No workspace in the last section](modules/04-agents-workspaces-and-files.md#expert-and-niche-boundary-cases) | [The package from yesterday](modules/04-agents-workspaces-and-files.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-multibranch-and-triggers.md) | Scan, webhook | Trust of pull requests, other jobs | [Parameters of the first build](modules/05-multibranch-and-triggers.md#expert-and-niche-boundary-cases) | [The helpful pull request](modules/05-multibranch-and-triggers.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-credentials-and-secrets.md) | Kinds and scopes | Masking, short tokens | [Another form of the secret](modules/06-credentials-and-secrets.md#expert-and-niche-boundary-cases) | [One token for all](modules/06-credentials-and-secrets.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-shared-libraries-and-tests.md) | Structure, own step | Trust, versions, tests | [A test that is too friendly](modules/07-shared-libraries-and-tests.md#expert-and-niche-boundary-cases) | [The correction that stopped forty projects](modules/07-shared-libraries-and-tests.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-groovy-cps-and-the-sandbox.md) | Saved program | `@NonCPS`, sandbox, durability | [A value over a step](modules/08-groovy-cps-and-the-sandbox.md#expert-and-niche-boundary-cases) | [The controller at 100 percent](modules/08-groovy-cps-and-the-sandbox.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-safe-deployments.md) | Lock, milestone | Questions, way back | [A failed deployment and the older build](modules/09-safe-deployments.md#expert-and-niche-boundary-cases) | [The old version on Friday evening](modules/09-safe-deployments.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-configuration-as-code-and-plugins.md) | YAML, plugin list | Jobs as code, test of a change | [An old volume and a new image](modules/10-configuration-as-code-and-plugins.md#expert-and-niche-boundary-cases) | [The change that disappeared](modules/10-configuration-as-code-and-plugins.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-security.md) | Login, rights | Rights of builds, crumbs, script console | [A POST from a script](modules/11-security.md#expert-and-niche-boundary-cases) | [The small right that was a large one](modules/11-security.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-operation-and-upgrades.md) | Backup, updates | Load, several controllers | [A restart during a build](modules/12-operation-and-upgrades.md#expert-and-niche-boundary-cases) | [The backup that could not decrypt](modules/12-operation-and-upgrades.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-Be-Done Routes

- **Write a first pipeline:** [Module 02 §1](modules/02-declarative-pipeline.md#1-formal-definition), then [Module 03 §2](modules/03-conditions-parallel-and-matrix.md#2-conditions).
- **An old version went live:** [Module 09 §3](modules/09-safe-deployments.md#3-lock-and-milestone).
- **A strange error in Groovy:** [Module 08 §2](modules/08-groovy-cps-and-the-sandbox.md#2-what-is-saved).
- **A secret is in a log:** [Module 06 §5](modules/06-credentials-and-secrets.md#5-after-a-leak).
- **Take over an old controller:** [Module 12 §2](modules/12-operation-and-upgrades.md#2-measure), [Module 11 §1](modules/11-security.md#1-formal-definition), then [Module 10 §1](modules/10-configuration-as-code-and-plugins.md#1-formal-definition).
- **Update:** [Module 12 §4](modules/12-operation-and-upgrades.md#4-updates).
- **Prepare for an interview:** all modules, then [the question bank](exams/interview.md).

## Ownership Boundaries

| Topic | Where it is taught |
| :-- | :-- |
| Controller, pipelines, shared libraries, CPS, milestones, configuration as code | This track |
| Pipelines that are built into a forge, signing and provenance of builds | Optional reading: [GitLab CI/CD](../gitlab-ci/README.md) |
| Images and containers | Optional reading: [Containers](../containers/README.md) |
| Pods and permissions in a cluster | Optional reading: [Kubernetes](../kubernetes/README.md) |
| Branches, commits and hooks | Optional reading: [Git](../git/README.md) |

## Navigation Hygiene

- Each module links to the previous and the next one in its Continuity section.
- A link that leaves the track is marked as optional reading.
- A renamed heading changes its anchor. Run `npm run lint:links` at the root of the repository after each change.
