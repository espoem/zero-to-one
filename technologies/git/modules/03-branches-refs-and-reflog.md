# Module 03: Branches, refs and the reflog

A branch is a name for one commit. It has no start, no list of commits and no owner. This one fact explains why creating a branch is instant and why deleting it can hide work.

## 1. Formal definition

A **ref** is a name that points to an object. `HEAD` usually points to a ref, and this ref is the current branch.

| Ref | Points to | Moves |
| :-- | :-- | :-- |
| `refs/heads/<name>` | A commit | With each commit on this branch |
| `refs/remotes/<remote>/<name>` | A commit | With a fetch or a push |
| `refs/tags/<name>` | A commit or a tag object | Not by itself |
| `HEAD` | A branch, or directly a commit | With `switch` and `checkout` |

The commits **of** a branch are all commits that can be reached from it through the parents. The same commit can therefore belong to many branches.

## 2. HEAD and the detached state

When `HEAD` points directly to a commit, it is **detached**. You can commit in this state, but no branch moves. After the next `switch`, no branch reaches these commits. Git prints a warning with their ids. Create a branch to keep them:

```bash
git switch -c experiment      # while you are still there
git branch experiment HEAD@{1} # directly after you left
```

Pipelines often check out a commit and not a branch, so scripts that ask for the branch name get an empty answer from `git branch --show-current` there, or the word `HEAD` from `git rev-parse --abbrev-ref HEAD`.

## 3. Select commits

| Expression                   | Meaning                                          |
| :--------------------------- | :----------------------------------------------- |
| `HEAD~2`                     | Two steps back along the first parents           |
| `HEAD^2`                     | The second parent of a merge                     |
| `main..topic`                | Commits that `topic` reaches and `main` does not |
| `main...topic` in `git log`  | Commits that only one of the two reaches         |
| `main...topic` in `git diff` | The changes of `topic` since the common ancestor |
| `topic@{upstream}`           | The tracking branch of `topic`                   |
| `main@{yesterday}`           | Where `main` stood yesterday in this clone       |

The three dots mean different things in `log` and `diff`. For a review, `git diff main...topic` is usually the right one, because it hides the new work on `main`.

## 4. Delete and rename

`git branch -d` refuses a branch whose commits are not reachable from its upstream. Only a branch without an upstream is compared with `HEAD`. `git branch -D` deletes it without this check. Neither deletes a branch that is checked out in some worktree. The commits stay in the object store for a time, but the name and the reflog of the branch are gone.

A name can be a branch or a folder of branches, and not both. When `release` exists, `release/1.0` cannot be created. Agree on a scheme such as `release/<version>` before the first branch.

## 5. The reflog

Each clone keeps a log of where its refs pointed before. It is your first help after a wrong reset or rebase. After a wrong delete, only the log of `HEAD` is left. It knows the commits that you had checked out here; for others, use `git fsck`. A bare repository keeps no log by default.

```bash
git reflog                # where HEAD was
git reflog show topic     # where one branch was
git branch rescue HEAD@{2}
```

The reflog is local. It is not pushed, and a new clone starts with only one entry, the clone itself. By default Git keeps entries for 90 days, and entries that the tip of the same ref does not reach for 30 days.

## 6. Move a ref safely in a script

A script that reads a branch, computes something and then writes the branch can overwrite the work of another process. `git update-ref <ref> <new> <old>` moves the ref only when it still has the old value. It changes neither the index nor the files, so do not use it for a branch that is checked out somewhere: the next commit there would undo your change.

```bash
old=$(git rev-parse --verify refs/heads/main)
new=$(git commit-tree "$tree" -p "$old" -m "generated")
git update-ref refs/heads/main "$new" "$old"
```

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: A day of work on no branch**

- **Naive assumption / failure mode:** every commit belongs to a branch.
- **Mechanism and observable signal:** the work started after the checkout of a tag. `git status` said `HEAD detached`, and after a switch the commits were no longer in `git log`.
- **Production practice and trade-off:** find the commit in `git reflog` and create a branch. This works only in the same clone and only until the entry expires.

**Case 2: The review that showed foreign changes**

- **Naive assumption / failure mode:** `git diff main topic` shows what the topic branch changed.
- **Mechanism and observable signal:** the command compares two snapshots. New commits on `main` appear as if the topic branch had removed them.
- **Production practice and trade-off:** use `git diff main...topic`. It hides conflicts with the new work, so test the merged result too.

## Expert and Niche Boundary Cases

- **Branch and folder with one name — Trigger:** somebody pushes `release` while others use `release/1.0`. **Observable signal:** the creation of the second name fails with `cannot lock ref`. **Blast radius:** a fetch of all clones that still have the other name. **Decision/containment rule:** delete the old name on the server and run `git fetch --prune`. Proof: [`../examples/03-refs.test.ts`](../examples/03-refs.test.ts) › `"a branch and a folder of branches cannot share a name"` asserts that the second branch is refused.
- **Two scripts move one branch — Trigger:** two jobs read the same branch and both write it. **Observable signal:** without the old value, the commit of the first job disappears. **Blast radius:** generated commits on a shared branch. **Decision/containment rule:** always pass the old value to `git update-ref` and try again after a failure. Proof: [`../examples/03-refs.test.ts`](../examples/03-refs.test.ts) › `"update-ref with an old value refuses to move a branch that somebody else moved"` asserts that the branch keeps the newer commit.

## Continuity

- **Previous module:** [Module 02: Index, working tree and undo](02-index-working-tree-and-undo.md).
- **Next module:** [Module 04: Merging and conflicts](04-merging-and-conflicts.md) joins two branches.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 3 of 12.
- **Owned here:** [git · Module 03 §5 The reflog](#5-the-reflog).

## Interview Drill

<details><summary>What is a branch?</summary>

A name for one commit. Its history is everything that this commit reaches through the parents. See [§1](#1-formal-definition).

</details>

<details><summary>You committed on a detached HEAD and switched away. Is the work lost?</summary>

No. The reflog still has the commit, and a new branch keeps it. See [§2](#2-head-and-the-detached-state).

</details>

<details><summary>What is the difference between two and three dots?</summary>

In `git log`, two dots select one side and three dots both sides. In `git diff`, three dots compare with the common ancestor. See [§3](#3-select-commits).

</details>

<details><summary>Can a colleague use your reflog to rescue your branch?</summary>

No. The reflog exists only in your clone. See [§5](#5-the-reflog).

</details>

<details><summary>How does a script move a branch without a race?</summary>

It passes the expected old value to `git update-ref` and starts again when Git refuses. See [§6](#6-move-a-ref-safely-in-a-script).

</details>
