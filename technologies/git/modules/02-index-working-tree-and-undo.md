# Module 02: Index, working tree and undo

Between your files and the next commit stands a third state: the index. Many surprises with `add`, `commit` and `restore` come from forgetting it.

## 1. Formal definition

Three trees matter for daily work:

| Tree         | Content               | Changed by                       |
| :----------- | :-------------------- | :------------------------------- |
| `HEAD`       | The last commit       | `commit`, `reset`, `switch`      |
| Index        | The next commit       | `add`, `rm`, `restore --staged`  |
| Working tree | The files on the disk | Your editor, `restore`, `switch` |

`git status` compares these trees in pairs. In the short form, the first column is the difference between `HEAD` and the index. The second column is the difference between the index and the files.

```mermaid
flowchart LR
    W["working tree"] -->|"git add"| I["index"]
    I -->|"git commit"| H["HEAD"]
    H -->|"git restore --staged"| I
    I -->|"git restore"| W
```

## 2. Staging

`git add` copies the content of a file into the object store and records its id in the index. A later edit is not part of the next commit until you add it again. A file can therefore show `MM`: one change is staged and another one is not.

`git add -p` stages single parts of a file. It lets you make one commit per purpose, but the staged state is one that you never ran. Test it with `git stash push --keep-index --include-untracked`, commit, and then take the rest back with `git stash pop`. When the staged and the other lines touch each other, this ends with a conflict; then test the commit in a second folder with `git worktree` instead. Without `--include-untracked`, a new file that you forgot to add stays on the disk, and the test passes without it in the commit.

## 3. Ignore rules

A pattern in `.gitignore` applies only to files that Git does not track. When a file is already in a commit, the rule has no effect. Remove the file from the index first:

```bash
git rm --cached local.cfg
git commit -m "stop tracking the local configuration"
```

`git check-ignore -v <file>` prints the rule that matches. For a tracked file, add `--no-index`, or it prints nothing. Rules for your own editor belong into the file that `core.excludesFile` names, and not into the project.

## 4. Undo a change

| You want to | Command | Can you get it back? |
| :-- | :-- | :-- |
| Unstage a file and keep the edit | `git restore --staged <file>` | Yes, the edit stays |
| Throw away an edit | `git restore <file>` | No. The file gets the staged version |
| Take a file from an old commit | `git restore --source=<commit> <file>` | The current edit is lost |
| Delete untracked files | `git clean -n`, then `git clean -f` | No |
| Undo a published commit | `git revert <commit>` | Yes, it is a new commit |

The rule behind the table: Git can bring back what was once added or committed. It cannot bring back content that it never saw.

## 5. Stash

`git stash push` saves the index and the working tree as commits and cleans both. The stash is a list, and `stash@{0}` is the newest entry. Untracked files stay where they are unless you add `-u`.

`git stash pop` applies the entry and then deletes it. Changes of known files come back as not staged, and new files that were staged are staged again; `--index` restores everything that was staged. After a conflict it keeps the entry, so nothing is lost. For work that lasts longer than an hour, a commit on a branch is safer, because a stash has no good name and nobody else can see it.

## 6. Renames

Git does not store that a file was renamed. When it shows a difference, it compares deleted and added files and reports a rename when they are similar enough, by default at least 50 %. A move and a large rewrite in one commit can fall below this limit. `git log --follow` then stops at this commit. Move first, commit, and rewrite in a second commit.

## 7. Then vs now

| Earlier | Now | Why it changed |
| :-- | :-- | :-- |
| `git checkout -- <file>` | `git restore <file>` since Git 2.23 | `checkout` could switch a branch or delete an edit, depending on its arguments |
| `git reset HEAD <file>` | `git restore --staged <file>` | The new name says what happens |
| `git stash save` | `git stash push` | It also accepts paths |

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The local configuration that kept coming back**

- **Naive assumption / failure mode:** a line in `.gitignore` removes a file from the repository.
- **Mechanism and observable signal:** the file is tracked, so the rule does not apply. `git status` still lists each local change.
- **Production practice and trade-off:** run `git rm --cached` and commit an example file. The next pull deletes the file from the folders of your colleagues, so announce it.

**Case 2: The commit that was never tested**

- **Naive assumption / failure mode:** the tests passed, so the commit is good.
- **Mechanism and observable signal:** the tests ran on the working tree, and one file was not staged. The pipeline fails with a missing import, while everything passes on your machine.
- **Production practice and trade-off:** read `git status` before a commit and let the pipeline test a clean clone. A partial commit costs one more test run.

## Expert and Niche Boundary Cases

- **Tracked and ignored — Trigger:** a tracked file matches an ignore rule. **Observable signal:** `git status` shows the change, and `git check-ignore` prints nothing for the file. **Blast radius:** local values reach the shared history. **Decision/containment rule:** look for such files with `git ls-files -ci --exclude-standard`. Proof: [`../examples/02-index.test.ts`](../examples/02-index.test.ts) › `"an ignore rule has no effect on a file that Git already tracks"` asserts that the change is reported until the file leaves the index.
- **Pop with a conflict — Trigger:** the branch changed the same lines as the stash. **Observable signal:** `git stash pop` ends with exit code 1, and `git stash list` still shows the entry. **Blast radius:** a later pop applies the same change again. **Decision/containment rule:** solve the conflict and then run `git stash drop`. Proof: [`../examples/02-index.test.ts`](../examples/02-index.test.ts) › `"a stash is a commit, and pop keeps it after a conflict"` asserts that one entry remains.

## Continuity

- **Previous module:** [Module 01: Objects, commits and ids](01-objects-commits-and-ids.md).
- **Next module:** [Module 03: Branches, refs and the reflog](03-branches-refs-and-reflog.md) gives names to commits.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 2 of 12.
- **Owned here:** [git · Module 02 §4 Undo a change](#4-undo-a-change).

## Interview Drill

<details><summary>What does the status MM mean?</summary>

The file differs between HEAD and the index, and again between the index and the disk. A commit takes only the staged version. See [§1](#1-formal-definition) and [§2](#2-staging).

</details>

<details><summary>You added a file to .gitignore and Git still reports it. Why?</summary>

The file is tracked. Ignore rules apply only to untracked files, so remove it from the index first. See [§3](#3-ignore-rules).

</details>

<details><summary>Which undo commands can lose work for good?</summary>

`git restore <file>` and `git clean -f`, because the content may never have been stored. See [§4](#4-undo-a-change).

</details>

<details><summary>How does Git know that a file was renamed?</summary>

It does not store this. It compares the contents when it shows a difference. See [§6](#6-renames).

</details>

<details><summary>When is a stash the wrong tool?</summary>

When the work lasts longer or somebody else needs it. A commit on a branch has a name and can be pushed. See [§5](#5-stash).

</details>
