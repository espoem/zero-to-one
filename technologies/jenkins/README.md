# Jenkins: from one build to an operated controller

This track teaches Jenkins from the first build up to safe deployments, shared libraries, configuration as code and the operation of a controller. It is complete on its own: you need no other track to follow it. It explains the LTS line 2.580.

Verified against Jenkins 2.580.3 LTS with Java 25, JenkinsPipelineUnit 1.32, Node.js 26.13.0, TypeScript 7.1.2, Python 3.15.3 and Scala 3.10.1 on 2026-12-25. The versions of the plugins are in [`plugins.txt`](examples/live/controller/plugins.txt).

## Prerequisites

- You can use a terminal and Git, and you can read a small shell script.
- For the examples you need [mise](https://mise.jdx.dev/). Only the lab needs a container engine and about 2 GB of memory.

## Syllabus

| Module | Question that it answers |
| :-- | :-- |
| [01 Controller, agents and builds](modules/01-controller-agents-and-builds.md) | Who plans, who works, and where are the data? |
| [02 The declarative pipeline](modules/02-declarative-pipeline.md) | How does a file describe a build? |
| [03 Conditions, parallel stages and matrix](modules/03-conditions-parallel-and-matrix.md) | Which stages run, and which ones at the same time? |
| [04 Agents, workspaces and files](modules/04-agents-workspaces-and-files.md) | On which machine, and how do files move? |
| [05 Multibranch projects and triggers](modules/05-multibranch-and-triggers.md) | What starts a build, and for which branch? |
| [06 Credentials and secrets](modules/06-credentials-and-secrets.md) | How does a build get a secret, and who can read it? |
| [07 Shared libraries and tests](modules/07-shared-libraries-and-tests.md) | How do many projects share steps with a version and tests? |
| [08 Groovy, saved programs and the sandbox](modules/08-groovy-cps-and-the-sandbox.md) | Why does this Groovy behave differently? |
| [09 Safe deployments](modules/09-safe-deployments.md) | How does production never get an older version? |
| [10 Configuration as code and plugins](modules/10-configuration-as-code-and-plugins.md) | How does a controller come out of Git? |
| [11 Security](modules/11-security.md) | Who may do what, and with which rights does a build run? |
| [12 Operation and upgrades](modules/12-operation-and-upgrades.md) | How do I measure, back up, update and replace it? |

The syllabus follows the [Jenkins handbook](https://www.jenkins.io/doc/book/).

### Out of scope

| Topic | Reason |
| :-- | :-- |
| Freestyle and Maven jobs in detail | Their configuration is not in Git. Module 10 explains why new work uses pipelines |
| Writing plugins in Java | It is development for Jenkins and has an own guide. Module 07 shows shared libraries, which are enough for most needs |
| CloudBees CI | It is a commercial product with own functions |
| Agents on Windows and macOS | They need own machines. Module 01 names the ways to connect them |

## Run the examples

```bash
mise install
mise exec -- npm install
mise exec -- npm test
mise exec -- npm run typecheck
mise exec -- npm run demo:e2e   # the lab, needs a container engine
```

| Part | Content |
| :-- | :-- |
| `examples/scala` | Tests that run the real `Jenkinsfile` and the shared library without a server |
| `examples/live` | The lab: a controller from configuration as code, one agent, a shop project and a shared library |
| `examples/lib`, `examples/python/lib`, `examples/scala/lib` | The cells of a matrix in three languages |
| `examples/lib/deploy-gate.ts`, `examples/tla` | The gate for deployments and its bounded model |

## Demo project

[The lab](examples/live/README.md) builds a small shop in a multibranch project. Only `main` deploys, through a lock and a milestone. The tests also restart the controller during a build.

## Certifications & Exams

**The present state of the official exam could not be confirmed.** CloudBees offered the exam Certified Jenkins Engineer (CJE). On 2026-12-25, the [old page of the exam](https://www.cloudbees.com/jenkins/certification) led to the home page, and the page of the training and the study guide were not found. Ask CloudBees before you plan or pay for anything.

| Exam | Status | Preparation |
| :-- | :-- | :-- |
| Certified Jenkins Engineer (CloudBees) | (unverified) No public page with a date, a price or objectives was found on 2026-12-25 | The modules cover the handbook, but no claim about the exam is possible |
| Technical interview | The recognised substitute | [60 questions, 8 of them hands-on, and a mock](exams/interview.md) |

## Reference

- [STUDY-PATH.md](STUDY-PATH.md): order, goals and shortcuts
- [CHEATSHEET.md](CHEATSHEET.md): syntax and commands by situation
- [GLOSSARY.md](GLOSSARY.md): terms in English and Czech
