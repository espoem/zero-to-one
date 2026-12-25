# Jenkins glossary

Terms of the [Jenkins track](README.md) in English and Czech. The terms follow the Jenkins handbook.

## 1. Controller, agents and builds (Module 01)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Controller** | **Řídicí uzel** | The server that plans builds and stores configuration and results. | [Module 01](./modules/01-controller-agents-and-builds.md#1-formal-definition) |
| **Agent** | _Agent_ | A machine or container that runs the steps of a build. | [Module 01](./modules/01-controller-agents-and-builds.md#1-formal-definition) |
| **Executor** | **Vykonavatel** | A slot on an agent for one build at a time. | [Module 01](./modules/01-controller-agents-and-builds.md#1-formal-definition) |
| **Build queue** | **Fronta sestavení** | Builds that wait for a free executor with the right label. | [Module 01](./modules/01-controller-agents-and-builds.md#1-formal-definition) |
| **Build** | **Sestavení** | One run of a job with a number, a log and a result. | [Module 01](./modules/01-controller-agents-and-builds.md#1-formal-definition) |
| **Jenkins home** | **Domovský adresář Jenkinsu** | The folder with all data of a controller. | [Module 01](./modules/01-controller-agents-and-builds.md#2-where-everything-is-stored) |
| **Built-in node** | **Vestavěný uzel** | The controller in the role of an agent; it should have no executors. | [Module 01](./modules/01-controller-agents-and-builds.md#3-do-not-build-on-the-controller) |
| **Inbound agent** | **Příchozí agent** | An agent that opens the connection to the controller itself. | [Module 01](./modules/01-controller-agents-and-builds.md#4-how-an-agent-connects) |

## 2. The declarative pipeline (Module 02)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Declarative pipeline** | **Deklarativní pipeline** | A pipeline with fixed sections that are checked before the start. | [Module 02](./modules/02-declarative-pipeline.md#1-formal-definition) |
| **Scripted pipeline** | **Skriptovaná pipeline** | A pipeline in free Groovy code. | [Module 02](./modules/02-declarative-pipeline.md#1-formal-definition) |
| **Stage** | **Fáze** | A named part of a pipeline. | [Module 02](./modules/02-declarative-pipeline.md#1-formal-definition) |
| **Step** | **Krok** | The smallest unit of work, for example `sh`. | [Module 02](./modules/02-declarative-pipeline.md#1-formal-definition) |
| **Command injection** | **Injekce příkazu** | Foreign text that becomes a part of a command. | [Module 02](./modules/02-declarative-pipeline.md#3-quotes) |
| **Post section** | **Sekce post** | Steps that run after a stage or pipeline, depending on the result. | [Module 02](./modules/02-declarative-pipeline.md#4-after-the-work) |

## 3. Conditions, parallel stages and matrix (Module 03)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **When condition** | **Podmínka when** | A rule that decides whether a stage runs. | [Module 03](./modules/03-conditions-parallel-and-matrix.md#2-conditions) |
| **Fail fast** | **Rychlé selhání** | Stopping the other branches after the first failure. | [Module 03](./modules/03-conditions-parallel-and-matrix.md#3-parallel-stages) |
| **Matrix** | **Matice** | Branches for all combinations of several axes. | [Module 03](./modules/03-conditions-parallel-and-matrix.md#4-matrix) |
| **Exclude** | **Vyloučení** | A rule that removes cells which match all of its axes. | [Module 03](./modules/03-conditions-parallel-and-matrix.md#4-matrix) |
| **Unstable build** | **Nestabilní sestavení** | A build that ran to its end with failed tests. | [Module 03](./modules/03-conditions-parallel-and-matrix.md#5-failures-on-purpose) |

## 4. Agents, workspaces and files (Module 04)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Label** | **Štítek** | A word that selects agents. | [Module 04](./modules/04-agents-workspaces-and-files.md#1-formal-definition) |
| **Workspace** | **Pracovní adresář** | The folder of a job on an agent. | [Module 04](./modules/04-agents-workspaces-and-files.md#1-formal-definition) |
| **Stash** | **Dočasné úložiště stash** | Files that a build keeps for later stages. | [Module 04](./modules/04-agents-workspaces-and-files.md#2-files-between-stages) |
| **Artifact** | **Artefakt** | A file that is stored with a build. | [Module 04](./modules/04-agents-workspaces-and-files.md#2-files-between-stages) |
| **Fingerprint** | **Otisk souboru** | A checksum that shows which builds used a file. | [Module 04](./modules/04-agents-workspaces-and-files.md#2-files-between-stages) |
| **Ephemeral agent** | **Dočasný agent** | An agent that exists for one build only. | [Module 04](./modules/04-agents-workspaces-and-files.md#4-agents-for-one-build) |

## 5. Multibranch projects and triggers (Module 05)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Multibranch project** | **Vícevětvový projekt** | A project that creates a job for each branch with a Jenkinsfile. | [Module 05](./modules/05-multibranch-and-triggers.md#1-formal-definition) |
| **Branch indexing** | **Indexace větví** | The comparison of branches with the existing jobs. | [Module 05](./modules/05-multibranch-and-triggers.md#1-formal-definition) |
| **Organization folder** | **Složka organizace** | A folder that finds the repositories of an organization. | [Module 05](./modules/05-multibranch-and-triggers.md#1-formal-definition) |
| **Webhook** | _Webhook_ | A request of the Git server that reports a change. | [Module 05](./modules/05-multibranch-and-triggers.md#2-webhooks-before-polling) |
| **Polling** | **Dotazování** | Asking the Git server for changes at fixed times. | [Module 05](./modules/05-multibranch-and-triggers.md#2-webhooks-before-polling) |
| **Orphaned item** | **Osiřelá položka** | A job whose branch no longer exists. | [Module 05](./modules/05-multibranch-and-triggers.md#5-clean-up-jobs) |

## 6. Credentials and secrets (Module 06)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Credential** | **Přihlašovací údaj** | A stored secret with an id, a kind and a scope. | [Module 06](./modules/06-credentials-and-secrets.md#1-formal-definition) |
| **Credentials binding** | **Navázání přihlašovacích údajů** | Giving a secret to a block as a variable. | [Module 06](./modules/06-credentials-and-secrets.md#2-use-a-secret) |
| **Masking** | **Maskování** | Replacing known secrets in a log. | [Module 06](./modules/06-credentials-and-secrets.md#3-what-masking-does) |
| **Workload identity** | **Identita úlohy** | A signed proof of a build that replaces a long secret. | [Module 06](./modules/06-credentials-and-secrets.md#4-smaller-secrets) |

## 7. Shared libraries and tests (Module 07)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Shared library** | **Sdílená knihovna** | A repository with steps and classes for many pipelines. | [Module 07](./modules/07-shared-libraries-and-tests.md#1-formal-definition) |
| **Global variable** | **Globální proměnná** | A file in `vars` that works as a step. | [Module 07](./modules/07-shared-libraries-and-tests.md#2-a-step) |
| **Trusted library** | **Důvěryhodná knihovna** | A library that runs without the sandbox. | [Module 07](./modules/07-shared-libraries-and-tests.md#3-trust) |
| **Linter** | _Linter_ | A check of the structure without running it. | [Module 07](./modules/07-shared-libraries-and-tests.md#5-tests-without-a-server) |

## 8. Groovy, saved programs and the sandbox (Module 08)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Continuation-passing style** | **Styl předávání pokračování** | A form of a program in which each step gets the rest of the program as a value. | [Module 08](./modules/08-groovy-cps-and-the-sandbox.md#1-formal-definition) |
| **Serialization** | **Serializace** | Writing objects as bytes so that they can be loaded again. | [Module 08](./modules/08-groovy-cps-and-the-sandbox.md#2-what-is-saved) |
| **NonCPS method** | **Metoda NonCPS** | A method that runs as normal Groovy and must not call steps. | [Module 08](./modules/08-groovy-cps-and-the-sandbox.md#2-what-is-saved) |
| **Sandbox** | **Izolované prostředí** | An environment that allows only listed methods. | [Module 08](./modules/08-groovy-cps-and-the-sandbox.md#4-the-sandbox) |
| **Script approval** | **Schválení skriptu** | The decision of an administrator to allow a script or a method. | [Module 08](./modules/08-groovy-cps-and-the-sandbox.md#4-the-sandbox) |
| **Durability** | **Trvanlivost** | How safely the state of a running pipeline is stored. | [Module 08](./modules/08-groovy-cps-and-the-sandbox.md#5-durability) |

## 9. Safe deployments (Module 09)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Mutual exclusion** | **Vzájemné vyloučení** | At most one build uses a thing at a time. | [Module 09](./modules/09-safe-deployments.md#1-formal-definition) |
| **Lock** | **Zámek** | A step that gives one build the right to a resource. | [Module 09](./modules/09-safe-deployments.md#2-lock) |
| **Milestone** | **Milník** | A line that builds pass only in the order of their numbers. | [Module 09](./modules/09-safe-deployments.md#3-lock-and-milestone) |
| **Manual approval** | **Ruční schválení** | A question that a person must answer before the pipeline continues. | [Module 09](./modules/09-safe-deployments.md#4-a-question-to-a-person) |
| **Rollback** | **Návrat k předchozí verzi** | The deployment of an earlier version. | [Module 09](./modules/09-safe-deployments.md#5-going-back) |

## 10. Configuration as code and plugins (Module 10)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Configuration as code** | **Konfigurace jako kód** | Settings in files under version control. | [Module 10](./modules/10-configuration-as-code-and-plugins.md#1-formal-definition) |
| **Plugin** | **Zásuvný modul** | An extension that runs in the process of the controller. | [Module 10](./modules/10-configuration-as-code-and-plugins.md#3-plugins) |
| **Security advisory** | **Bezpečnostní oznámení** | A public note about a weakness and its correction. | [Module 10](./modules/10-configuration-as-code-and-plugins.md#3-plugins) |
| **Job DSL** | _Job DSL_ | A script language that creates jobs. | [Module 10](./modules/10-configuration-as-code-and-plugins.md#4-jobs-as-code) |

## 11. Security (Module 11)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Security realm** | **Bezpečnostní doména** | The part that decides who a user is. | [Module 11](./modules/11-security.md#1-formal-definition) |
| **Authorization** | **Autorizace** | The decision what a user may do. | [Module 11](./modules/11-security.md#1-formal-definition) |
| **Build authorization** | **Autorizace sestavení** | The identity with which a build runs. | [Module 11](./modules/11-security.md#3-builds-and-their-rights) |
| **Cross-site request forgery** | **Podvržení požadavku mezi weby** | A request that a foreign website sends with the login of a user. | [Module 11](./modules/11-security.md#4-requests-from-outside) |
| **Crumb** | **Ochranný token crumb** | A value of the session that a changing request must contain. | [Module 11](./modules/11-security.md#4-requests-from-outside) |
| **API token** | **Token API** | A secret of a user for scripts that can be deleted alone. | [Module 11](./modules/11-security.md#4-requests-from-outside) |
| **Script console** | **Skriptová konzole** | A page that runs Groovy with all rights of the controller. | [Module 11](./modules/11-security.md#5-the-keys-to-everything) |

## 12. Operation and upgrades (Module 12)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Utilization** | **Vytížení** | The share of the time in which executors are busy. | [Module 12](./modules/12-operation-and-upgrades.md#1-formal-definition) |
| **Long-term support** | **Dlouhodobá podpora** | A release line that gets only corrections. | [Module 12](./modules/12-operation-and-upgrades.md#4-updates) |
| **Backup** | **Záloha** | A copy that allows a restore after a loss. | [Module 12](./modules/12-operation-and-upgrades.md#3-backup) |
