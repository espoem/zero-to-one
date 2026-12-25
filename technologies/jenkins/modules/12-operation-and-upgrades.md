# Module 12: Operation and upgrades

A controller becomes slow, full or old. This module shows how to measure, back up and update it, and when several controllers or another tool are better.

## 1. Formal definition

Let $\lambda$ be the builds per hour and $s$ the mean time of a build in hours. Then on average $\lambda \cdot s$ executors are busy. With 120 builds per hour of 10 minutes each, these are 20. At exactly 20 executors, the queue grows without limit, because the arrivals are not regular. Plan for a load of about 70 percent, here 29.

The controller has another limit: the number of running pipelines, their steps and log lines, and the disk.

## 2. Measure

| Question | Where |
| :-- | :-- |
| How long do builds wait? | length of the queue and waiting time, plugin Metrics or Prometheus |
| Is the controller at its limit? | processor, memory after a garbage collection, waiting time of the disk |
| What is slow in a pipeline? | times of the stages, plugin OpenTelemetry for traces |
| Which job fills the disk? | `find "$JENKINS_HOME/jobs" -type d -name builds -prune -exec du -sh {} + \| sort -h` |

Usual causes of a slow controller, from frequent to rare: builds that are never deleted, a slow network disk, heavy Groovy, too many plugins, too little memory.

## 3. Backup

Copy `JENKINS_HOME`, best with a snapshot of the volume, so that the files fit together. Leave out `workspace`, `caches` and the unpacked `war`.

The encrypted secrets can be read only with the files in `secrets/`. The handbook tells you to keep `master.key` separately from the normal backup: whoever finds a backup that contains both has all secrets.

With configuration as code and Jenkinsfiles in Git, the backup is only needed for the history of the builds, the numbers and the secrets. Practise the restore, and check a credential against the system that it opens, because a missing key gives no error in Jenkins. A job that somebody created by hand exists only in `jobs/`. Start the copy without a network, or it starts deploying.

## 4. Updates

| Line   | Rhythm                                                      | For               |
| :----- | :---------------------------------------------------------- | :---------------- |
| weekly | every week                                                  | trying new things |
| LTS    | a new line every twelve weeks, corrections every four weeks | production        |

Read the [upgrade guide](https://www.jenkins.io/doc/upgrade-guide/) of each line that you skip. Then update the image in a test, look at the plugins that do not load, and run a few real jobs.

A way back exists only with the backup: an older version may not understand the files of a newer one.

`Prepare for Shutdown` stops new builds from starting; it does not stop Jenkins. Before an upgrade, wait until the running builds have finished, because a new version may not read a saved pipeline. After a restart with the same version, running pipelines continue, see [Module 08](08-groovy-cps-and-the-sandbox.md#1-formal-definition).

## 5. Several controllers or another tool

Jenkins grows better in number than in size. One controller for each area limits the damage of an error or an update, and each area chooses its time. Configuration as code makes many small ones bearable.

Jenkins fits when you need own machines, unusual systems or old processes with many plugins. For a team whose code is on a forge with built-in pipelines, those are less work: nobody has to run a controller.

For a migration, first move the logic from Groovy into scripts of the project. Then only the order of the stages has to be translated. Run both for a while, and let only one of them deploy.

## 6. Version history

| Version | Date | Important for practice |
| :-- | :-- | :-- |
| 2.0 | April 2016 | pipelines as a part of the standard installation |
| 2.346 LTS | June 2022 | last line with Java 8 |
| 2.479 LTS | October 2024 | needs Java 17 or later, first line with Java 21 as an equal |
| 2.541 LTS | January 2026 | supports Java 25, last line with Java 17 |
| 2.580 LTS | September 2026 | old plugins no longer in the `war`; without a connection to the update center, you have to install them yourself |

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The backup that could not decrypt**

- **Naive assumption / failure mode:** a copy of `jobs/` and the XML files is a backup.
- **Mechanism and observable signal:** `secrets/` was missing. The controller starts, the credential is in the list, and a build with it can end with success. But the step gets the encrypted text `{…}` as the value, and only the target system refuses it. The log of the start says `identity.key.enc is corrupted`.
- **Production practice and trade-off:** keep the keys separately and practise the restore. Two places are more work, and that is the point.

**Case 2: The test copy that deployed**

- **Naive assumption / failure mode:** a restored controller is only for a look.
- **Mechanism and observable signal:** it had all schedules and webhooks and started the nightly deployment a second time.
- **Production practice and trade-off:** start the copy without a network and let a script in `init.groovy.d` call `Jenkins.get().doQuietDown()`, so that no build starts before you log in. The state of `Prepare for Shutdown` is not saved in a backup. Then remove the triggers.

## Expert and Niche Boundary Cases

- **A restart during a build — Trigger:** the controller is restarted while a pipeline runs. **Observable signal:** the log says `Resuming build`, and the pipeline continues. **Blast radius:** builds with the fast setting for durability can be lost after a crash. **Decision/containment rule:** stop it in an orderly way, and update only when no pipeline runs. Proof: non-executable — it needs a running controller. The [lab](../examples/live/README.md) shows the line `Resuming build` and the result `SUCCESS`.
- **Agents with an old Java — Trigger:** the controller is updated, and an agent still runs Java 17. **Observable signal:** the agent does not connect, and builds with its label wait. **Blast radius:** all jobs of this label. **Decision/containment rule:** update the agents before or together with the controller, and take their images from the same release. Proof: non-executable — it needs an agent with an unsupported Java version; the policy page of Jenkins says that the rule covers agents.

## Continuity

- **Previous module:** [Module 11: Security](11-security.md).
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 12 of 12.
- **Owned here:** [jenkins · Module 12 §3 Backup](#3-backup).

## Interview Drill

<details><summary>120 builds per hour take 10 minutes each. How many executors do you need?</summary>

20 are busy on average, so about 29 for a load of 70 percent. See [§1](#1-formal-definition).

</details>

<details><summary>Which files do you keep separately from the backup?</summary>

`master.key`, because it opens all secrets. See [§3](#3-backup).

</details>

<details><summary>Weekly or LTS in production?</summary>

LTS. See [§4](#4-updates).

</details>

<details><summary>What is a frequent reason for a slow controller?</summary>

Old builds that nobody deletes, on a slow disk. See [§2](#2-measure).

</details>

<details><summary>How do you prepare a move to another tool?</summary>

Move the logic from Groovy into scripts of the project. See [§5](#5-several-controllers-or-another-tool).

</details>
