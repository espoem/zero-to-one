# Backstage: a developer portal from the first entity to operation

This track teaches Backstage from the first entry in the catalog up to own plugins, permissions and operation. It is complete on its own: you need no other track to follow it. It explains Backstage 1.58 with the new backend and frontend systems.

Verified against Backstage 1.58.0, Node.js 26.13.0, TypeScript 7.1.2, React 18, Python 3.15.3 and Scala 3.10.1 on 2026-12-25.

## Prerequisites

- You can read JavaScript or TypeScript and YAML, and you know what a Git repository and an HTTP request are.
- For the examples you need [mise](https://mise.jdx.dev/) on Linux or macOS. No container and no account is needed.

## Syllabus

| Module | Question that it answers |
| :-- | :-- |
| [01 What a developer portal does](modules/01-what-a-developer-portal-does.md) | Which problem does a portal solve, and is it worth it? |
| [02 Create, run and configure](modules/02-create-run-and-configure.md) | How do I get a running application, and which value wins? |
| [03 The catalog model](modules/03-the-catalog-model.md) | How do I describe software so that others find it? |
| [04 The life of an entity](modules/04-the-life-of-an-entity.md) | Why is an entry missing, old or back again? |
| [05 Software templates](modules/05-software-templates.md) | How does a new service start in the right way? |
| [06 TechDocs and search](modules/06-techdocs-and-search.md) | How do people find documentation that is right? |
| [07 The backend system](modules/07-the-backend-system.md) | How do plugins, services and modules fit together? |
| [08 A backend plugin](modules/08-a-backend-plugin.md) | How do I write a plugin with data, a schedule and tests? |
| [09 The frontend system](modules/09-the-frontend-system.md) | How do pages and components get into the portal? |
| [10 Login and permissions](modules/10-login-and-permissions.md) | Who is somebody, and what may they do? |
| [11 Deployment and operation](modules/11-deployment-and-operation.md) | How does it run for many users? |
| [12 Adoption and updates](modules/12-adoption-and-updates.md) | How does it stay useful and up to date? |

The syllabus follows the [Backstage documentation](https://backstage.io/docs/overview/what-is-backstage) and the public domains of the exam CBA.

### Out of scope

| Topic | Reason |
| :-- | :-- |
| Each single plugin of the community | There are hundreds, and each has its own documentation. Module 12 says how to judge one |
| React and TypeScript from the beginning | Module 09 explains what the plugin needs. Each of them is a topic of its own |
| Hosted portals based on Backstage | They are products with own functions. Module 01 says when they fit |
| The old backend and frontend systems as a full course | Modules 07 and 09 compare them and name the way to the new ones |

## Run the examples

```bash
mise install
mise exec -- npm install
mise exec -- npm test
mise exec -- npm run typecheck
mise exec -- npm run demo:e2e   # only the portal
```

| Part | Content |
| :-- | :-- |
| `examples/plugins` | An own backend plugin, an entity provider, a scaffolder action, a policy and a frontend plugin |
| `examples/*.test.ts` | Tests of these parts, and of the real catalog with a database in memory |
| `examples/frontend` | Tests of the frontend plugin in a real app without a browser |
| `examples/portal` | The demo: a complete backend and the way of a new service |
| `examples/lib`, `examples/python/lib`, `examples/scala` | The removal of entities in three languages |
| `examples/tla` | A bounded model that looks for entities without an origin |

## Demo project

[The portal](examples/portal/README.md) starts a complete backend. The test creates a service from a template, finds it in the catalog, rates it, checks who may delete it, and removes it again.

## Certifications & Exams

| Exam | Vendor | Status and format | Preparation |
| :-- | :-- | :-- | :-- |
| [CBA Certified Backstage Associate](https://training.linuxfoundation.org/certification/certified-backstage-associate-cba/) | Linux Foundation and CNCF | Active (checked on 2026-12-25). Online with supervision, multiple choice, 90 minutes, valid for two years. The page names neither the number of questions nor the passing score, and no release of Backstage | [60 questions with a mock exam](exams/cba.md) |

## Reference

- [STUDY-PATH.md](STUDY-PATH.md): order, goals and shortcuts
- [CHEATSHEET.md](CHEATSHEET.md): commands and patterns by situation
- [GLOSSARY.md](GLOSSARY.md): terms in English and Czech
