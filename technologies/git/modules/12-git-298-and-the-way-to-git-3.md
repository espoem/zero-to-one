# Module 12: Git 2.98 and the way to Git 3.0

Git keeps old behaviour for a long time and collects breaking changes for a major version. Version 2.98 came out on 2026-12-21. Its release notes describe it as the third last release before 3.0. The project has not announced a date for 3.0.

## 1. Formal definition

A repository has two formats that are independent of each other:

| Format             | Values              | Question               |
| :----------------- | :------------------ | :--------------------- |
| Object format      | `sha1`, `sha256`    | How is an id computed? |
| Ref storage format | `files`, `reftable` | How are names stored?  |

Both are fixed when the repository is created. The refs can be converted later, the objects cannot. A program that does not know a format has to refuse the repository.

## 2. What changes in Git 3.0

| Change | Who notices it |
| :-- | :-- |
| New repositories use SHA-256 | Tools and servers that expect ids with 40 characters |
| New repositories use reftable | Scripts that read files below `.git/refs` |
| The first branch is called `main` | Scripts that expect `master` |
| `safe.bareRepository` is `explicit` | Scripts that change into a bare repository and call Git there |
| Rust is needed to build Git | People who build Git for unusual platforms |
| `git whatchanged`, `git pack-redundant`, grafts and old files for remotes are removed | Very old scripts |

Existing repositories keep their formats. SHA-1 repositories continue to work, and there is no plan to remove them.

## 3. Reftable

With the `files` format, each new ref is a file, and many refs are collected in `packed-refs`. This has limits: names that differ only in case collide on macOS and Windows, and deleting one ref rewrites the whole collection.

Reftable stores refs in sorted binary tables. A change adds a small table, and Git joins the tables step by step. The refs of one transaction, for example of `git push --atomic`, change together or not at all.

```bash
git init --ref-format=reftable
git refs migrate --ref-format=reftable
```

Git 2.98 calls the option `--ref-storage-format`. Read refs with `git for-each-ref` and never from files, and your scripts work with both formats.

## 4. New in the last versions

| Version | Change |
| :-- | :-- |
| 2.52 | `git repo` and `git last-modified`, both experimental |
| 2.54 | `git history` with `reword` and `split`, and geometric maintenance by default |
| 2.55 | `git history fixup`, and Rust is on by default in the build |
| 2.56 | `git history drop` |
| 2.98 | `git history squash`, blame reads `.git-blame-ignore-revs` by itself, and `includeIf` can test the name of the computer |

> [!NOTE]
> The examples of this track ran with Git 2.56.1. The statements about 2.98 come from its release notes and were not executed.

## 5. Prepare your scripts

1. Do not check that an id has 40 characters. Ask with `git rev-parse --show-object-format`.
2. Do not read or write files below `.git/refs`. Use `git for-each-ref` and `git update-ref`.
3. Name the first branch yourself: `git init -b main`.
4. Call bare repositories with `--git-dir`.
5. Test early in a new repository that already has the new formats:

```bash
git init -b main --object-format=sha256 --ref-format=reftable trial
```

Ask the maker of your forge, your editor and your libraries for support before you create real repositories this way.

## 6. Then vs now

| Earlier | Now |
| :-- | :-- |
| `git checkout` for branches and files | `git switch` and `git restore` |
| `git filter-branch` | `git filter-repo`, which the Git documentation recommends |
| `git gc` started by a cron job | `git maintenance start` |
| `git config key value` | `git config set key value` |
| `git whatchanged` | `git log --raw --no-merges` |

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The script that read a file**

- **Naive assumption / failure mode:** `.git/refs/heads/main` contains the id of `main`.
- **Mechanism and observable signal:** with reftable the file does not exist, and with packed refs it can be missing too. The script reports that there is no such branch.
- **Production practice and trade-off:** call `git rev-parse refs/heads/main`. A process start is slower than reading a file, so ask for many refs with one `git for-each-ref`.

**Case 2: The repository that the forge refused**

- **Naive assumption / failure mode:** a newer format is always the better choice.
- **Mechanism and observable signal:** the repository was created with SHA-256, and the server knows only SHA-1. The first push fails because of the object format.
- **Production practice and trade-off:** test the whole tool chain with a trial repository. Until then stay with SHA-1, and accept that a later change means a new repository.

## Expert and Niche Boundary Cases

- **Hidden bare repository — Trigger:** a cloned project contains a folder that looks like a bare repository, and a shell prompt runs `git status` there. **Observable signal:** with the value `explicit`, Git names `safe.bareRepository` and stops. **Blast radius:** programs from a foreign configuration would run on your computer. **Decision/containment rule:** set the value now and pass `--git-dir` in scripts. Proof: [`../examples/12-future.test.ts`](../examples/12-future.test.ts) › `"safe.bareRepository=explicit refuses a bare repository that Git only finds by itself"` asserts the refusal and the explicit call.
- **Two object formats — Trigger:** a fork was created with another object format than its origin. **Observable signal:** `git fetch` stops with a message about the object format. **Blast radius:** no commits can be exchanged. **Decision/containment rule:** create forks as clones, because a clone takes over the format. Proof: [`../examples/12-future.test.ts`](../examples/12-future.test.ts) › `"a repository with SHA-1 cannot fetch from one with SHA-256"` asserts the failure.

## Continuity

- **Previous module:** [Module 11: Packs, large repositories and submodules](11-packs-large-repositories-and-submodules.md).
- **After this module:** test yourself with the [question bank](../exams/interview.md).
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 12 of 12.
- **Owned here:** [git · Module 12 §2 What changes in Git 3.0](#2-what-changes-in-git-30).

## Interview Drill

<details><summary>Will Git 3.0 break your existing repositories?</summary>

No. The new formats apply to new repositories. Scripts can break when they rely on old commands or on files below `.git`. See [§2](#2-what-changes-in-git-30).

</details>

<details><summary>What problem does reftable solve?</summary>

Slow changes with many refs, collisions of names that differ only in case, and updates of several refs that are not atomic. See [§3](#3-reftable).

</details>

<details><summary>How should a script read a branch?</summary>

With `git rev-parse` or `git for-each-ref`, never from a file. See [§5](#5-prepare-your-scripts).

</details>

<details><summary>Can you convert a repository from SHA-1 to SHA-256?</summary>

Not in place. The refs can be converted, the objects cannot. See [§1](#1-formal-definition).

</details>

<details><summary>Why does the default of safe.bareRepository change?</summary>

A clone can contain a bare repository with a dangerous configuration, and a prompt that calls Git is enough to start it. See [§2](#2-what-changes-in-git-30).

</details>
