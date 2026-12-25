# Module 01: Controller, agents and builds

Jenkins runs jobs when something happens: a push, a time, a click. The controller plans and stores, the agents do the work.

## 1. Formal definition

| Part | Task |
| :-- | :-- |
| controller | web interface, schedule, configuration, results |
| agent (node) | a machine or container that runs steps |
| executor | one slot on an agent; one executor runs one build at a time, or one `agent` section of a pipeline |
| queue | builds that wait for a free executor with the right label |
| job | the description of the work |
| build | one run of a job with a number, a log and a result |

```mermaid
flowchart LR
    G["push or timer"] --> C["controller"]
    C --> Q["queue"]
    Q --> A1["agent linux, 3 executors"]
    Q --> A2["agent windows, 1 executor"]
    A1 -->|"log, results, files"| C
```

The result of a build is one of `SUCCESS`, `UNSTABLE`, `FAILURE`, `NOT_BUILT` or `ABORTED`, from good to bad. A step can only make the result worse, never better. `UNSTABLE` usually means that the build worked and tests failed.

## 2. Where everything is stored

Jenkins has no database. All data are files in `JENKINS_HOME`:

```text
/var/jenkins_home/
├── config.xml, *.xml          settings of the controller and plugins
├── credentials.xml            encrypted secrets
├── secrets/                   the keys for these secrets
├── plugins/
├── nodes/  users/
└── jobs/shop/
    ├── config.xml
    └── builds/42/             log, results, archived files, saved program
```

So the speed of the disk decides about the speed of Jenkins, and a backup is a copy of files, best from a snapshot or a stopped controller. It also means that only one controller can use the folder. Jenkins open source has no second active controller.

## 3. Do not build on the controller

A step on the controller runs as the same user as Jenkins. It can read `credentials.xml` and the keys in `secrets/`, and with them every secret. It can also change the configuration.

Therefore set the number of executors of the built-in node to 0, as the [lab](../examples/live/controller/jenkins.yaml) does with `numExecutors: 0`. All steps such as `sh` then need an agent.

The Groovy code of a pipeline still runs on the controller. Only the steps go to the agent. Heavy work in Groovy, such as reading a large file, therefore slows down everybody, see [Module 08](08-groovy-cps-and-the-sandbox.md#3-light-groovy).

## 4. How an agent connects

| Way | Who opens the connection? | Use |
| :-- | :-- | :-- |
| SSH | the controller | fixed Linux machines |
| inbound | the agent, over TCP or WebSocket | behind a firewall, Windows, containers |
| cloud plugin | the controller creates the agent, often for one build; the agent then connects in one of the ways above | Kubernetes, cloud machines |

An inbound agent proves itself with a secret that belongs to its name. With WebSocket, one HTTPS port is enough for people and agents.

The controller and the agents need a supported Java version. For the LTS line 2.580, these are Java 21 and Java 25.

## 5. Start the lab

The [lab](../examples/live/README.md) has one controller and one agent, both configured by files:

```bash
docker compose -f examples/live/docker-compose.yml up -d --build --wait
npm run test:integration
```

Open `http://127.0.0.1:18080` and log in as `admin` with the password from the compose file. It is an example value that belongs only to this lab. Look at the project `shop`: its branches, its stages and its log.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The build that could read every password**

- **Naive assumption / failure mode:** one executor on the controller is practical for small jobs.
- **Mechanism and observable signal:** a pull request changes the build script. The script runs as the Jenkins user and copies `secrets/` and `credentials.xml`.
- **Production practice and trade-off:** 0 executors on the built-in node, also in a small installation. A second container for an agent costs some memory.

**Case 2: The queue that never ends**

- **Naive assumption / failure mode:** more executors on an agent make builds faster.
- **Mechanism and observable signal:** ten builds share four processor cores. Each one takes longer, and tests with a time limit fail.
- **Production practice and trade-off:** about one executor per core for work that computes, more only for builds that wait. Measure the length of the queue before you add agents.

## Expert and Niche Boundary Cases

- **A green build after a red step — Trigger:** a script calls `catchError` or sets `currentBuild.result = "SUCCESS"` after a failure. **Observable signal:** the assignment has no effect, because the result can only become worse. **Blast radius:** a report that somebody expects to be green stays red. **Decision/containment rule:** decide with `catchError(buildResult: ...)` at the step and not later. Proof: non-executable — the rule belongs to the class `Result` of the core; the simulated pipeline has no real result object.
- **A waiting build without an agent — Trigger:** the label of the build matches no agent. **Observable signal:** the log says `Still waiting to schedule task`, and the build waits without an end. **Blast radius:** the queue fills with builds of this job. **Decision/containment rule:** a `timeout` in the options of a stage with its own agent, because it includes the waiting time. With an agent at the top of the pipeline, the global `timeout` starts only after the agent was found. Proof: non-executable — it needs the queue of a real controller, for example the lab with the agent stopped.

## Continuity

- **Next module:** [Module 02: The declarative pipeline](02-declarative-pipeline.md) describes the work of a job in a file.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 1 of 12.
- **Owned here:** [jenkins · Module 01 §3 Do not build on the controller](#3-do-not-build-on-the-controller).

## Interview Drill

<details><summary>What is an executor?</summary>

A slot on an agent for one build at a time. See [§1](#1-formal-definition).

</details>

<details><summary>Why should the controller have no executors?</summary>

A step there runs as the Jenkins user and can read all secrets. See [§3](#3-do-not-build-on-the-controller).

</details>

<details><summary>Where does Jenkins store its data?</summary>

In files below `JENKINS_HOME`, without a database. See [§2](#2-where-everything-is-stored).

</details>

<details><summary>What is the difference between `UNSTABLE` and `FAILURE`?</summary>

Unstable: it was built, but a step such as `junit` reported failed tests. Failure: a step failed, and this includes a test command that ends with an error. See [§1](#1-formal-definition).

</details>

<details><summary>An agent stands behind a firewall. How does it connect?</summary>

As an inbound agent that opens the connection itself, for example over WebSocket. See [§4](#4-how-an-agent-connects).

</details>
