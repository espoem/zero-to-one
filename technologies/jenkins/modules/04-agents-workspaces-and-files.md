# Module 04: Agents, workspaces and files

A stage runs somewhere and leaves files there. The next stage may run on another machine. What has to move must be named.

## 1. Formal definition

A **label** is a word on an agent. A label expression such as `linux && docker` selects agents. A **workspace** is a folder on an agent for one job. When two builds of the same job run at once on one agent, the second one gets a folder with the ending `@2`.

A workspace is a cache and no storage: the next build may run on another agent, or find the files of the last build.

| Declaration                            | Meaning                                 |
| :------------------------------------- | :-------------------------------------- |
| `agent any`                            | any free agent                          |
| `agent { label 'linux' }`              | an agent with this label                |
| `agent none`                           | no common agent; each stage has its own |
| `agent { docker { image 'node:26' } }` | a container on an agent that has Docker |
| `agent { kubernetes { … } }`           | a new pod for this build                |

## 2. Files between stages

| Way                         | Lives until          | Use                                 |
| :-------------------------- | :------------------- | :---------------------------------- |
| `stash` / `unstash`         | the end of the build | small files between agents          |
| `archiveArtifacts`          | the build is deleted | results for people and later builds |
| a package or image registry | you delete it        | everything that is deployed         |

A stash goes through the controller: it is packed, sent, stored in `JENKINS_HOME` and sent again. For large files this is slow for everybody. Push an image or a package instead, and pass only its name.

`archiveArtifacts artifacts: 'dist/**', fingerprint: true` also stores a checksum. With it, Jenkins finds in which builds a file was used.

## 3. Containers for tools

A container brings the tools in a fixed version, so an agent only needs a container engine:

```groovy
agent {
  docker {
    image 'node:26.13.0-trixie-slim'
    args '-v npm-cache:/home/node/.npm'
    reuseNode true
  }
}
```

`reuseNode true` runs the container on the agent of the pipeline with the same workspace, so the pipeline needs an agent with Docker, for example `agent { label 'docker' }`. Without `reuseNode`, put the label into the `docker` block.

Jenkins starts the container with the user of the agent. Images that expect root then cannot write to their home folder. Set `HOME` to a folder in the workspace.

An agent that can use the Docker socket of its host has the rights of root on this host. Use separate machines for it, or build images without the daemon of the host, for example with BuildKit without root, or with Buildah, which has no daemon.

## 4. Agents for one build

Fixed agents collect rests: old files, changed tools, running processes. An agent for one build starts empty and disappears.

```groovy
agent {
  kubernetes {
    defaultContainer 'node'
    yaml '''
      apiVersion: v1
      kind: Pod
      spec:
        containers:
          - name: node
            image: node:26.13.0-trixie-slim
            command: [sleep]
            args: [infinity]
            resources: { requests: { cpu: "1", memory: 1Gi } }
    '''
  }
}
```

The price is the time for the start and an empty cache. A cache then has to come from outside: a volume, an image that contains the packages, or a proxy for packages.

## 5. Clean up

`cleanWs()` from the plugin Workspace Cleanup deletes the workspace. `deleteDir()` from the basic steps deletes the current folder and needs no plugin.

Clean before the build when old files could change the result, and after it when secrets were written or the disk is small. A full checkout each time is safe but slow for a large repository. A middle way is `git reset --hard` and then `git clean -ffdx`: the first takes back changed files, the second removes everything that is not in Git.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The package from yesterday**

- **Naive assumption / failure mode:** the stage `Deploy` finds `dist` in its workspace.
- **Mechanism and observable signal:** it ran on another agent, or `package` failed quietly. The folder contained the file of an older build, and exactly this one was deployed.
- **Production practice and trade-off:** `stash` and `unstash` or a registry with a name per build. Delete the output folder before the build, because `stash` would also pack an old file. A missing file is then an error and not an old version.

**Case 2: The slow controller**

- **Naive assumption / failure mode:** `stash` is the simple way for all files.
- **Mechanism and observable signal:** a folder with 2 GB of packages goes through the controller for each of six parallel stages. The interface reacts slowly, and the disk is full.
- **Production practice and trade-off:** stash only what the next stage needs. Install packages again from a cache near the agents.

## Expert and Niche Boundary Cases

- **No workspace in the last section — Trigger:** the pipeline has `agent none`, and its `post` section calls `junit` or `sh`. **Observable signal:** `Attempted to execute a step that requires a node context while 'agent none' was specified`. **Blast radius:** the report is lost, and the real error is hard to find. **Decision/containment rule:** put the step into the `post` section of the stage, where the files are, or open a `node` in the section. Proof: non-executable — the simulated pipeline has no workspace, so it cannot miss one; the message comes from the steps of a real controller.
- **Only the right branch deploys — Trigger:** a feature branch builds a package and archives it. **Observable signal:** no deployment, although the package is there. **Blast radius:** none; the package can be tested by hand. **Decision/containment rule:** keep the build of the package the same for all branches, and only the deployment behind a condition. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"a feature branch checks and packages but does not deploy"` asserts that the package is built and the lock is never taken.

## Continuity

- **Previous module:** [Module 03: Conditions, parallel stages and matrix](03-conditions-parallel-and-matrix.md).
- **Next module:** [Module 05: Multibranch projects and triggers](05-multibranch-and-triggers.md) starts these pipelines for each branch.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 4 of 12.
- **Owned here:** [jenkins · Module 04 §2 Files between stages](#2-files-between-stages).

## Interview Drill

<details><summary>What happens to the workspace between two builds?</summary>

It can stay with old files, or the next build uses another agent. Do not rely on it. See [§1](#1-formal-definition).

</details>

<details><summary>When do you use `stash` and when `archiveArtifacts`?</summary>

`stash` for small files inside one build, archives for results that stay. See [§2](#2-files-between-stages).

</details>

<details><summary>Why is access to the Docker socket dangerous?</summary>

It gives the rights of root on the host. See [§3](#3-containers-for-tools).

</details>

<details><summary>What does an agent for one build cost?</summary>

Time for the start and the lost cache. See [§4](#4-agents-for-one-build).

</details>

<details><summary>Why does `junit` fail in the `post` section of a pipeline with `agent none`?</summary>

There is no workspace. See the `post` section of the stage. See [§1](#1-formal-definition).

</details>
