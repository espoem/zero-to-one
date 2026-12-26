# GitHub Actions: from one workflow to a governed platform

This track teaches GitHub Actions from the first workflow up to own actions, safe deployments, security, runners and the rules of an organization. It is complete on its own: you need no other track to follow it. It explains the service on github.com; where GitHub Enterprise Server differs, the text says so.

Verified against the documentation of GitHub of 2026-12-26, runner 2.339.1, actionlint 1.7.12, zizmor 1.33.1, act 0.2.99, Node.js 26.13.0, TypeScript 7.1.2, Python 3.15.3 and Scala 3.10.1 on 2026-12-26. The examples use `actions/checkout` 7.0.1, `actions/setup-node` 7.2.0, `actions/upload-artifact` 7.0.2, `actions/download-artifact` 8.0.2 and `actions/attest` 4.2.2, each pinned to its commit.

## Prerequisites

- You can use a terminal, Git and pull requests, and you can read a small shell script and YAML.
- For the examples you need [mise](https://mise.jdx.dev/). No container engine and no account at GitHub are needed.

## Syllabus

| Module | Question that it answers |
| :-- | :-- |
| [01 Events, workflows, jobs and runners](modules/01-events-workflows-jobs-and-runners.md) | What starts, who runs it, and on which machine? |
| [02 Steps, shells and data](modules/02-steps-shells-and-data.md) | How do a script and its results work? |
| [03 Expressions and conditions](modules/03-expressions-and-conditions.md) | When does a job run, and when does it lie about a failure? |
| [04 Triggers and the trust of pull requests](modules/04-triggers-and-pull-request-trust.md) | Which event gives strangers a way to my secrets? |
| [05 Matrix, containers and services](modules/05-matrix-containers-and-services.md) | How do I test many versions, with a database? |
| [06 Caches and artifacts](modules/06-caches-and-artifacts.md) | Which files survive, and for whom? |
| [07 Reusing workflows](modules/07-reusing-workflows.md) | How do many repositories share one pipeline? |
| [08 Writing and releasing actions](modules/08-writing-and-releasing-actions.md) | How do I write, test and release an action? |
| [09 Security](modules/09-security.md) | How do I limit what an attack can reach? |
| [10 Deployments and concurrency](modules/10-deployments-and-concurrency.md) | How does production never get an older version? |
| [11 Runners and governance](modules/11-runners-and-governance.md) | Which machines and which rules does an organization need? |
| [12 Operation, limits and cost](modules/12-operation-limits-and-cost.md) | How do I find an error, stay below the limits and pay less? |

The syllabus follows the [documentation of GitHub Actions](https://docs.github.com/en/actions) and the [skills measured by the exam GH-200](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/gh-200).

### Out of scope

| Topic | Reason |
| :-- | :-- |
| Agentic workflows and Copilot | They are products of their own that only run on GitHub Actions |
| Moving from another CI system with GitHub Actions Importer | It is a single task with its own guide. The modules explain the target |
| Set-up of each cloud for OpenID Connect | Each provider has its own page. Module 09 explains the token and the trust, which are the same for all |
| Installing ARC in a cluster | It needs Kubernetes and an organization. Module 11 explains how it works and how it fails |

## Run the examples

```bash
mise install
mise exec -- npm install
mise exec -- npm test
mise exec -- npm run typecheck
mise exec -- npm run demo:e2e   # runs CI of the shop with act; the first run loads one action from GitHub
```

| Part | Content |
| :-- | :-- |
| `examples/shop` | A small project with four workflows and an action of its own. GitHub does not run them here, because they are not in the root |
| `examples/insecure`, `examples/too-new` | Files that the checkers must report |
| `examples/lib/matrix-jobs.ts`, `examples/lib/concurrency-group.ts` | The jobs of a matrix and a concurrency group, also in `examples/python` and `examples/scala` |
| `examples/tla` | Bounded models of the concurrency group |
| other files in `examples/lib` | Small models of the runner and the service: a step, expressions, the job graph, the search for a cache, and the subject of a token |

The small models follow the documentation. They are not the code of GitHub.

## Demo project

The [shop](examples/shop/.github/workflows/ci.yml) tests on two versions of Node, measures its file with [its own action](examples/shop/.github/actions/size-limit/action.yml), and has one gate as the required check. [Its deployment](examples/shop/.github/workflows/deploy.yml) builds once in a reusable workflow, signs the file, waits for the environment, checks the signature and uses a token without a stored key. `npm run demo:e2e` runs the tests and the gate twice on your computer: once green, and once red because the file is too large. The deployment needs GitHub and is only checked by actionlint and zizmor.

## Certifications & Exams

| Exam | Vendor | Status | Format | Preparation |
| :-- | :-- | :-- | :-- | :-- |
| [GH-200 GitHub Actions](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/gh-200) | GitHub and Microsoft | Active; skills measured as of January 2026, read on 2026-12-26 | 100 minutes, proctored, may have interactive parts, 700 points to pass; the number of questions is not published | [62 questions and a mock](exams/gh-200.md), [coverage](exams/README.md) |

The certificate is renewed for free on Microsoft Learn in the six months before it ends. The exam names no version of the service. [The coverage page](exams/README.md#3-exam-delta) lists what is newer than its skills.

## Reference

- [STUDY-PATH.md](STUDY-PATH.md): order, goals and shortcuts
- [CHEATSHEET.md](CHEATSHEET.md): syntax and commands by situation
- [GLOSSARY.md](GLOSSARY.md): terms in English and Czech
