# Module 01: Objects, commits and ids

Git is a store of immutable objects with names on top. When you know the four kinds of object, most commands become easy to predict: they add objects and move names.

## 1. Formal definition

The object store is a map from an id to an object. The id is a hash of the content, so an object can never change. A different content is a different object.

| Object | Content | What it does not know |
| :-- | :-- | :-- |
| Blob | The bytes of one file | Its name and its permissions |
| Tree | A list of names, modes and ids, for one folder | Its own name |
| Commit | One tree, the parents, author, committer and message | The branch it was made on |
| Annotated tag | One object, a name, a tagger and a message | Whether the tag was pushed |

```mermaid
flowchart LR
    C2["commit: second"] -->|"parent"| C1["commit: first"]
    C2 -->|"tree"| T2["tree of the root folder"]
    T2 -->|"app"| T3["tree of app"]
    T2 -->|"README.md"| B1["blob"]
    T3 -->|"main.ts"| B2["blob"]
```

A commit stores a complete snapshot and not a difference. Two commits that share a file share its blob, so a snapshot is cheap. The differences that you see are computed when you ask for them.

## 2. How an id is computed

Git puts a short header before the content: the kind, the length in bytes and a zero byte. Then it hashes everything.

<!-- algorithm: OBJECT_ID lib=../examples/lib/object-id.ts#objectId -->

```text
OBJECT_ID(kind, content, hash)
1  header = kind + " " + decimal length of content in bytes + zero byte
2  start hash with header
3  for each block of content
4      // invariant: hash covers the header and all earlier blocks
5      add block to hash
6  return hash as hexadecimal text
```

**Optimizations:** the content is hashed block by block, so a large file does not have to fit into the memory at once. The length stands in the header, so the size must be known before the first byte. A stream of unknown length needs a temporary file first.

The implementation exists in [TypeScript](../examples/lib/object-id.ts), [Python](../examples/python/lib/object_id.py) and [Scala](../examples/scala/lib/ObjectId.scala). The [tests](../examples/01-objects.test.ts) compare the results with real Git.

Entries of a tree are sorted by name, but a folder is compared as if its name ended with a slash. So `lib.txt` stands before the folder `lib`. A program that writes trees and forgets this rule produces a tree that `git fsck` reports as broken.

## 3. What a commit id promises

The id of a commit covers its tree and the ids of its parents. The parents cover their own parents. One id therefore fixes the whole history before it.

This has a consequence for every kind of rewriting: you cannot change an old commit. A new message, a new date or a new parent gives a new commit, and all commits after it get new ids too.

The id proves that the content did not change. It does not prove who wrote it, because author and committer are free text. Module 10 covers signatures.

## 4. SHA-1 and SHA-256

A repository uses one hash function for all its objects. Today `git init` chooses SHA-1, and `git init --object-format=sha256` chooses SHA-256. The Git project plans to make SHA-256 the default for new repositories in Git 3.0, if the servers and tools around Git support it by then.

Two files with the same SHA-1 hash were published in 2017. Git uses a variant of SHA-1 that detects the known attacks and refuses such objects.

> [!WARNING]
> A repository with SHA-1 cannot fetch from one with SHA-256. Check that your server and your tools support SHA-256 before you choose it.

## 5. Look inside

```bash
git cat-file -t HEAD            # the kind of an object
git cat-file -p HEAD            # its content
git ls-tree -r HEAD             # all files of a commit
git rev-parse HEAD:src/app.ts   # the id of one file in a commit
```

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A script that compares commit ids**

- **Naive assumption / failure mode:** two commits with the same change have the same id, so a script can find copied commits by id.
- **Mechanism and observable signal:** a cherry-pick has another parent and another date, so the id differs. The script reports work as missing although it is there.
- **Production practice and trade-off:** compare the change with `git cherry` or `git patch-id`. This needs the differences, so it is slower than a comparison of ids.

**Case 2: A generated file in every commit**

- **Naive assumption / failure mode:** Git stores differences, so a large generated file costs little.
- **Mechanism and observable signal:** each version is a new blob. `git count-objects -v` shows a repository that grows with every build, and compressed files hardly shrink in a pack.
- **Production practice and trade-off:** build the file in the pipeline and publish it as an artifact. A clone then needs a build step before it can run.

## Expert and Niche Boundary Cases

- **Folder order in a tree — Trigger:** a program writes tree objects itself and sorts the names as plain text. **Observable signal:** the id differs from the one of Git, and `git fsck` complains about the order. **Blast radius:** every commit that uses the tree. **Decision/containment rule:** let `git mktree` or `git write-tree` create trees. Proof: [`../examples/01-objects.test.ts`](../examples/01-objects.test.ts) › `"the id of a tree covers names, modes and ids, with folders sorted as if they ended with a slash"` asserts that `lib.txt` stands before `lib`.
- **An amended commit still exists — Trigger:** you amend a commit that contains something private. **Observable signal:** `git cat-file -e <old id>` still succeeds. **Blast radius:** everyone who can read the object store. **Decision/containment rule:** treat a committed secret as published and replace it. Proof: [`../examples/01-objects.test.ts`](../examples/01-objects.test.ts) › `"a commit names one tree and its parents, so a new message gives a new id and keeps the tree"` asserts that the old commit can still be read.

## Continuity

- **Previous module:** none, this is the first module.
- **Next module:** [Module 02: Index, working tree and undo](02-index-working-tree-and-undo.md) shows how a tree is prepared.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 1 of 12.
- **Owned here:** [git · Module 01 §2 How an id is computed](#2-how-an-id-is-computed).

## Interview Drill

<details><summary>What does a commit contain?</summary>

One tree, zero or more parents, author, committer and message. It contains no difference and no branch name. See [§1](#1-formal-definition).

</details>

<details><summary>Two folders contain the same file. How often is it stored?</summary>

Once. The id of a blob depends only on the bytes, and the names stand in the trees. See [§1](#1-formal-definition).

</details>

<details><summary>Why does a rebase change ids although the files are the same?</summary>

The id covers the parents. A new parent gives a new id, and this continues to the last commit. See [§3](#3-what-a-commit-id-promises).

</details>

<details><summary>Does a commit id prove who wrote the commit?</summary>

No. It proves that the content is unchanged. The names are free text, and only a signature connects a commit with a key. See [§3](#3-what-a-commit-id-promises).

</details>

<details><summary>Should a new repository use SHA-256 today?</summary>

Only when the server and all tools support it, because the two formats cannot exchange commits. See [§4](#4-sha-1-and-sha-256).

</details>
