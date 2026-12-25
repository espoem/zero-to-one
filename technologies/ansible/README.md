# Ansible: from one task to an operated platform

This track teaches Ansible from the first task up to rolling releases, own modules and the operation for a team. It is complete on its own: you need no other track to follow it. It explains `ansible-core` 2.22.

Verified against ansible-core 2.22.1, ansible-lint 26.11.1, Molecule 26.12.0, Python 3.15.3, Node.js 26.13.0, TypeScript 7.1.2, Scala 3.10.1 and Fedora 45 (practice tasks) on 2026-12-25.

## Prerequisites

- You can use a Linux terminal and know what a package, a service and a user is.
- For the examples you need [mise](https://mise.jdx.dev/) on Linux or macOS. Only the practice tasks need a container engine.

## Syllabus

| Module | Question that it answers |
| :-- | :-- |
| [01 Desired state and idempotence](modules/01-desired-state-and-idempotence.md) | What does Ansible promise, and what does it not do? |
| [02 Inventory, groups and patterns](modules/02-inventory-groups-and-patterns.md) | Which hosts, in which groups, and which value wins? |
| [03 Configuration, plays and connections](modules/03-configuration-plays-and-connections.md) | How does a task reach a host, and with which rights? |
| [04 Variables, facts and precedence](modules/04-variables-facts-and-precedence.md) | Where does a value come from, and who can replace it? |
| [05 Templates, loops and conditions](modules/05-templates-loops-and-conditions.md) | How do values become files, safely? |
| [06 Handlers, blocks and failures](modules/06-handlers-blocks-and-failures.md) | What happens after a change and after an error? |
| [07 Roles and collections](modules/07-roles-and-collections.md) | How do I share automation with an interface and a version? |
| [08 Strategies, batches and delegation](modules/08-strategies-batches-and-delegation.md) | How many hosts at once, and when does a release stop? |
| [09 Secrets and Vault](modules/09-secrets-and-vault.md) | How do passwords stay out of files and logs? |
| [10 Checks, lint and Molecule](modules/10-checks-lint-and-molecule.md) | Which check finds which error? |
| [11 Own modules and plugins](modules/11-own-modules-and-plugins.md) | What do I do when no module fits? |
| [12 Operation at scale](modules/12-operation-at-scale.md) | How does a team run this fast and in the same way? |
| [13 Linux administration and the EX294 exam](modules/13-linux-administration-and-ex294.md) | Which module does my daily work, and what does EX294 ask? |

The syllabus follows the [Ansible documentation](https://docs.ansible.com/projects/ansible/latest/) and the public objectives of the exam EX294.

### Out of scope

| Topic | Reason |
| :-- | :-- |
| Network devices and Windows as managed nodes | Each needs own collections and test systems. Module 03 names the connections |
| Administration of Ansible Automation Platform | It is a product with an own exam (EX467). Module 12 explains its parts |
| Writing rulebooks for Event-Driven Ansible | It has an own release cycle. Module 12 says what it does |
| Internals of the engine and changes to `ansible-core` | Only its developers need them |

## Run the examples

```bash
mise install
mise exec -- npm install
mise exec -- npm test
mise exec -- npm run typecheck
mise exec -- npm run test:integration   # practice tasks, needs a container engine
```

The tests start real playbooks. Each "host" is a folder in a temporary directory, so there is no SSH and nothing on your computer changes. The class [`AnsibleLab`](examples/python/lib/ansible_lab.py) also keeps your own Ansible configuration out. Set `CONTAINER_CLI=podman` to use Podman for the practice tasks.

| Part | Content |
| :-- | :-- |
| `examples/python/test_NN_*.py` | Situations from the modules, run with real Ansible |
| `examples/python/library`, `callback_plugins`, `molecule_demo` | An own module, an own callback and a role with a Molecule scenario |
| `examples/python/practice` | Administration tasks with solutions and separate checks, in a container |
| `examples/lib`, `examples/python/lib`, `examples/scala` | The batches of a rolling update in three languages |
| `examples/tla` | A bounded model that checks which hosts a bad version can reach |

## Demo project

[The rolling release](examples/python/demo/README.md) updates three servers behind a load balancer while a client keeps sending requests. A good version goes out without a failed request. A broken one is rolled back on the first host.

## Certifications & Exams

| Exam | Vendor | Status and format | Preparation |
| :-- | :-- | :-- | :-- |
| [EX294 Red Hat Certified Advanced System Administrator in Ansible](https://www.redhat.com/en/services/training/ex294-red-hat-certified-engineer-rhce-exam-red-hat-enterprise-linux) | Red Hat | Active (checked on 2026-12-25). Hands-on, on several hosts, without internet. The page publishes neither weights nor a number of tasks. It counts towards Red Hat Certified Engineer in Ansible | [60 questions, 14 of them hands-on, and a mock exam](exams/ex294.md) |
| EX374 Developing Automation, EX467 Managing Automation | Red Hat | Named as next steps on the page of EX294 | Out of scope: both are about Ansible Automation Platform |

## Reference

- [STUDY-PATH.md](STUDY-PATH.md): order, goals and shortcuts
- [CHEATSHEET.md](CHEATSHEET.md): commands by situation
- [GLOSSARY.md](GLOSSARY.md): terms in English and Czech
