# Module 10: Hooks, signing and security

Checks on the machine of a developer help this developer. They protect nobody else, because everyone can skip them. A rule that must hold needs a check on the server.

## 1. Formal definition

A **hook** is a program that Git runs at a fixed point. A hook that runs before an action can stop it with an exit code other than 0.

| Hook | Runs | Can stop | Can be skipped by the author |
| :-- | :-- | :-- | :-- |
| `pre-commit` | Before the message is written | The commit | Yes, `--no-verify` |
| `commit-msg` | After the message is written | The commit | Yes, `--no-verify` |
| `pre-push` | Before objects are sent | The push | Yes, `--no-verify` |
| `pre-receive` | On the server, once for each push | The whole push | No |
| `update` | On the server, once for each ref | This ref | No |
| `post-receive` | On the server, after the update | Nothing | No |

```mermaid
flowchart LR
    A["pre-commit"] --> B["commit-msg"] --> C["pre-push"] --> D["pre-receive"] --> E["update"] --> F["post-receive"]
```

## 2. Share hooks with a team

Files in `.git/hooks` are not part of a clone, and this is on purpose: a clone must not run foreign programs. There are three ways to share hooks:

- a tool of the project installs them after the first setup,
- the setting `core.hooksPath` points to a folder,
- since Git 2.54, hooks can stand in the configuration:

```ini
[hook "linter"]
    event = pre-commit
    command = npm run lint
```

Keep local hooks fast. A slow hook is a hook that people skip. Repeat every important check in the pipeline.

## 3. Sign commits and tags

The author of a commit is free text, so everybody can write any name. A signature connects the commit with a key. Git supports OpenPGP, X.509 and SSH keys.

```bash
git config set --global gpg.format ssh
git config set --global user.signingKey ~/.ssh/id_ed25519.pub
git config set --global commit.gpgSign true
git config set --global tag.gpgSign true
```

To check SSH signatures, Git needs a list of trusted keys in `gpg.ssh.allowedSignersFile`. Without a matching entry, a signature is present but not trusted.

A signature proves who had the key. It does not prove that the code is good, and a rebase removes it, because the new commit needs a new signature.

## 4. Secrets in the history

A file that you delete in a later commit is still in the older one. Every clone and every fork has it. The order of the steps matters:

1. Revoke the secret and create a new one. From this moment the old one is worthless.
2. Look at the logs of the service for foreign use.
3. Remove it from the history only when you have to, for example with `git filter-repo`. The ids change from the first corrected commit on, you have to push with force, and everybody should take a new clone.

> [!WARNING]
> Forges can keep old commits reachable through pull requests and caches. Rewriting the history does not replace the first step.

## 5. Repositories that you do not trust

The configuration of a repository can name programs that Git starts. A copied folder with a `.git` folder is therefore more dangerous than a clone.

| Protection | What it does |
| :-- | :-- |
| `safe.directory` | The list of exceptions: Git refuses a repository that belongs to another user, unless its folder is here |
| `safe.bareRepository=explicit` | Git does not use a bare repository that it only finds by itself. This becomes the default in Git 3.0 |
| `protocol.file.allow` | By default, a submodule cannot use a local path |
| `transfer.fsckObjects=true` | Git checks received objects |
| `transfer.credentialsInUrl=die` | Git refuses a remote URL with a password, but not `https://<token>@host` |

Do not solve a warning about `safe.directory` with the value `*`. It switches the check off for all folders.

## 6. Credentials

A credential helper such as `osxkeychain` or `libsecret` stores the token in the keychain of the system. The helper `store` writes it as plain text into a file. In a pipeline, use a token that is short-lived and valid for one repository, and never put it into the URL. The URL appears in logs and in the configuration.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The rule that one person skipped**

- **Naive assumption / failure mode:** a `pre-commit` hook guarantees the format of the code.
- **Mechanism and observable signal:** one person used `--no-verify`, and another one never installed the hook. Unformatted code is on `main`.
- **Production practice and trade-off:** run the same command in the pipeline and require it before a merge. The author waits longer for the answer than with a local hook, so keep both.

**Case 2: The password that was deleted**

- **Naive assumption / failure mode:** a commit that removes a password solves the problem.
- **Mechanism and observable signal:** `git log -S` still finds the value in the older commit, and scanners find it as well.
- **Production practice and trade-off:** revoke it first. Rewriting the history afterwards costs every person a new clone and does not reach the forks.

## Expert and Niche Boundary Cases

- **Valid signature, unknown key — Trigger:** the key is missing in the list of allowed signers. **Observable signal:** `git log --format=%G?` does not print `G`. **Blast radius:** a script that only looks for the presence of a signature accepts the commit. **Decision/containment rule:** check the status and the identity, and keep the list under review. Proof: [`../examples/10-security.test.ts`](../examples/10-security.test.ts) › `"author and committer are free text, and only a signature proves who made a commit"` asserts `G` only with the listed key.
- **Hook outside the hooks folder — Trigger:** a hook comes from the configuration. **Observable signal:** the commit stops, and the hooks folder is empty. **Blast radius:** people search for the reason in the wrong place. **Decision/containment rule:** run `git hook list pre-commit`. Proof: [`../examples/10-security.test.ts`](../examples/10-security.test.ts) › `"a hook from the configuration runs without a file in the hooks folder"` asserts the refusal and its message.

## Continuity

- **Previous module:** [Module 09: Configuration, attributes and rerere](09-configuration-attributes-and-rerere.md).
- **Next module:** [Module 11: Packs, large repositories and submodules](11-packs-large-repositories-and-submodules.md).
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 10 of 12.
- **Owned here:** [git · Module 10 §4 Secrets in the history](#4-secrets-in-the-history).

## Interview Drill

<details><summary>Where do you enforce a rule that nobody may skip?</summary>

On the server, with `pre-receive` or a protected branch, or in a required pipeline. See [§1](#1-formal-definition).

</details>

<details><summary>Why does a clone not contain the hooks?</summary>

A clone must not start programs of a foreign repository. See [§2](#2-share-hooks-with-a-team).

</details>

<details><summary>What does a signed commit prove?</summary>

That somebody with this key signed exactly this content. It says nothing about the quality. See [§3](#3-sign-commits-and-tags).

</details>

<details><summary>A token was pushed. What is the first step?</summary>

Revoke it. The history comes later. See [§4](#4-secrets-in-the-history).

</details>

<details><summary>Why is a downloaded archive with a .git folder a risk?</summary>

Its configuration and hooks can start programs. A clone does not take them over. See [§5](#5-repositories-that-you-do-not-trust).

</details>
