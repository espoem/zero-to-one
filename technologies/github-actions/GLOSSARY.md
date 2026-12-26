# GitHub Actions glossary

Terms of the [GitHub Actions track](README.md) in English and Czech. The terms follow the documentation of GitHub. Words in italics are used in Czech without a translation.

## 1. Events, workflows, jobs and runners (Module 01)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Workflow** | _Workflow_ | A YAML file in `.github/workflows` that describes jobs and the events that start them. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#1-formal-definition) |
| **Event** | **Událost** | Something in a repository, a time or a call that starts workflows. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#1-formal-definition) |
| **Workflow run** | **Běh workflow** | One execution of a workflow for one event and one commit. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#1-formal-definition) |
| **Job** | **Úloha** | A list of steps that share one runner. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#1-formal-definition) |
| **Step** | **Krok** | A shell command or an action inside of a job. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#1-formal-definition) |
| **Runner** | _Runner_ | A program that takes one job at a time and executes it. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#1-formal-definition) |
| **Status check** | **Stavová kontrola** | The result of a job at a commit, which a ruleset can require. | [Module 01](./modules/01-events-workflows-jobs-and-runners.md#5-a-result-that-people-can-use) |

## 2. Steps, shells and data (Module 02)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Exit code** | **Návratový kód** | The number with which a command ends; zero means success. | [Module 02](./modules/02-steps-shells-and-data.md#1-formal-definition) |
| **Pipefail** | _Pipefail_ | An option of the shell with which a failure anywhere in a pipe counts. | [Module 02](./modules/02-steps-shells-and-data.md#2-the-shell) |
| **Step output** | **Výstup kroku** | A named value that a step writes into `GITHUB_OUTPUT`. | [Module 02](./modules/02-steps-shells-and-data.md#4-outputs-environment-and-summary) |
| **Workflow command** | **Příkaz workflow** | A line such as `::error::` that the runner reads from the log. | [Module 02](./modules/02-steps-shells-and-data.md#5-messages-for-people) |
| **Annotation** | **Anotace** | A message at a line of a file in a pull request. | [Module 02](./modules/02-steps-shells-and-data.md#5-messages-for-people) |
| **Masking** | **Maskování** | Hiding a value in the log. | [Module 02](./modules/02-steps-shells-and-data.md#5-messages-for-people) |

## 3. Expressions and conditions (Module 03)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Expression** | **Výraz** | A text in `${{ }}` that GitHub or the runner calculates. | [Module 03](./modules/03-expressions-and-conditions.md#1-formal-definition) |
| **Context** | **Kontext** | A group of values that an expression can read, such as `github` or `needs`. | [Module 03](./modules/03-expressions-and-conditions.md#2-contexts) |
| **Status check function** | **Funkce stavu** | `success()`, `failure()`, `cancelled()` and `always()` in a condition. | [Module 03](./modules/03-expressions-and-conditions.md#3-the-hidden-success) |
| **Gate job** | **Závěrečná kontrolní úloha** | One required job that looks at the results of all others. | [Module 03](./modules/03-expressions-and-conditions.md#4-conditions-between-jobs) |

## 4. Triggers and the trust of pull requests (Module 04)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Privileged run** | **Privilegovaný běh** | A run with secrets or a token that can write. | [Module 04](./modules/04-triggers-and-pull-request-trust.md#1-formal-definition) |
| **Fork** | _Fork_ | An own copy of a repository from which strangers open pull requests. | [Module 04](./modules/04-triggers-and-pull-request-trust.md#5-pull-requests-from-strangers) |
| **Merge queue** | **Slučovací fronta** | A line in which pull requests are tested together before a merge. | [Module 04](./modules/04-triggers-and-pull-request-trust.md#2-the-common-events) |
| **Path filter** | **Filtr cest** | A rule that starts a workflow only for changes of some files. | [Module 04](./modules/04-triggers-and-pull-request-trust.md#3-filters) |
| **Pwn request** | _Pwn request_ | A pull request whose code runs in a privileged run. | [Module 04](./modules/04-triggers-and-pull-request-trust.md#5-pull-requests-from-strangers) |

## 5. Matrix, containers and services (Module 05)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Matrix** | **Matice** | Axes with values from which GitHub creates one job for each combination. | [Module 05](./modules/05-matrix-containers-and-services.md#1-formal-definition) |
| **Fail-fast** | **Okamžité ukončení při chybě** | The rule that the first failure cancels the other jobs of a matrix. | [Module 05](./modules/05-matrix-containers-and-services.md#3-failure-and-size) |
| **Service container** | **Servisní kontejner** | A container, such as a database, that lives as long as the job. | [Module 05](./modules/05-matrix-containers-and-services.md#4-services) |
| **Health check** | **Kontrola stavu** | A command that shows if a container is ready. | [Module 05](./modules/05-matrix-containers-and-services.md#4-services) |

## 6. Caches and artifacts (Module 06)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Cache** | **Mezipaměť** | Files under a key for other runs, which may be missing at any time. | [Module 06](./modules/06-caches-and-artifacts.md#1-formal-definition) |
| **Cache key** | **Klíč mezipaměti** | The name of an entry; its content is never changed. | [Module 06](./modules/06-caches-and-artifacts.md#2-the-key-of-a-cache) |
| **Cache poisoning** | **Otrávení mezipaměti** | Writing a harmful entry into a cache that a trusted reader later uses. | [Module 06](./modules/06-caches-and-artifacts.md#3-who-can-read-and-write) |
| **Artifact** | **Artefakt** | Files with a name that belong to one run and have an end date. | [Module 06](./modules/06-caches-and-artifacts.md#4-artifacts) |
| **Retention** | **Doba uchování** | The time for which artifacts and logs are kept. | [Module 06](./modules/06-caches-and-artifacts.md#6-cleaning-up) |

## 7. Reusing workflows (Module 07)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Reusable workflow** | **Opakovaně použitelné workflow** | A workflow that another one calls as a job. | [Module 07](./modules/07-reusing-workflows.md#2-a-reusable-workflow) |
| **Composite action** | **Kompozitní akce** | An action that consists of steps. | [Module 07](./modules/07-reusing-workflows.md#3-a-composite-action) |
| **YAML anchor** | **Kotva YAML** | A name for a node that an alias repeats in the same file. | [Module 07](./modules/07-reusing-workflows.md#4-anchors-and-templates) |
| **Workflow template** | **Šablona workflow** | A file of an organization that is copied into new workflows. | [Module 07](./modules/07-reusing-workflows.md#4-anchors-and-templates) |

## 8. Writing and releasing actions (Module 08)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Action** | **Akce** | A folder with `action.yml` that a step uses. | [Module 08](./modules/08-writing-and-releasing-actions.md#1-formal-definition) |
| **Input** | **Vstup** | A named parameter of an action or a workflow; for an action it is a text. | [Module 08](./modules/08-writing-and-releasing-actions.md#2-the-contract) |
| **Bundle** | _Bundle_ | The program and all of its packages in one file. | [Module 08](./modules/08-writing-and-releasing-actions.md#3-the-program) |
| **Immutable release** | **Neměnné vydání** | A release whose tag and files cannot change. | [Module 08](./modules/08-writing-and-releasing-actions.md#5-versions) |
| **Semantic versioning** | **Sémantické verzování** | Version numbers of the form `MAJOR.MINOR.PATCH` that say if a change breaks users. | [Module 08](./modules/08-writing-and-releasing-actions.md#5-versions) |

## 9. Security (Module 09)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **GITHUB_TOKEN** | _GITHUB_TOKEN_ | The token of one job for its own repository. | [Module 09](./modules/09-security.md#2-the-token-of-the-job) |
| **Least privilege** | **Princip nejmenších privilegií** | Each person, service or job gets only the rights that it needs. | [Module 09](./modules/09-security.md#2-the-token-of-the-job) |
| **Script injection** | **Vložení skriptu** | Text from outside that becomes a part of a script. | [Module 09](./modules/09-security.md#3-text-that-becomes-code) |
| **Dependency lock file** | **Zámek závislostí** | A file with the exact commits of all actions, also of the nested ones. | [Module 09](./modules/09-security.md#4-the-code-of-others) |
| **Secret** | **Tajemství** | A protected value of the organization, repository or environment. | [Module 09](./modules/09-security.md#5-secrets-or-better-none) |
| **OpenID Connect** | _OpenID Connect_ | A standard with which a job proves its identity by a short signed token. | [Module 09](./modules/09-security.md#5-secrets-or-better-none) |
| **Subject claim** | **Tvrzení o subjektu** | The field `sub` of the token, which names the repository and the branch or environment. | [Module 09](./modules/09-security.md#5-secrets-or-better-none) |
| **Attestation** | **Atestace** | A signed statement about a file, such as its origin. | [Module 09](./modules/09-security.md#6-a-proof-of-origin) |

## 10. Deployments and concurrency (Module 10)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Environment** | **Prostředí** | A target of deployments with rules and secrets of its own. | [Module 10](./modules/10-deployments-and-concurrency.md#2-environments) |
| **Deployment protection rule** | **Pravidlo ochrany nasazení** | A condition that a job must fulfil before it may use an environment. | [Module 10](./modules/10-deployments-and-concurrency.md#2-environments) |
| **Concurrency group** | **Skupina souběžnosti** | Runs with the same name, of which at most one works at a time. | [Module 10](./modules/10-deployments-and-concurrency.md#3-concurrency-groups) |
| **Rollback** | **Návrat k předchozí verzi** | Deploying a version again that existed before. | [Module 10](./modules/10-deployments-and-concurrency.md#6-going-back) |

## 11. Runners and governance (Module 11)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Self-hosted runner** | **Vlastní runner** | A runner on a machine that you operate. | [Module 11](./modules/11-runners-and-governance.md#2-which-machine) |
| **Larger runner** | **Větší runner** | A machine of GitHub with more resources and settings of your own. | [Module 11](./modules/11-runners-and-governance.md#2-which-machine) |
| **Ephemeral runner** | **Jednorázový runner** | A runner that takes one job and then disappears. | [Module 11](./modules/11-runners-and-governance.md#3-self-hosted-and-ephemeral) |
| **Runner group** | **Skupina runnerů** | A set of runners with a list of repositories that may use them. | [Module 11](./modules/11-runners-and-governance.md#3-self-hosted-and-ephemeral) |
| **Runner scale set** | **Škálovatelná sada runnerů** | Equal runners whose number follows the jobs. | [Module 11](./modules/11-runners-and-governance.md#4-runners-in-kubernetes) |
| **Actions policy** | **Pravidlo pro Actions** | A central rule for who may start which events and workflows. | [Module 11](./modules/11-runners-and-governance.md#5-rules-for-an-organization) |
| **Ruleset** | **Sada pravidel** | Rules for branches and required checks or workflows. | [Module 11](./modules/11-runners-and-governance.md#5-rules-for-an-organization) |

## 12. Operation, limits and cost (Module 12)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Re-run** | **Opakované spuštění** | A further attempt of a run with the same commit and the rights of the first person. | [Module 12](./modules/12-operation-limits-and-cost.md#2-finding-the-reason-of-a-failure) |
| **Debug logging** | **Ladicí protokolování** | More detailed logs of steps and of the runner. | [Module 12](./modules/12-operation-limits-and-cost.md#2-finding-the-reason-of-a-failure) |
| **Critical path** | **Kritická cesta** | The longest chain of dependent tasks, which decides how long the whole work takes. | [Module 12](./modules/12-operation-limits-and-cost.md#1-formal-definition) |
| **Included usage** | **Zahrnuté využití** | The amount of money for minutes that a plan contains. | [Module 12](./modules/12-operation-limits-and-cost.md#4-cost) |
