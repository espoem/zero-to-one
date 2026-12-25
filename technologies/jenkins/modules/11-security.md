# Module 11: Security

Jenkins starts programs on many machines and knows the keys to production. Whoever controls it controls the rest. The defaults are better than in the past, but some decisions stay with you.

## 1. Formal definition

Three questions belong together:

| Question                            | Part                                                      |
| :---------------------------------- | :-------------------------------------------------------- |
| Who are you?                        | **security realm**: own users, LDAP, SAML, OpenID Connect |
| What may you do?                    | **authorization strategy**: matrix, project matrix, roles |
| With which rights does a build run? | **build authorization**                                   |

Permissions have a hierarchy. `Overall/Administer` contains everything. `Job/Configure` is more than it sounds: who changes a job can run code on its agents and use its credentials.

`Overall/Read` together with `Job/Read` for anonymous visitors shows the names of jobs and the logs. Give them only on purpose.

## 2. Rights for teams

```yaml
jenkins:
  authorizationStrategy:
    globalMatrix:
      entries:
        - group: { name: platform, permissions: [Overall/Administer] }
        - group: { name: developers, permissions: [Overall/Read, Job/Read, Job/Build] }
```

Give rights to groups and not to people. With folders and the project matrix or the plugin Role Strategy, a team gets more rights in its own folder only.

"Everybody who is logged in may do everything" is an option in the interface. It is right only for one person.

## 3. Builds and their rights

By default, a build runs as the internal user `SYSTEM`, which may start every other job. A person without the right to deploy can then change a job that calls the deployment. The plugin Authorize Project lets a build run with the rights of the person who started it.

Agents can be attacked too. Every build on a fixed agent can leave something for the next one. Separate agents for production from agents for pull requests. A label alone does not do this, because each Jenkinsfile can name it: restrict the agent to certain jobs, for example with the plugin Job Restrictions, or use a second controller. Better still, use agents for one build.

## 4. Requests from outside

- **CSRF:** a foreign website could send a request with your login. Jenkins therefore wants a **crumb** in each POST, a value that belongs to the session. With an API token instead of a password, no crumb is needed.
- **API token:** each person creates own ones and can delete each one alone. Use them for scripts, never the password.
- **Webhooks:** check the signature of the Git server where the plugin supports it. The address is known quickly.
- **TLS:** put a reverse proxy in front, and set the right address in the location, or links and WebSocket connections break.

## 5. The keys to everything

The **script console** at `/script` runs Groovy with all rights of the process. For an administrator it is useful. For an attacker with an administrator's session it is the end: one line shows each secret in clear text.

So keep the number of administrators small, use two factors at the login (through an external identity provider, because Jenkins has none of its own), and do not put Jenkins on the open internet. The lists of the internet are full of controllers with open consoles that mine coins.

Update quickly after a security advisory. The LTS line gets corrections every four weeks, and between them when it is urgent.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The small right that was a large one**

- **Naive assumption / failure mode:** `Job/Configure` lets the team change its own jobs.
- **Mechanism and observable signal:** the job runs on an agent with the key for production. A changed step prints the key.
- **Production practice and trade-off:** `Jenkinsfile` in Git with review, only few people with `Configure`, and no key on the agent: the deployment gets it as a credential of its own folder. Urgent changes then go through Git too.

**Case 2: A script with a password**

- **Naive assumption / failure mode:** the script for the nightly start uses the login of a colleague.
- **Mechanism and observable signal:** the colleague changes the password, and the script fails. Until then, the password was in a file with all rights of this person.
- **Production practice and trade-off:** an own account for the machine with few rights and an API token. Somebody has to manage these accounts.

## Expert and Niche Boundary Cases

- **A POST from a script — Trigger:** a script starts a build with user name and password. **Observable signal:** status 403 and `No valid crumb was included in the request`. **Blast radius:** none, but people then switch the protection off for all. **Decision/containment rule:** use an API token, or fetch a crumb and keep the cookie of the session. Proof: non-executable — it needs a running controller. The [lab](../examples/live/README.md) shows status 403.
- **Everything through the sandbox — Trigger:** a pipeline calls a class of the controller. **Observable signal:** `Scripts not permitted to use staticMethod jenkins.model.Jenkins get`. **Blast radius:** after an approval: all jobs and all secrets. **Decision/containment rule:** refuse, and ask what the pipeline really needs. Proof: non-executable — it needs a running controller. The [lab](../examples/live/README.md) shows the message and the result `FAILURE`.

## Continuity

- **Previous module:** [Module 10: Configuration as code and plugins](10-configuration-as-code-and-plugins.md).
- **Next module:** [Module 12: Operation and upgrades](12-operation-and-upgrades.md) keeps the controller alive over the years.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 11 of 12.
- **Owned here:** [jenkins · Module 11 §4 Requests from outside](#4-requests-from-outside).

## Interview Drill

<details><summary>Why is `Job/Configure` a strong right?</summary>

It allows running code on the agents and using the credentials of the job. See [§1](#1-formal-definition).

</details>

<details><summary>What is a crumb?</summary>

A value that belongs to the session and protects a POST against foreign websites. See [§4](#4-requests-from-outside).

</details>

<details><summary>With which rights does a build run by default?</summary>

As `SYSTEM`. The plugin Authorize Project changes it. See [§3](#3-builds-and-their-rights).

</details>

<details><summary>How does a script log in?</summary>

With an API token of an own account. See [§4](#4-requests-from-outside).

</details>

<details><summary>Why is the script console so dangerous?</summary>

It runs any code in the process that knows all secrets. See [§5](#5-the-keys-to-everything).

</details>
