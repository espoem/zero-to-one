# Module 08: Groovy, saved programs and the sandbox

A pipeline can run for hours and survives a restart of the controller. For this, Jenkins runs Groovy in an unusual way. Most strange errors come from here.

## 1. Formal definition

Jenkins translates the Groovy code into **continuation-passing style** (CPS). Each step gets the rest of the program as a value: "when you are ready, continue here". The program can therefore stop at each step, be written to the disk and be loaded again.

```mermaid
sequenceDiagram
    participant P as program on the controller
    participant D as JENKINS_HOME
    participant A as agent
    P->>D: save the state
    P->>A: start sh
    Note over P: the controller restarts
    D->>P: load the state
    A->>P: sh has ended with 0
    P->>D: save the state
```

The command on the agent keeps running during the restart, because it does not belong to the controller. It writes its log and its exit code into files. The live test restarts the controller during a `sleep` and gets a green build.

## 2. What is saved

At each step, all local variables are saved. So each one must be serializable. A `Matcher` or an open stream is not:

```groovy
def m = ('v1' =~ /v(.)/)   // a java.util.regex.Matcher
sh 'true'                  // NotSerializableException
echo m[0][1]
```

Two ways out: do not keep the object over a step (set the variable to `null` before it), or put the code into a method with `@NonCPS`:

```groovy
@NonCPS
String major(String version) {
  def m = version =~ /v(\d+)/
  m ? m[0][1] : ''
}
```

A `@NonCPS` method runs as normal Groovy, fast and without being saved. It must not call a step or a normal method of the pipeline. When it does, the rest of the method is skipped, and it returns the value of the step or nothing, and the log says `expected to call … but wound up catching …`.

Since many methods of Groovy with a closure (`each`, `collect`) are translated too, they work in a pipeline, but some do not, such as `sort` and `toSorted` with a closure. A `for` loop with an index is always safe. A loop over a `Map` or a `Set` keeps an iterator, which cannot be saved.

## 3. Light Groovy

The program runs on the controller, in one thread at a time for each build and more slowly than normal Groovy. Good code calls steps and computes little:

- Parse a large file on the agent, for example with `jq`, and not with `readFile` and `JsonSlurper`.
- One `sh` with five lines is cheaper than five `sh` steps. Each step is saved and has its own process.
- Prefer a script in the repository to a long loop in Groovy.

## 4. The sandbox

A `Jenkinsfile` runs in the **sandbox**: a list says which methods are allowed. Any other one fails with `Scripts not permitted to use …`, and an administrator can approve this signature.

Do not approve signatures without reading them. `Jenkins.get()` or `new File(...)` give access to the controller. Such a call belongs in a trusted library that offers one harmless step for it.

A script without the sandbox needs approval as a whole. After each change of a single character, it needs approval again.

## 5. Durability

| Setting                 | Behaviour                                        |
| :---------------------- | :----------------------------------------------- |
| `MAX_SURVIVABILITY`     | writes at each step, safest and slowest          |
| `SURVIVABLE_NONATOMIC`  | a bit faster, small risk                         |
| `PERFORMANCE_OPTIMIZED` | writes rarely; survives only an ordered shutdown |

The handbook recommends the fast setting for builds and tests, which can simply run again, and the safest one for pipelines that change production. Set the fast one as the global default and the other one with `durabilityHint` in the options of the job. An option in the Jenkinsfile becomes valid with the next build.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The strange result of a sort**

- **Naive assumption / failure mode:** `list.sort { a, b -> … }` works in a pipeline as in Groovy.
- **Mechanism and observable signal:** the comparison is translated into CPS, but the Java method that calls it is not. The call returns the first result of the comparison, for example `-1`, instead of a list. The build stays green, and the log says `expected to call java.util.ArrayList.sort but wound up catching …`.
- **Production practice and trade-off:** put it into a `@NonCPS` method. This method must not contain any step, not even `echo`.

**Case 2: The controller at 100 percent**

- **Naive assumption / failure mode:** reading a report of 200 MB takes only a moment.
- **Mechanism and observable signal:** `readFile` loads it into the memory of the controller, and `JsonSlurper` makes many objects. The interface stands still for all.
- **Production practice and trade-off:** `jq` on the agent and only the small result in Groovy. The Jenkinsfile then depends on a tool on the agent.

## Expert and Niche Boundary Cases

- **A value over a step — Trigger:** a variable holds a `Matcher`, an iterator or a client object while a step runs. **Observable signal:** `NotSerializableException` with the name of the class, sometimes only from time to time. **Blast radius:** this build. With the fast setting it may appear only at a restart. **Decision/containment rule:** keep only text, numbers, lists and maps in variables. Proof: non-executable — it needs a running controller. The [lab](../examples/live/README.md) shows the exception for a `Matcher`.
- **A step after an error — Trigger:** `sh` fails in the middle of a stage. **Observable signal:** the following steps of the stage do not run, but `post` does. **Blast radius:** a cleanup in the middle of the steps is lost. **Decision/containment rule:** write cleanups into `post { cleanup { … } }` or `finally`. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"the cleanup section runs after a failed step"` asserts that the next step is missing and the cleanup ran.

## Continuity

- **Previous module:** [Module 07: Shared libraries and tests](07-shared-libraries-and-tests.md).
- **Next module:** [Module 09: Safe deployments](09-safe-deployments.md) uses the long life of a pipeline for deployments.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 8 of 12.
- **Owned here:** [jenkins · Module 08 §2 What is saved](#2-what-is-saved).

## Interview Drill

<details><summary>How does a pipeline survive a restart?</summary>

Its state is saved at the steps, and the command on the agent keeps running. See [§1](#1-formal-definition).

</details>

<details><summary>What causes a `NotSerializableException`?</summary>

A variable holds an object that cannot be saved while a step runs. See [§2](#2-what-is-saved).

</details>

<details><summary>What must a `@NonCPS` method not do?</summary>

Call a step. See [§2](#2-what-is-saved).

</details>

<details><summary>Why should the pipeline not parse large files?</summary>

Groovy runs on the controller that all share. See [§3](#3-light-groovy).

</details>

<details><summary>A script needs `Jenkins.get()`. Do you approve it?</summary>

No. It gives access to the whole controller, and an approval is valid for all jobs. A small step in a trusted library is better. See [§4](#4-the-sandbox).

</details>
