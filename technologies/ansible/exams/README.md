# Ansible: exam format and coverage

## 1. EX294

The [page of the exam](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux) was read on 2026-12-25. The exam is practical: you get several hosts and a list of end states, and your playbooks are applied to fresh hosts. There is no internet. The page publishes neither weights nor the number of tasks. The knowledge of the RHCSA exam is a condition and is not taught here.

**Exam delta:** the exam uses Red Hat Enterprise Linux and Ansible Automation Platform, whose `ansible-core` is normally older than 2.22. Three things differ in practice: use `no_log` because the automatic masking of 2.22 may be missing, expect `ansible_facts` and the old names of facts side by side, and start playbooks with `ansible-navigator`. Check the version on the machine with `ansible --version`.

## 2. Coverage

Red Hat publishes no weights, so each group of objectives has six questions of 60.

| Domain | Objectives | Modules | Questions | Status |
| :-- | :-- | :-- | :-- | :-- |
| Core components | Inventories, modules, variables, facts, loops, plays, configuration files, roles | [01](../modules/01-desired-state-and-idempotence.md), [04](../modules/04-variables-facts-and-precedence.md), [05](../modules/05-templates-loops-and-conditions.md) | Q-EX294-001 to Q-EX294-006 | ✅ |
| Configuration and inventory | `ansible.cfg`, `ansible-navigator.yml`, static inventories and groups | [02](../modules/02-inventory-groups-and-patterns.md), [03](../modules/03-configuration-plays-and-connections.md) | Q-EX294-007 to Q-EX294-012 | ✅ |
| Managed nodes | SSH keys, privilege escalation, files on managed nodes | [03](../modules/03-configuration-plays-and-connections.md), [13](../modules/13-linux-administration-and-ex294.md) | Q-EX294-013 to Q-EX294-018 | ✅ |
| Running playbooks | `ansible-navigator`, `ansible-playbook`, Git, VS Code with a development container | [07](../modules/07-roles-and-collections.md), [08](../modules/08-strategies-batches-and-delegation.md), [10](../modules/10-checks-lint-and-molecule.md), [12](../modules/12-operation-at-scale.md), [13](../modules/13-linux-administration-and-ex294.md) | Q-EX294-019 to Q-EX294-024 | 🟡 |
| Plays and playbooks | Common modules, results of commands, conditions, error handling | [03](../modules/03-configuration-plays-and-connections.md), [04](../modules/04-variables-facts-and-precedence.md), [06](../modules/06-handlers-blocks-and-failures.md) | Q-EX294-025 to Q-EX294-030 | ✅ |
| Roles and collections | Create and install roles, install and use collections | [07](../modules/07-roles-and-collections.md) | Q-EX294-031 to Q-EX294-036 | ✅ |
| Administration tasks | Packages, services, firewall, file systems, storage, archives, schedules, security, users | [13](../modules/13-linux-administration-and-ex294.md) | Q-EX294-037 to Q-EX294-042 | 🟡 |
| Templates and content | Templates for customized configuration files | [05](../modules/05-templates-loops-and-conditions.md), [13](../modules/13-linux-administration-and-ex294.md) | Q-EX294-043 to Q-EX294-048 | ✅ |
| Vault and secrets | Protect sensitive data with Vault | [09](../modules/09-secrets-and-vault.md) | Q-EX294-049 to Q-EX294-054 | ✅ |
| Quality and operation | Beyond the exam: releases, idempotence, own modules, drift | [04](../modules/04-variables-facts-and-precedence.md), [08](../modules/08-strategies-batches-and-delegation.md), [10](../modules/10-checks-lint-and-molecule.md), [11](../modules/11-own-modules-and-plugins.md), [12](../modules/12-operation-at-scale.md) | Q-EX294-055 to Q-EX294-060 | ✅ |

🟡 **Running playbooks:** VS Code with a development container is described, but an editor cannot be checked by a test. 🟡 **Administration tasks:** storage and SELinux need a virtual machine. Services and the firewall ran once in a container with systemd and the capability `NET_ADMIN`. The modules teach all of them, but the practice tasks leave them out.

## 3. Mock exam

[The question bank](ex294.md#mock-exam) ends with a mock exam of 14 hands-on tasks in 180 minutes.

## 4. Practice

The [practice tasks](../examples/python/practice/README.md) come with solutions and separate checks of the end state. For the topics marked 🟡, use two virtual machines with an empty second disk and restart them before you check the result.
