# Module 10: Configuration as code and plugins

A controller that was set up by hand can be neither repeated nor reviewed. With its configuration and the list of plugins in Git, a new one starts in minutes.

## 1. Formal definition

The plugin **Configuration as Code** (JCasC) reads YAML files at the start and sets the settings through the same code as the pages of the interface. The state after the start is therefore a function of three things: the image, the list of plugins and the YAML.

```yaml
jenkins:
  numExecutors: 0
  authorizationStrategy:
    loggedInUsersCanDoAnything: { allowAnonymousRead: false }
  securityRealm:
    local:
      allowsSignup: false
      users: [{ id: admin, password: '${LAB_ADMIN_PASSWORD}' }]
unclassified:
  location: { url: https://jenkins.example.com/ }
```

Without an `authorizationStrategy`, a new controller lets everybody do everything, even with users. [Module 11](11-security.md) shows finer rights.

`CASC_JENKINS_CONFIG` names a file, a folder or an address. Secrets come from environment variables, files or a secret store.

A change in the interface still works, but is lost at the next start if the file sets this value. Settings that the file does not name stay in the volume. The page of the plugin shows the current state as YAML. Use it as a source for snippets and not as a finished file.

## 2. An own image

```dockerfile
FROM docker.io/jenkins/jenkins:2.580.3-lts-jdk25
COPY plugins.txt /usr/share/jenkins/ref/plugins.txt
RUN jenkins-plugin-cli --plugin-file /usr/share/jenkins/ref/plugins.txt
COPY jenkins.yaml /usr/share/jenkins/ref/jenkins.yaml
ENV CASC_JENKINS_CONFIG=/usr/share/jenkins/ref/jenkins.yaml
```

Files in `/usr/share/jenkins/ref` are copied to `JENKINS_HOME` at the start, but do not replace existing ones by default. This is a frequent surprise with an old volume: the new `jenkins.yaml` does not arrive. The example avoids it, because the variable points to the file in the image.

## 3. Plugins

Nearly everything in Jenkins is a plugin, also the pipeline. Each one runs with all rights in the process of the controller.

- Write exact versions into `plugins.txt`. The tool also installs the plugins that these need, and those get the version that is needed or newer. List them too when a build must be repeatable.
- Install few. Each one is code that you have to update and trust.
- Look at the page of a plugin before you take it: last release, open security notes, number of installations.
- Read the [security advisories](https://www.jenkins.io/security/advisories/). Most of them are about plugins.

**Then vs now:** Blue Ocean was the modern interface for pipelines. The update center now marks it as deprecated. The plugin Pipeline Graph View shows the graph on the normal pages.

## 4. Jobs as code

Someone has to create the first jobs. The plugin Job DSL does it with a script, which JCasC can start:

```yaml
jobs:
  - script: |
      multibranchPipelineJob('shop') {
        branchSources { git { id('shop'); remote('https://git.example.com/shop.git') } }
      }
```

An organization folder needs even less: it finds the projects itself.

Avoid freestyle jobs for new work. Their configuration is only in Jenkins and has no history in Git.

## 5. Change the configuration

1. Change the file in a branch and start a container with it, as the [lab](../examples/live/README.md) does.
2. Ask it over the API whether the settings are there. The live tests check the executors, the rights and the jobs.
3. Merge, build the image and replace the controller at a quiet time.

JCasC can also load the file again without a restart. Some settings then keep old parts: a removed entry is not always deleted. A restart does not help when the volume still has them. Write an empty value, such as `nodes: []`, or start with an empty volume to see the truth.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The change that disappeared**

- **Naive assumption / failure mode:** an administrator added an agent in the interface.
- **Mechanism and observable signal:** after the next restart it is gone, because the file has a list of agents, and the new one is not in it.
- **Production practice and trade-off:** one way for changes, and a message on the start page that says so. In an emergency, change it by hand and write it into the file on the same day.

**Case 2: The update that brought two others**

- **Naive assumption / failure mode:** a new version of one plugin is a small step.
- **Mechanism and observable signal:** it needed a newer version of the plugin for credentials, and this one a newer core. After the restart, twelve plugins did not load.
- **Production practice and trade-off:** change the list, build the image and start it in a test. This takes ten minutes and shows the error before the users do.

## Expert and Niche Boundary Cases

- **An old volume and a new image — Trigger:** a file in `ref` was changed, and the volume already has one. **Observable signal:** Jenkins starts with the old file, without an error. **Blast radius:** a security setting that everybody believes to be active. **Decision/containment rule:** read the configuration from a path inside of the image, or set the option to override for this file. Proof: non-executable — it needs a start of the controller with a changed image, and the lab has no test for it.
- **An unknown key — Trigger:** the YAML has a key of a plugin that is not installed. **Observable signal:** Jenkins does not start, and the log names the key. **Blast radius:** the whole controller, after a change of one line. **Decision/containment rule:** test the pair of plugin list and YAML together in one image. Proof: non-executable — it needs a start of the controller with a changed image, and the lab has no test for it.

## Continuity

- **Previous module:** [Module 09: Safe deployments](09-safe-deployments.md).
- **Next module:** [Module 11: Security](11-security.md) uses it to set rights.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 10 of 12.
- **Owned here:** [jenkins · Module 10 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What does Configuration as Code replace?</summary>

The settings by hand in the interface. See [§1](#1-formal-definition).

</details>

<details><summary>Why did the changed file in `ref` not arrive?</summary>

A file of this name already existed in the volume. See [§2](#2-an-own-image).

</details>

<details><summary>Which rights does a plugin have?</summary>

All rights of the controller. See [§3](#3-plugins).

</details>

<details><summary>How do you test an update of plugins?</summary>

Build an image with the new list and start it with the real YAML. See [§5](#5-change-the-configuration).

</details>

<details><summary>Should a new project use Blue Ocean?</summary>

No, it is marked as deprecated. See [§3](#3-plugins).

</details>
