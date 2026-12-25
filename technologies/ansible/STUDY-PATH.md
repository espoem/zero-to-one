# Ansible study path

Navigation for [the Ansible track](README.md). Start with [Module 01](modules/01-desired-state-and-idempotence.md), or choose a route for the task that you have now.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Desired state"] --> M02["02 Inventory"]
    M02["02 Inventory"] --> M03["03 Configuration"]
    M03["03 Configuration"] --> M04["04 Variables"]
    M04["04 Variables"] --> M05["05 Templates"]
    M05["05 Templates"] --> M06["06 Handlers"]
    M06["06 Handlers"] --> M07["07 Roles"]
    M07["07 Roles"] --> M08["08 Batches"]
    M08["08 Batches"] --> M09["09 Secrets"]
    M09["09 Secrets"] --> M10["10 Checks"]
    M10["10 Checks"] --> M11["11 Own modules"]
    M11["11 Own modules"] --> M12["12 Operation"]
    M12["12 Operation"] --> M13["13 Linux and EX294"]
```

The commands below run in `examples/python`.

- **After Modules 01–03:** you can say which hosts a task reaches and what it changes. Run `uv run pytest test_01_idempotence.py test_02_inventory.py test_03_configuration.py`.
- **After Modules 04–07:** you can write a role that others use without reading its code. Run `uv run pytest test_04_variables.py test_05_templates.py test_06_handlers.py test_07_roles.py`.
- **After Modules 08–10:** you can release without an outage. Run `uv run pytest test_08_execution.py test_09_secrets.py test_10_quality.py`, and then [the demo](examples/python/demo/README.md).
- **After Modules 11–13:** you can extend Ansible, run it for a team and prepare for EX294. Run `npm run test:integration` in the folder of the track.

## Mastery Ladder

| Module | Fundamental | Advanced | Expert and niche | Study cases |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-desired-state-and-idempotence.md) | Desired state, ad hoc commands | `creates`, `changed_when` | [Two rights to one line; a change by hand](modules/01-desired-state-and-idempotence.md#expert-and-niche-boundary-cases) | [The growing line; the summary that is never green](modules/01-desired-state-and-idempotence.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-inventory-groups-and-patterns.md) | Groups, patterns | Order of groups, dynamic sources | [Priority against depth; a limit without a match](modules/02-inventory-groups-and-patterns.md#expert-and-niche-boundary-cases) | [The green run without hosts; the renamed group](modules/02-inventory-groups-and-patterns.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-configuration-plays-and-connections.md) | Plays, configuration | Connections, rights | [A variable wins over an option; unreachable and failed](modules/03-configuration-plays-and-connections.md#expert-and-niche-boundary-cases) | [The ignored configuration; the check turned off](modules/03-configuration-plays-and-connections.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-variables-facts-and-precedence.md) | Precedence, facts | Late evaluation, types | [Extra variable against rollback; text instead of a boolean](modules/04-variables-facts-and-precedence.md#expert-and-niche-boundary-cases) | [The merged dictionary; the fixed value](modules/04-variables-facts-and-precedence.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-templates-loops-and-conditions.md) | Templates, loops | `validate`, trusted text | [Empty is not undefined; a check against the old file](modules/05-templates-loops-and-conditions.md#expert-and-niche-boundary-cases) | [One server in the load balancer; a nightly restart](modules/05-templates-loops-and-conditions.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-handlers-blocks-and-failures.md) | Handlers, blocks | Lost notifications, `failed_when` | [The change without a restart; a healthy code with a bad answer](modules/06-handlers-blocks-and-failures.md#expert-and-niche-boundary-cases) | [The old certificate; the rollback that looked like a success](modules/06-handlers-blocks-and-failures.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-roles-and-collections.md) | Roles, collections | Include against import, argument specification | [An include hides its tasks; a wrong type stops early](modules/07-roles-and-collections.md#expert-and-niche-boundary-cases) | [The tag that ran nothing; the role that changed overnight](modules/07-roles-and-collections.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-strategies-batches-and-delegation.md) | Forks, strategies | Rolling updates, delegation, `async` | [The limit is reached, not exceeded; foreign facts](modules/08-strategies-batches-and-delegation.md#expert-and-niche-boundary-cases) | [The repeated migration; all servers without the service](modules/08-strategies-batches-and-delegation.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-secrets-and-vault.md) | Vault | Masked output, traces on the host | [A transformed secret; an old copy after a new password](modules/09-secrets-and-vault.md#expert-and-niche-boundary-cases) | [The new password; the log of the pipeline](modules/09-secrets-and-vault.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-checks-lint-and-molecule.md) | Lint, check mode | Molecule, idempotence test | [A misspelled option; a trial breaks on a skipped command](modules/10-checks-lint-and-molecule.md#expert-and-niche-boundary-cases) | [The role that only worked once; the trial that proved nothing](modules/10-checks-lint-and-molecule.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-own-modules-and-plugins.md) | Kinds of plugins | Module with check mode, filter, callback | [A broken file; an option that depends on another](modules/11-own-modules-and-plugins.md#expert-and-niche-boundary-cases) | [The module that lied; the missing package](modules/11-own-modules-and-plugins.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-operation-at-scale.md) | Speed, caches | Execution environments, drift | [Drift without an alarm; a deleted task](modules/12-operation-at-scale.md#expert-and-niche-boundary-cases) | [It works on my laptop; the forgotten administrator](modules/12-operation-at-scale.md#study-cases-common-failure-modes-vs-production-practice) |
| [13](modules/13-linux-administration-and-ex294.md) | Packages, users, services | Disks, SELinux, the exam | [The second schedule; a password that changes each night](modules/13-linux-administration-and-ex294.md#expert-and-niche-boundary-cases) | [The user without his groups; fine until the restart](modules/13-linux-administration-and-ex294.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-Be-Done Routes

- **Release without an outage:** [Module 08 §3](modules/08-strategies-batches-and-delegation.md#3-rolling-updates), then [Module 06 §4](modules/06-handlers-blocks-and-failures.md#4-blocks) and the demo.
- **A value is not the one you expect:** [Module 04 §1](modules/04-variables-facts-and-precedence.md#1-formal-definition), then [Module 02 §3](modules/02-inventory-groups-and-patterns.md#3-order-of-the-groups).
- **A secret is in a log:** [Module 09 §4](modules/09-secrets-and-vault.md#4-masked-output).
- **A run is too slow:** [Module 12 §2](modules/12-operation-at-scale.md#2-less-waiting).
- **Update from an old version:** [Module 12 §5](modules/12-operation-at-scale.md#5-version-history), then the parts "Then vs now" in each module.
- **Prepare for EX294:** Modules 01 to 07, 09 and 13, then [the question bank](exams/ex294.md).

## Ownership Boundaries

| Topic | Where it is taught |
| :-- | :-- |
| Playbooks, inventory, roles, collections, Vault, rolling updates, own modules | This track |
| Creating infrastructure with a state file | Optional reading: [Terraform](../terraform/README.md) |
| Images and containers | Optional reading: [Containers](../containers/README.md) |
| Pipelines that start a playbook | Optional reading: [GitLab CI/CD](../gitlab-ci/README.md) |

## Navigation Hygiene

- Each module links to the previous and the next one in its Continuity section.
- A link that leaves the track is marked as optional reading.
- A renamed heading changes its anchor. Run `npm run lint:links` at the root of the repository after each change.
