# Module 07: Shared libraries and tests

When ten projects contain the same thirty lines, a correction has to happen ten times. A shared library holds these lines once, with a version and with tests.

## 1. Formal definition

A shared library is a Git repository with a fixed structure:

```text
library/
├── vars/deployShop.groovy             a step: the name of the file is the name of the step
├── src/org/example/Release.groovy     classes
└── resources/                         files for libraryResource
```

```groovy
@Library('shop-library@v2.3') _

pipeline {
  agent none
  stages {
    stage('Deploy') {
      agent { label 'linux' }
      steps { deployShop environment: 'production', file: 'dist/shop.txt' }
    }
  }
}
```

The part after `@` is a branch, a tag or a commit. The underscore is needed because Groovy wants to attach the annotation to something.

## 2. A step

The method `call` makes the file usable like a built-in step. This is the step of the lab:

```groovy
import org.example.Release

def call(Map args) {
  def release = new Release(args.environment, env.BUILD_NUMBER as int)
  milestone label: "before ${release.target}"
  lock(resource: "deploy-${release.target}", inversePrecedence: true) {
    milestone label: "deploy ${release.target}"
    // deploy with the credentials
  }
}
```

Check the arguments first and stop with a clear message. A `Map` lets you add options later without breaking the callers.

A library can also contain a whole pipeline. This helps when many projects are really equal. When each project needs a switch, the library soon has thirty switches and nobody understands it. Small steps age better.

## 3. Trust

| Place of the configuration | Runs                                                   |
| :------------------------- | :----------------------------------------------------- |
| global, trusted            | without the sandbox, with all rights on the controller |
| global, untrusted          | in the sandbox like each pipeline                      |
| folder                     | always in the sandbox                                  |

Whoever can push to a trusted library is an administrator of Jenkins in fact. Protect all its branches and tags in the same way, because a project can load any of them when the version may be overridden. Or switch this option off, or define the library as untrusted.

The classes of a pipeline are saved with it. So a class in `src` has to implement `Serializable`, see [Module 08](08-groovy-cps-and-the-sandbox.md#2-what-is-saved).

## 4. Versions

A default version `main` gives each project the newest state at once, also the errors. A tag gives control and needs updates.

A usual middle way: projects use a branch such as `v2`, which gets the compatible changes, or a fixed tag such as `v2.3.1`, and new major versions get a new name. Before you move the branch, run a few real projects with the new commit: `@Library('shop-library@candidate') _`.

The option to override the version in the `Jenkinsfile` must be allowed for this in the configuration of the library.

## 5. Tests without a server

The library [JenkinsPipelineUnit](https://github.com/jenkinsci/JenkinsPipelineUnit) runs a `Jenkinsfile` in a normal test. The steps are replaced by functions that do nothing and are recorded; steps of plugins have to be registered in the test. The [tests of this track](../examples/scala/ShopPipeline.test.scala) load the same `Jenkinsfile` and the same library as the lab:

```scala
test("a feature branch checks and packages but does not deploy") {
  val lab = PipelineLab("feature/price")
  assertEquals(lab.run(), None)
  assert(lab.shells.contains("./build.sh package"))
  assert(!lab.names.contains("lock"))
}
```

| Level | Finds | Does not find |
| :-- | :-- | :-- |
| declarative linter (`/pipeline-model-converter/validate`) | wrong structure | wrong logic |
| simulated pipeline | conditions, order, wrong calls of the library | sandbox, saving of objects, real plugins |
| test controller | the rest | little, but it takes minutes |

Classes in `src` without steps can be tested like any other class.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The correction that stopped forty projects**

- **Naive assumption / failure mode:** a small change in the library needs no test.
- **Mechanism and observable signal:** all projects use `main`. An option was renamed, and within a minute all builds failed.
- **Production practice and trade-off:** tags for users, tests for the library, and a try with real projects. An urgent correction then takes a few minutes longer.

**Case 2: The library as a back door**

- **Naive assumption / failure mode:** the library is only a tool of the build team.
- **Mechanism and observable signal:** it is trusted, and thirty people can push. One change can read all secrets of the controller.
- **Production practice and trade-off:** protect all branches and tags, or make the library untrusted. An untrusted one cannot use internal classes, which it rarely needs.

## Expert and Niche Boundary Cases

- **A wrong argument — Trigger:** a project calls the step with `environment: "prod"`. **Observable signal:** the build ends with `unknown environment: prod` before anything is locked. **Blast radius:** only this build. **Decision/containment rule:** check arguments in the constructor or at the start of `call`, before the first step with an effect. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"the library refuses an unknown environment before it takes the lock"` asserts the message and that no lock was taken.
- **A test that is too friendly — Trigger:** the simulated pipeline runs, the real one fails. **Observable signal:** `NotSerializableException` or `Scripts not permitted` on the controller. **Blast radius:** a false feeling of safety. **Decision/containment rule:** keep a small job on a test controller that uses each step of the library once. Proof: non-executable — it needs a running controller. The [lab](../examples/live/README.md) shows an error that the simulated pipeline does not show.

## Continuity

- **Previous module:** [Module 06: Credentials and secrets](06-credentials-and-secrets.md).
- **Next module:** [Module 08: Groovy, saved programs and the sandbox](08-groovy-cps-and-the-sandbox.md) explains why this Groovy behaves differently from a normal program.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 7 of 12.
- **Owned here:** [jenkins · Module 07 §3 Trust](#3-trust).

## Interview Drill

<details><summary>What does the file name in `vars/` mean?</summary>

It is the name of the step. See [§1](#1-formal-definition).

</details>

<details><summary>What is a trusted library allowed to do?</summary>

Everything on the controller, without the sandbox. See [§3](#3-trust).

</details>

<details><summary>Why should projects name a version of the library?</summary>

With a fixed tag, a change reaches them only when they name a new one. With a version branch, it arrives when the branch moves. See [§4](#4-versions).

</details>

<details><summary>What does a simulated pipeline not find?</summary>

Problems with saved objects, the sandbox and real plugins. See [§5](#5-tests-without-a-server).

</details>

<details><summary>Why does a class in `src` implement `Serializable`?</summary>

It is saved together with the pipeline. See [§3](#3-trust).

</details>
