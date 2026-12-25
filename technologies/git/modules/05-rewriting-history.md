# Module 05: Rewriting history

Commits cannot change, so "rewriting" always means: create new commits and move a name to them. The old commits stay for a while. The danger starts when other people already have them.

## 1. Formal definition

A **rebase** of the branch `topic` onto `main` takes the commits of `main..topic` in order. For each one it computes the change against its parent and applies it to the new base. Then it moves the branch to the last new commit.

```mermaid
flowchart LR
    B["base"] --> M["main work"]
    B --> T1["topic 1"]
    T1 --> T2["topic 2"]
    M --> N1["topic 1 (copy)"]
    N1 --> N2["topic 2 (copy)"]
```

The copies have new ids. `ORIG_HEAD` and the reflog still point to the old commits.

**The rule:** rewrite commits that only you have. For published commits, add a new commit that corrects them.

## 2. Clean up before a review

`git commit --amend` replaces the last commit. For an older one, record a correction and let Git sort it in:

```bash
git commit --fixup <commit>
git rebase --autosquash main
```

`git rebase -i main` opens the list of commits, where you can reorder, reword, squash or drop them. `--exec "npm test"` runs a command after each commit and stops at the first failure, so you know that every commit works.

## 3. Move a branch to another base

When a branch started on another topic branch, a plain rebase copies the commits of both. `--onto` names the range exactly:

```bash
git rebase --onto main topic child   # copy only topic..child to main
```

`--update-refs` moves the other branches that point into the rewritten range. This helps with a stack of branches, where each one builds on the one before.

## 4. Reset

`git reset` moves the current branch. The mode decides what else follows:

| Mode                   | Branch | Index   | Working tree                |
| :--------------------- | :----- | :------ | :-------------------------- |
| `--soft`               | Moves  | Stays   | Stays                       |
| `--mixed`, the default | Moves  | Follows | Stays                       |
| `--hard`               | Moves  | Follows | Follows, and edits are lost |

`git reset --keep` moves like `--hard`, but it keeps your edits in files that the move does not change. When it would overwrite an edit, it stops.

## 5. Revert

`git revert` creates a commit with the opposite change. It is the right tool for a published commit, because no old commit disappears.

A merge commit has two parents, so Git needs to know which side to keep. `-m 1` keeps the first parent, usually `main`.

The revert removes the changes, but the merged commits stay in the history. When you merge the same branch again, Git sees nothing new. To bring the work back, revert the revert and then merge the corrections.

## 6. Cherry-pick

`git cherry-pick <commit>` copies one change to the current branch, for example a fix to a release branch. Use `-x` to note the original id in the message. `git cherry main topic` marks commits with `-` when `main` already has the same change under another id.

## 7. git history

Since Git 2.54 there is an experimental command for common cases. It rewrites one commit and moves all local branches above it.

| Command                                                     | Since |
| :---------------------------------------------------------- | :---- |
| `git history reword <commit>`, `git history split <commit>` | 2.54  |
| `git history fixup <commit>`                                | 2.55  |
| `git history drop <commit>`                                 | 2.56  |
| `git history squash <range>`                                | 2.98  |

It refuses to work when a replayed commit is a merge or when a conflict would appear, and it runs no hooks for commits or rewrites. The documentation says that the behaviour may change, so do not use it in scripts.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The feature that did not come back**

- **Naive assumption / failure mode:** after a revert of a merge, a second merge of the branch brings the feature back.
- **Mechanism and observable signal:** the commits of the branch are already ancestors of `main`. Git says `Already up to date`, or it merges only the later fixes.
- **Production practice and trade-off:** revert the revert first. The history then contains the change three times, which makes `git blame` harder to read.

**Case 2: The rebase of a shared branch**

- **Naive assumption / failure mode:** a rebase keeps the branch the same, only on a newer base.
- **Mechanism and observable signal:** all ids changed. A colleague pulls with a merge (`pull.rebase=false`) and now has both the old and the new copy of each commit.
- **Production practice and trade-off:** rebase only branches with one author, or tell the others to run `git rebase --onto`. A merge of `main` into the shared branch avoids the problem and leaves a merge commit.

## Expert and Niche Boundary Cases

- **Child of a rewritten branch — Trigger:** the branch below yours was rebased. **Observable signal:** your branch shows the old commits of the other one as if they were yours. **Blast radius:** the review contains foreign changes. **Decision/containment rule:** use `git rebase --onto` with the old tip, or rebase the stack with `--update-refs`. Proof: [`../examples/05-rewrite.test.ts`](../examples/05-rewrite.test.ts) › `"rebase --onto moves a branch that started on another topic"` asserts that only the own commit moved.
- **All branches move — Trigger:** you run `git history reword` on a commit below several branches. **Observable signal:** every local branch above the commit has a new id. **Blast radius:** branches that were already pushed now differ from the server. **Decision/containment rule:** use `--update-refs=head` to move only the current one, and look first with `--dry-run`. Proof: [`../examples/05-rewrite.test.ts`](../examples/05-rewrite.test.ts) › `"git history rewords an old commit and moves every branch above it"` asserts that both branches point to the same new commit.

## Continuity

- **Previous module:** [Module 04: Merging and conflicts](04-merging-and-conflicts.md).
- **Next module:** [Module 06: Remotes, fetch, push and force](06-remotes-fetch-push-and-force.md) publishes a rewritten branch.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 5 of 12.
- **Owned here:** [git · Module 05 §5 Revert](#5-revert).

## Interview Drill

<details><summary>What does a rebase do to the old commits?</summary>

Nothing. It creates copies and moves the branch. The reflog still finds the old ones. See [§1](#1-formal-definition).

</details>

<details><summary>When do you use revert and when reset?</summary>

Revert for published commits, because it only adds. Reset for commits that only you have. See [§4](#4-reset) and [§5](#5-revert).

</details>

<details><summary>Why does a second merge after a revert bring nothing?</summary>

The commits are already ancestors of the branch. Revert the revert to bring the changes back. See [§5](#5-revert).

</details>

<details><summary>How do you correct the third last commit before a review?</summary>

Commit with `--fixup` and run `git rebase --autosquash main`. See [§2](#2-clean-up-before-a-review).

</details>

<details><summary>How do you find out whether a fix is already on the release branch?</summary>

With `git cherry`, which compares the changes and not the ids. See [§6](#6-cherry-pick).

</details>
