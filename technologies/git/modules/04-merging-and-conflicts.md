# Module 04: Merging and conflicts

A merge combines two histories. Git compares each side with their common ancestor and takes the changes of both. A conflict means that both sides changed the same place, and only a person knows what the result should be.

## 1. Formal definition

For two commits `A` and `B`, a **common ancestor** is a commit that both can reach. A **merge base** is a common ancestor that no other common ancestor can reach.

A **three-way merge** looks at the base, our version and their version of each part of a file:

| Base to ours | Base to theirs         | Result      |
| :----------- | :--------------------- | :---------- |
| Unchanged    | Changed                | Theirs      |
| Changed      | Unchanged              | Ours        |
| Same change  | Same change            | This change |
| Changed      | Changed in another way | Conflict    |

When our branch is an ancestor of the other one, there is nothing to combine. Git moves the name forward, and this is a **fast-forward**. `git merge --no-ff` creates a merge commit anyway.

## 2. Find the merge base

<!-- algorithm: MERGE_BASES lib=../examples/lib/commit-graph.ts#mergeBases -->

```text
MERGE_BASES(graph, left, right)
1  common = ANCESTORS(graph, left) ∩ ANCESTORS(graph, right)
2  covered = {}
3  for each commit c in common
4      // invariant: covered holds the proper ancestors of all commits seen so far
5      for each parent p of c
6          covered = covered ∪ ANCESTORS(graph, p)
7  return common − covered
```

**Optimizations:** this version walks the ancestors again for each common commit, so its time grows with the square of the history. Git walks from both sides at once, starts with the newest commits and stops early. The commit-graph file stores a generation number for each commit, which shortens the walk further. It has to be updated with new commits, and `git maintenance` does this.

The implementation exists in [TypeScript](../examples/lib/commit-graph.ts), [Python](../examples/python/lib/commit_graph.py) and [Scala](../examples/scala/lib/CommitGraph.scala). A [test](../examples/04-merge.test.ts) compares it with `git merge-base --all`.

Two branches that merged each other can have two merge bases. The default strategy `ort` then merges the bases first and uses the result as a temporary base.

## 3. Read and solve a conflict

During a conflict, the index holds three versions of the file:

```bash
git show :1:app.ts   # the base
git show :2:app.ts   # ours
git show :3:app.ts   # theirs
```

`git config set merge.conflictStyle zdiff3` adds the base to the markers in the file. You then see what each side changed, and not only the two results.

A good order of work:

1. Read both changes and find out why they were made: `git log --merge -p <file>`.
2. Edit the file so that it serves both purposes.
3. Run the tests, then `git add` the file and `git merge --continue`.

`git merge --abort` returns to the state before the merge. Start a merge with a clean working tree, because Git cannot always restore your other edits.

> [!NOTE]
> During a rebase, "ours" is the new base and "theirs" is your own commit. The words describe the roles in the merge and not the owner of the code.

## 4. Options that take one side

`-X ours` is an option of the normal strategy. It decides only the conflicting places in our favour and takes all other changes of both sides. `-s ours` is a different strategy. It ignores the other side completely and still records the merge. The two look alike, and the second one deletes work without a message.

## 5. The two parents

The first parent of a merge commit is the branch that you were on. `git log --first-parent main` follows only this line. When every change arrives through a merge commit, it shows one entry per change.

## 6. Merge without files

`git merge-tree --write-tree main topic` computes a merge without a working tree. It prints the id of the resulting tree. When there is a conflict, it ends with exit code 1 and prints the files and messages below the id, so a script reads only the first line. A server can use it to answer the question "can this be merged?".

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: No conflict and a broken build**

- **Naive assumption / failure mode:** a merge without a conflict is correct.
- **Mechanism and observable signal:** one side renamed a function and the other side added a new call. The changes are in different files, so Git reports nothing, and the build of `main` fails.
- **Production practice and trade-off:** test the merged result before `main` moves, for example with a merge queue. Each change then waits for one more pipeline.

**Case 2: The strategy that dropped a branch**

- **Naive assumption / failure mode:** `git merge -s ours topic` solves the conflicts in our favour.
- **Mechanism and observable signal:** the merge commit has the same tree as its first parent. All files that only the topic branch added are missing.
- **Production practice and trade-off:** use `-X ours` when you mean single conflicts, and read the result, because this option also hides decisions.

## Expert and Niche Boundary Cases

- **Two merge bases — Trigger:** two long-lived branches merge each other at the same time. **Observable signal:** `git merge-base --all` prints two commits. **Blast radius:** conflicts can appear in places that nobody changed recently. **Decision/containment rule:** merge long-lived branches in one direction only. Proof: [`../examples/04-merge.test.ts`](../examples/04-merge.test.ts) › `"two branches that merged each other have two merge bases, as the algorithm says"` asserts two bases and the same answer from the algorithm.
- **A dry run on a server — Trigger:** a service checks many branches for conflicts. **Observable signal:** `git merge-tree` ends with 1 and no ref moved. **Blast radius:** none for the repository, but new objects are written. **Decision/containment rule:** treat only exit code 1 as a conflict, because other codes are errors. Proof: [`../examples/04-merge.test.ts`](../examples/04-merge.test.ts) › `"merge-tree computes a merge without a working tree and reports a conflict by its exit code"` asserts the code and the unchanged branch.

## Continuity

- **Previous module:** [Module 03: Branches, refs and the reflog](03-branches-refs-and-reflog.md).
- **Next module:** [Module 05: Rewriting history](05-rewriting-history.md) moves commits instead of joining them.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 4 of 12.
- **Owned here:** [git · Module 04 §2 Find the merge base](#2-find-the-merge-base).

## Interview Drill

<details><summary>What is a merge base, and can there be more than one?</summary>

It is a common ancestor that no other common ancestor can reach. Two branches that merged each other can have two. See [§1](#1-formal-definition) and [§2](#2-find-the-merge-base).

</details>

<details><summary>Why does Git need the base and not only the two versions?</summary>

Without the base it could not know which side changed a line. With it, a change on one side only is taken without a question. See [§1](#1-formal-definition).

</details>

<details><summary>What is the difference between -X ours and -s ours?</summary>

The first decides only the conflicts. The second ignores the other branch completely. See [§4](#4-options-that-take-one-side).

</details>

<details><summary>Who is "ours" during a rebase?</summary>

The new base. Your own commit is "theirs", because Git applies it on top of the base. See [§3](#3-read-and-solve-a-conflict).

</details>

<details><summary>How can a service check for conflicts without a checkout?</summary>

With `git merge-tree --write-tree`, which reports a conflict with exit code 1. See [§6](#6-merge-without-files).

</details>
