# Module 09: Security

A pipeline has the keys of production and runs the code of many people. This module names the ways of an attack and closes them one after another.

## 1. Formal definition

Four questions describe the risk of a job:

1. **Input:** who can influence its code or its text?
2. **Rights:** what can its token, its secrets and its network do?
3. **Neighbours:** what can it leave behind for others: a cache, an artifact, files on a runner?
4. **Proof:** how does somebody later check what it built?

An attack needs a yes at 1 and something valuable at 2 or 3. All steps of one job share everything: one bad action reads the memory and the files of all others. So the border of security is the **job**, not the step.

## 2. The token of the job

Each job gets a `GITHUB_TOKEN`, a token of a GitHub App for this repository. It ends with the job.

```yaml
permissions: {} # nothing for all jobs
jobs:
  test:
    permissions:
      contents: read # only what this job needs
```

As soon as you name one permission, all others are `none`. A called workflow cannot raise them. For the event `pull_request` from a fork, the token only reads, whatever is written. This is not true for `pull_request_target`.

`actions/checkout` stores the token for later `git` commands. Set `persist-credentials: false`, unless a later step pushes.

For another repository, the token is not enough. Use a GitHub App with a short token before you use a personal token, which belongs to a person and lives long.

## 3. Text that becomes code

```yaml
- run: echo "${{ github.event.pull_request.title }}" # wrong
```

The runner puts the title into the script before the shell starts. A title `x"; curl … | sh; "` is then a command. The same holds for branch names, texts of issues, e-mail addresses of commits, and inputs.

```yaml
- env:
    TITLE: ${{ github.event.pull_request.title }}
  run: echo "$TITLE" # right
```

A variable is data. The same rule holds for `actions/github-script`: read `process.env.TITLE` and do not write `${{ }}` into the script. The [test](../examples/run-step.test.ts) executes both forms.

## 4. The code of others

A tag can be moved to other code. There are two protections:

- **A lock file.** `gh actions-lock` writes `.github/workflows/actions.lock` with the commit of each action, also of the actions inside of actions, and with the numbers of their repositories. GitHub then runs exactly these. The documentation calls it the strongest protection. It does not cover calls of reusable workflows: those need the full commit in `uses`, and their own repository has its own lock file.
- **The full commit in `uses`**, with the version as a comment. It works everywhere, but an action that you pinned can load others by tag.

```yaml
- uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
```

Dependabot updates both. Wait some days before you take a new version, because bad ones are often found quickly. Read the change, not only the number.

> [!NOTE]
> **Exam delta:** the skills of GH-200 from January 2026 name the full commit as the way to pin. The lock file is newer. For the exam, know the full commit; in practice, prefer the lock file where your tools support it.

## 5. Secrets, or better none

| Level        | Who can use it                                        |
| :----------- | :---------------------------------------------------- |
| organization | the repositories that you choose                      |
| repository   | each workflow in it, so each person with write access |
| environment  | jobs with this `environment`, after its rules         |

With the same name, the closest level wins. GitHub hides the exact text of a secret in the log. It does not hide a part of it, its Base64 form or a field of a JSON secret. A secret that was visible once must be replaced. The API takes a secret only encrypted with the public key of the repository; `gh secret set` does this for you.

`toJSON(secrets)` and `secrets: inherit` give a job more than it needs.

**OpenID Connect** removes the long-lived key of the cloud. With `id-token: write`, the job asks GitHub for a signed token about itself. The cloud checks it and gives short rights. The most important claim is `sub`:

| The job             | `sub`                                       |
| :------------------ | :------------------------------------------ |
| on `main`           | `repo:octo-org/shop:ref:refs/heads/main`    |
| in a pull request   | `repo:octo-org/shop:pull_request`           |
| with an environment | `repo:octo-org/shop:environment:production` |

The trust in the cloud must name the exact value and also the audience. `repo:octo-org/shop:*` accepts each branch and each pull request. The best value is an environment, because its rules then also protect the cloud.

Repositories that were created, renamed or transferred after 15 July 2026 have the numbers of the owner and the repository in the claim: `repo:octo-org@123456/shop@456789:…`. Somebody who later takes a free name does not get your trust. A trust that was written with names does not match there.

## 6. A proof of origin

`actions/attest` signs a statement: this file, with this digest, was built by this workflow from this commit. The job needs `id-token: write`, `attestations: write`, and `contents: read` for the checkout. The other side checks it:

```bash
gh attestation verify dist/cart.js --repo octo-org/shop \
  --signer-workflow octo-org/shop/.github/workflows/build.yml
```

An attestation alone protects nobody. Somebody must check it, before the deployment or in the cluster. And it proves the origin, not that the code is good. When the build is in a reusable workflow, the caller cannot change its steps; this is the way to SLSA Build Level 3.

## 7. Checks for the workflows themselves

[actionlint](https://github.com/rhysd/actionlint) finds errors of syntax and types. [zizmor](https://docs.zizmor.sh/) finds unsafe patterns. This track runs both: the [workflows of the shop](../examples/shop/.github/workflows/deploy.yml) are clean, and the [unsafe examples](../examples/insecure/pull-request-target.yml) must be reported. CodeQL can also read workflows.

Protect `.github/` with `CODEOWNERS` and a ruleset that requires the review of the owners. This protects `main` only: each person with write access can push a changed workflow to another branch and read the secrets of the repository there. So keep important secrets in an environment that accepts only `main`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The role that trusted everybody**

- **Naive assumption / failure mode:** the trust with `repo:octo-org/shop:*` is limited to one repository.
- **Mechanism and observable signal:** each branch and each pull request of the repository matches the star, so a new branch with a changed workflow got the rights of production.
- **Production practice and trade-off:** the exact `sub` with the environment, and the environment allows only `main`. A new environment then needs a change in the cloud.

**Case 2: The action that changed overnight**

- **Naive assumption / failure mode:** a well-known action with `@v4` is safe.
- **Mechanism and observable signal:** the owner lost an account, and the tag pointed to code that printed the memory of the runner into the public log. The own repository had no change.
- **Production practice and trade-off:** a lock file or full commits, small permissions, and no secrets in jobs that run many actions. Updates become work that someone must read.

## Expert and Niche Boundary Cases

- **A star in the trust — Trigger:** a cloud role accepts `repo:octo-org/shop:*`. **Observable signal:** a run of a pull request gets a token of the cloud. **Blast radius:** everything that the role may do. **Decision/containment rule:** write the full subject and check the audience. Proof: [`../examples/oidc-subject.test.ts`](../examples/oidc-subject.test.ts) › `"a star at the end of the trust also lets pull requests in"` asserts that the pull request matches the star and not the exact value.
- **A new repository with an old trust — Trigger:** a project is created or renamed after 15 July 2026 and the trust is copied from an older one. **Observable signal:** the cloud refuses the token although all names are right. **Blast radius:** all deployments of this repository. **Decision/containment rule:** print the claim once in a test job and write the trust with the numbers. Proof: [`../examples/oidc-subject.test.ts`](../examples/oidc-subject.test.ts) › `"the subject with numbers does not match a trust that was written with names"` asserts that the old trust does not match.
- **All secrets as one text — Trigger:** a job writes `toJSON(secrets)` into its environment. **Observable signal:** each action of the job can read all of them. **Blast radius:** every system that a secret opens. **Decision/containment rule:** pass single secrets to single steps. Proof: [`../examples/workflows.test.ts`](../examples/workflows.test.ts) › `"zizmor reports toJSON(secrets) and a checkout that leaves its token behind"` asserts both findings.
- **A title as a program — Trigger:** `${{ }}` with a text from outside stands inside of `run`. **Observable signal:** the log shows the result of a second command. **Blast radius:** the token and the secrets of the job. **Decision/containment rule:** put the value into `env` and use a quoted variable. Proof: [`../examples/run-step.test.ts`](../examples/run-step.test.ts) › `"a title inside of run becomes a part of the script"` asserts that the first form runs the text and the second prints it.

## Continuity

- **Previous module:** [Module 08: Writing and releasing actions](08-writing-and-releasing-actions.md).
- **Next module:** [Module 10: Deployments and concurrency](10-deployments-and-concurrency.md) uses these rights to deploy.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 9 of 12.
- **Owned here:** [github-actions · Module 09 §5 Secrets, or better none](#5-secrets-or-better-none).

## Interview Drill

<details><summary>What happens to the other permissions when you name one?</summary>

They become `none`. See [§2](#2-the-token-of-the-job).

</details>

<details><summary>Why is `${{ }}` in `run` dangerous and `$TITLE` not?</summary>

The first becomes a part of the script, the second is data for the shell. See [§3](#3-text-that-becomes-code).

</details>

<details><summary>What does a lock file have that a full commit in `uses` does not?</summary>

It also covers the actions that other actions use, and checks the identity of the repository. See [§4](#4-the-code-of-others).

</details>

<details><summary>What should the trust of a cloud role contain?</summary>

The exact `sub`, best with an environment, and the audience. See [§5](#5-secrets-or-better-none).

</details>

<details><summary>What does an attestation prove?</summary>

Which workflow built a file from which commit, and only if somebody checks it. See [§6](#6-a-proof-of-origin).

</details>
