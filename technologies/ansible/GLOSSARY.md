# Ansible glossary

Terms of this track in English and Czech. The English term stands in the Czech column when Czech engineers normally use it.

## 1. Desired state and idempotence (Module 01)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Module** | **modul** | A program that brings one thing on a host to a wanted state and answers with one JSON object. | [Module 01](./modules/01-desired-state-and-idempotence.md#1-formal-definition) |
| **Task** | **úloha** | One call of a module with options, conditions and a name. | [Module 01](./modules/01-desired-state-and-idempotence.md#1-formal-definition) |
| **Desired state** | **požadovaný stav** | The description of how a system should be, without the steps to get there. | [Module 01](./modules/01-desired-state-and-idempotence.md#1-formal-definition) |
| **Idempotence** | _idempotence_ | A second application gives the same state as the first one. | [Module 01](./modules/01-desired-state-and-idempotence.md#1-formal-definition) |
| **Control node** | **řídicí uzel** | The computer on which Ansible runs. | [Module 01](./modules/01-desired-state-and-idempotence.md#2-how-a-task-reaches-a-host) |
| **Managed node** | **spravovaný uzel** | A host that Ansible configures. | [Module 01](./modules/01-desired-state-and-idempotence.md#2-how-a-task-reaches-a-host) |
| **Ad hoc command** | **jednorázový příkaz** | A single task from the command line without a playbook. | [Module 01](./modules/01-desired-state-and-idempotence.md#3-ad-hoc-commands) |

## 2. Inventory, groups and patterns (Module 02)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Inventory** | **inventář** | The list of managed hosts, their groups and values. | [Module 02](./modules/02-inventory-groups-and-patterns.md#1-formal-definition) |
| **Group** | **skupina** | A named set of hosts that can contain other groups. | [Module 02](./modules/02-inventory-groups-and-patterns.md#1-formal-definition) |
| **Pattern** | **vzor** | An expression that selects hosts, such as `web:&prod`. | [Module 02](./modules/02-inventory-groups-and-patterns.md#4-patterns) |
| **Limit** | _limit_ | A further restriction of the hosts of a run. | [Module 02](./modules/02-inventory-groups-and-patterns.md#4-patterns) |
| **Inventory plugin** | **plugin inventáře** | A plugin that reads hosts from an external source, such as a cloud. | [Module 02](./modules/02-inventory-groups-and-patterns.md#5-dynamic-inventory) |
| **Dynamic inventory** | **dynamický inventář** | An inventory that is computed at the start of a run. | [Module 02](./modules/02-inventory-groups-and-patterns.md#5-dynamic-inventory) |

## 3. Configuration, plays and connections (Module 03)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Playbook** | _playbook_ | A YAML file with a list of plays. | [Module 03](./modules/03-configuration-plays-and-connections.md#1-formal-definition) |
| **Play** | _play_ | The connection of a set of hosts with an ordered list of tasks. | [Module 03](./modules/03-configuration-plays-and-connections.md#1-formal-definition) |
| **Connection plugin** | **plugin připojení** | The part that reaches a host, for example through SSH. | [Module 03](./modules/03-configuration-plays-and-connections.md#3-connections) |
| **Host key** | **klíč hostitele** | The key with which an SSH server proves its identity. | [Module 03](./modules/03-configuration-plays-and-connections.md#3-connections) |
| **Privilege escalation** | **zvýšení oprávnění** | Running a task as another user, normally root, with `become`. | [Module 03](./modules/03-configuration-plays-and-connections.md#4-rights-with-become) |
| **Unreachable host** | **nedostupný hostitel** | A host to which no connection was possible; it is not the same as a failed one. | [Module 03](./modules/03-configuration-plays-and-connections.md#5-exit-codes) |

## 4. Variables, facts and precedence (Module 04)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Variable precedence** | **priorita proměnných** | The order that decides which source of a value wins. | [Module 04](./modules/04-variables-facts-and-precedence.md#1-formal-definition) |
| **Extra variable** | **extra proměnná** | A value given with `-e`, which wins over all others. | [Module 04](./modules/04-variables-facts-and-precedence.md#1-formal-definition) |
| **Fact** | **fakt** | A value that Ansible reads from a host. | [Module 04](./modules/04-variables-facts-and-precedence.md#3-facts) |
| **Magic variable** | **magická proměnná** | A name that Ansible sets itself, such as `inventory_hostname`. | [Module 04](./modules/04-variables-facts-and-precedence.md#4-magic-variables) |
| **Late evaluation** | **pozdní vyhodnocení** | A template is computed when it is used and not when it is defined. | [Module 04](./modules/04-variables-facts-and-precedence.md#5-types-and-time) |
| **Registered variable** | **registrovaná proměnná** | The result of a task stored under a name. | [Module 04](./modules/04-variables-facts-and-precedence.md#5-types-and-time) |

## 5. Templates, loops and conditions (Module 05)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Template** | **šablona** | A text with expressions that becomes a file. | [Module 05](./modules/05-templates-loops-and-conditions.md#1-formal-definition) |
| **Filter** | **filtr** | A function that changes a value inside a template. | [Module 05](./modules/05-templates-loops-and-conditions.md#3-filters-tests-and-lookups) |
| **Lookup** | _lookup_ | A plugin that fetches data on the control node. | [Module 05](./modules/05-templates-loops-and-conditions.md#3-filters-tests-and-lookups) |
| **Loop** | **cyklus** | The repetition of a task for each item of a list. | [Module 05](./modules/05-templates-loops-and-conditions.md#4-loops-and-conditions) |
| **Atomic replacement** | **atomické nahrazení** | A new file takes the place of the old one in a single step. | [Module 05](./modules/05-templates-loops-and-conditions.md#2-write-files-safely) |
| **Command injection** | **injekce příkazu** | Input that a shell runs as a command. | [Module 05](./modules/05-templates-loops-and-conditions.md#5-quoting-and-untrusted-text) |

## 6. Handlers, blocks and failures (Module 06)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Handler** | _handler_ | A task that runs once after another task reported a change. | [Module 06](./modules/06-handlers-blocks-and-failures.md#1-formal-definition) |
| **Notification** | **notifikace** | The mark that a handler has to run. | [Module 06](./modules/06-handlers-blocks-and-failures.md#1-formal-definition) |
| **Block** | **blok** | A group of tasks with common settings and error handling. | [Module 06](./modules/06-handlers-blocks-and-failures.md#4-blocks) |
| **Rescue** | _rescue_ | The part of a block that runs after a failure. | [Module 06](./modules/06-handlers-blocks-and-failures.md#4-blocks) |
| **Error condition** | **podmínka chyby** | An own rule that says when a task has failed. | [Module 06](./modules/06-handlers-blocks-and-failures.md#5-what-counts-as-a-failure) |

## 7. Roles and collections (Module 07)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Role** | _role_ | A folder with a fixed structure that configures one thing. | [Module 07](./modules/07-roles-and-collections.md#1-formal-definition) |
| **Role default** | **výchozí hodnota role** | The weakest value of a parameter, made to be replaced. | [Module 07](./modules/07-roles-and-collections.md#1-formal-definition) |
| **Include** | **dynamické vložení** | Tasks that are read when the run reaches them. | [Module 07](./modules/07-roles-and-collections.md#2-import-and-include) |
| **Import** | **statické vložení** | Tasks that are read before the run. | [Module 07](./modules/07-roles-and-collections.md#2-import-and-include) |
| **Argument specification** | **specifikace argumentů** | The checked description of the parameters of a role. | [Module 07](./modules/07-roles-and-collections.md#3-the-interface-of-a-role) |
| **Collection** | **kolekce** | A package with roles, modules and plugins and one version. | [Module 07](./modules/07-roles-and-collections.md#4-collections) |
| **Fully qualified collection name** | **plně kvalifikovaný název** | A name with namespace, collection and content, such as `ansible.builtin.copy`. | [Module 07](./modules/07-roles-and-collections.md#4-collections) |

## 8. Strategies, batches and delegation (Module 08)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Strategy** | **strategie** | The rule for the order of tasks and hosts. | [Module 08](./modules/08-strategies-batches-and-delegation.md#1-formal-definition) |
| **Fork** | _fork_ | One of the parallel processes, each of which works on one host. | [Module 08](./modules/08-strategies-batches-and-delegation.md#1-formal-definition) |
| **Batch** | **dávka** | The part of the hosts on which a play runs at one time. | [Module 08](./modules/08-strategies-batches-and-delegation.md#2-batches) |
| **Rolling update** | **postupná aktualizace** | An update of one batch after the other while the service stays available. | [Module 08](./modules/08-strategies-batches-and-delegation.md#3-rolling-updates) |
| **Failure limit** | **limit selhání** | The share of failed hosts above which a play stops. | [Module 08](./modules/08-strategies-batches-and-delegation.md#3-rolling-updates) |
| **Delegation** | **delegování** | Running a task on another host with the variables of the current one. | [Module 08](./modules/08-strategies-batches-and-delegation.md#4-delegation) |
| **Asynchronous task** | **asynchronní úloha** | A task that continues without an open connection. | [Module 08](./modules/08-strategies-batches-and-delegation.md#5-long-tasks) |

## 9. Secrets and Vault (Module 09)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Ansible Vault** | _Ansible Vault_ | The encryption of files and values with a password. | [Module 09](./modules/09-secrets-and-vault.md#1-formal-definition) |
| **Key derivation** | **odvození klíče** | The computation of a key from a password, slowed down by many rounds. | [Module 09](./modules/09-secrets-and-vault.md#1-formal-definition) |
| **Vault id** | **identifikátor Vaultu** | A label that says which password belongs to a file. | [Module 09](./modules/09-secrets-and-vault.md#2-order-in-the-files) |
| **Secret masking** | **maskování tajných údajů** | The replacement of known secrets in the output. | [Module 09](./modules/09-secrets-and-vault.md#4-masked-output) |
| **Rekeying** | **změna hesla Vaultu** | Encrypting a file again with a new password. | [Module 09](./modules/09-secrets-and-vault.md#1-formal-definition) |

## 10. Checks, lint and Molecule (Module 10)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Linter** | _linter_ | A program that finds bad habits without running the code. | [Module 10](./modules/10-checks-lint-and-molecule.md#3-the-linter) |
| **Check mode** | **zkušební režim** | A run that reports changes but does not make them. | [Module 10](./modules/10-checks-lint-and-molecule.md#4-check-mode) |
| **Diff mode** | **režim rozdílů** | The display of the differences in changed files. | [Module 10](./modules/10-checks-lint-and-molecule.md#4-check-mode) |
| **Scenario** | **scénář** | A test setup of Molecule for one role. | [Module 10](./modules/10-checks-lint-and-molecule.md#5-molecule) |
| **Converge** | _converge_ | The step of Molecule that applies the role. | [Module 10](./modules/10-checks-lint-and-molecule.md#5-molecule) |

## 11. Own modules and plugins (Module 11)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Plugin** | _plugin_ | Code that extends Ansible inside its process on the control node. | [Module 11](./modules/11-own-modules-and-plugins.md#1-formal-definition) |
| **Action plugin** | **akční plugin** | A plugin that runs on the control node before or instead of a module. | [Module 11](./modules/11-own-modules-and-plugins.md#1-formal-definition) |
| **Callback plugin** | _callback plugin_ | A plugin that receives the events of a run. | [Module 11](./modules/11-own-modules-and-plugins.md#5-a-callback) |
| **Pure function** | **čistá funkce** | A function without side effects whose result depends only on its input. | [Module 11](./modules/11-own-modules-and-plugins.md#2-a-module) |
| **Module utility** | **pomocná knihovna modulů** | Shared code that is sent to the host together with a module. | [Module 11](./modules/11-own-modules-and-plugins.md#3-rules-for-a-good-module) |

## 12. Operation at scale (Module 12)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Pipelining** | _pipelining_ | Sending a module over the open connection instead of a temporary file. | [Module 12](./modules/12-operation-at-scale.md#2-less-waiting) |
| **Fact cache** | **mezipaměť faktů** | A store that keeps facts between runs. | [Module 12](./modules/12-operation-at-scale.md#2-less-waiting) |
| **Execution environment** | **spouštěcí prostředí** | A container image with Ansible, Python and collections in fixed versions. | [Module 12](./modules/12-operation-at-scale.md#3-execution-environments) |
| **Credential** | **přístupový údaj** | A stored secret that a user of the platform can use but not read. | [Module 12](./modules/12-operation-at-scale.md#3-execution-environments) |
| **Configuration drift** | **odchylka konfigurace** | The difference between a host and its description that grows over time. | [Module 12](./modules/12-operation-at-scale.md#4-drift-and-removal) |
| **Pull mode** | **režim pull** | Each host fetches the playbooks and applies them to itself. | [Module 12](./modules/12-operation-at-scale.md#4-drift-and-removal) |

## 13. Linux administration and the EX294 exam (Module 13)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Package source** | **zdroj balíčků** | A server from which a package manager installs. | [Module 13](./modules/13-linux-administration-and-ex294.md#2-packages-and-services) |
| **Supplementary group** | **doplňková skupina** | A group of a user besides the primary one. | [Module 13](./modules/13-linux-administration-and-ex294.md#3-users-keys-and-sudo) |
| **Password hash** | **hash hesla** | The one-way form of a password that the system stores. | [Module 13](./modules/13-linux-administration-and-ex294.md#3-users-keys-and-sudo) |
| **Salt** | **sůl** | A value that makes equal passwords give different hashes. | [Module 13](./modules/13-linux-administration-and-ex294.md#3-users-keys-and-sudo) |
| **Volume group** | **skupina svazků** | A pool of disks from which logical volumes are cut. | [Module 13](./modules/13-linux-administration-and-ex294.md#4-disks-and-mounts) |
| **Logical volume** | **logický svazek** | A part of a volume group that is used like a disk. | [Module 13](./modules/13-linux-administration-and-ex294.md#4-disks-and-mounts) |
| **SELinux context** | **kontext SELinux** | The label of a file or process on which access decisions depend. | [Module 13](./modules/13-linux-administration-and-ex294.md#5-firewall-selinux-and-schedules) |
| **System role** | **systémová role** | A role of Red Hat for a common administration task. | [Module 13](./modules/13-linux-administration-and-ex294.md#5-firewall-selinux-and-schedules) |
