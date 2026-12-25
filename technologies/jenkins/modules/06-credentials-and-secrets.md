# Module 06: Credentials and secrets

A build needs tokens and passwords, and its log is read by many people. Jenkins stores secrets encrypted and gives them to a build for a short time.

## 1. Formal definition

A **credential** has an id, a kind and a scope. Kinds are secret text, user name with password, SSH key, secret file and certificate. The pipeline names only the id.

| Scope or place          | Who can use it?                                      |
| :---------------------- | :--------------------------------------------------- |
| `SYSTEM`                | only Jenkins itself, for example to connect an agent |
| `GLOBAL` at the top     | every job on the controller                          |
| credentials of a folder | the jobs in this folder and in all folders below it  |

Jenkins encrypts the values with keys in `JENKINS_HOME/secrets`. This protects a copied `credentials.xml`, but not against somebody who can read the whole folder or run code on the controller.

## 2. Use a secret

```groovy
withCredentials([
  usernamePassword(credentialsId: 'registry', usernameVariable: 'REG_USER', passwordVariable: 'REG_PASSWORD'),
]) {
  sh 'printf %s "$REG_PASSWORD" | docker login registry.example.com -u "$REG_USER" --password-stdin'
}
```

The variables exist only inside the block. In the declarative form, `environment { TOKEN = credentials('shop-token') }` does the same for a stage. In the top section it applies to all stages, also to those that run foreign code.

Single quotes matter twice here: the shell reads the value from the environment, so it does not appear in the command, and Groovy does not store it with the program. Jenkins warns in the log when a secret was put into a text with double quotes.

## 3. What masking does

Inside the block, Jenkins replaces the value in the log by `****`. It also knows some other forms, for example the value in Base64 or in shell quotes, when it stands there alone. The [live test](../examples/live/live.test.ts) shows the limit: the reversed text is readable.

So masking prevents accidents and no intention. A person who can change a pipeline that uses a secret can read the secret. The protection is therefore the question **who may change what runs with it**, not the log.

Very short secrets are not masked at all: the plugin ignores values with fewer than three characters. A value such as `test` is masked, but in each place of the log where the word stands.

## 4. Smaller secrets

- Put credentials into the folder of the team that needs them.
- Use different ones for test and production, and put the production one into an own folder whose jobs build only protected branches. A condition for `main` in the Jenkinsfile prevents accidents, but another branch can remove it.
- `docker login` writes the password into a file of the agent. Set `DOCKER_CONFIG` to a folder of this build and delete it afterwards.
- Prefer short tokens. Some plugins let a build prove itself with a signed token (OpenID Connect), and the cloud gives a key for some minutes. No long secret is stored then.
- An external store such as HashiCorp Vault or the secret manager of a cloud can deliver the values. It has a log of the reads and changes values in one place.

The configuration as code must not contain values, only names of variables: `secret: ${LAB_SHOP_TOKEN}`.

## 5. After a leak

Change the secret first, at the system where it is valid. Then look who used it. Deleting the log of the build comes last: the log was already read, copied and perhaps sent to a log server.

A user with the permission to configure a job can also show stored secrets in other ways. The same is true for everybody who can change a Jenkinsfile or a library that uses them. After such a person has left, change these secrets.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The stars that calmed everybody**

- **Naive assumption / failure mode:** the log shows `****`, so the token is safe.
- **Mechanism and observable signal:** a debug line wrote the token with a space between the letters. Masking looks for the known forms only.
- **Production practice and trade-off:** no output of secrets at all, no `set -x` in scripts with secrets, and short validity. The last one helps against every kind of leak.

**Case 2: One token for all**

- **Naive assumption / failure mode:** a single global token for the registry is simple.
- **Mechanism and observable signal:** each job can use it. A job for a small tool, open for many people, printed it.
- **Production practice and trade-off:** credentials in folders and with few rights. It is more administration, which configuration as code makes bearable.

## Expert and Niche Boundary Cases

- **Another form of the secret — Trigger:** a script changes the value before it prints it. **Observable signal:** the changed text is readable in the log. **Blast radius:** everybody who can read the build. **Decision/containment rule:** treat each value that is computed from a secret as a secret, and do not print it. Proof: non-executable — it needs a running controller. The [lab](../examples/live/README.md) shows that the reversed text is in the log.
- **The secret only behind the lock — Trigger:** a deployment uses a token. **Observable signal:** the log shows `withCredentials` after the lock and the second milestone. **Blast radius:** the token exists only for the seconds of the deployment. **Decision/containment rule:** keep the block as small as possible and inside of the condition for the branch. Proof: [`../examples/scala/ShopPipeline.test.scala`](../examples/scala/ShopPipeline.test.scala) › `"the main branch deploys inside a lock with a milestone on both sides"` asserts the order of milestone, lock, milestone and credentials.

## Continuity

- **Previous module:** [Module 05: Multibranch projects and triggers](05-multibranch-and-triggers.md).
- **Next module:** [Module 07: Shared libraries and tests](07-shared-libraries-and-tests.md) puts such blocks into a common step.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 6 of 12.
- **Owned here:** [jenkins · Module 06 §3 What masking does](#3-what-masking-does).

## Interview Drill

<details><summary>Is a secret safe because the log shows stars?</summary>

No. Masking knows only some forms, and whoever changes the pipeline can read the value. See [§3](#3-what-masking-does).

</details>

<details><summary>Why single quotes around a command with a secret?</summary>

The shell reads it from the environment, and Groovy neither shows nor stores it. See [§2](#2-use-a-secret).

</details>

<details><summary>Where do you store the credentials of one team?</summary>

In their folder, not globally. See [§1](#1-formal-definition).

</details>

<details><summary>What do you do first after a leak?</summary>

Change the secret where it is valid. See [§5](#5-after-a-leak).

</details>

<details><summary>What protects `credentials.xml`?</summary>

Keys in `secrets/`. Who has both has the values. See [§1](#1-formal-definition).

</details>
