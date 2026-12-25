# Module 07: Investigating and recovering

The history answers three questions: when did a behaviour change, why does a line look like this, and where is my lost work. Each question has its own tool.

## 1. Formal definition

Let a check be `good` or `bad` for each commit. When every descendant of a bad commit is also bad, exactly one kind of commit is interesting: a bad commit whose parents are all good. **Bisection** finds one by testing a commit that splits the remaining candidates in half.

For `n` candidates in a line, this takes about `log2(n)` tests. For 1000 commits, 10 tests are enough.

## 2. Bisect

<!-- algorithm: BISECT lib=../examples/lib/commit-graph.ts#bisect -->

```text
BISECT(graph, good, bad, is_bad)
1  suspects = ANCESTORS(graph, bad) − ANCESTORS(graph, good)
2  while |suspects| > 1
3      // invariant: the first bad commit is in suspects
4      m = the suspect whose ancestors split suspects most evenly
5      if is_bad(m)
6          suspects = suspects ∩ ANCESTORS(graph, m)
7      else
8          suspects = suspects − ANCESTORS(graph, m)
9  return the only suspect
```

**Optimizations:** the choice of the most even split keeps the number of tests small, also in a history with merges. The version here counts the ancestors of every suspect again in each round. Git computes these counts in one walk. A test usually takes much longer than the choice, so the number of tests matters most.

The implementation exists in [TypeScript](../examples/lib/commit-graph.ts), [Python](../examples/python/lib/commit_graph.py) and [Scala](../examples/scala/lib/CommitGraph.scala).

Let a script answer for you:

```bash
git bisect start HEAD v2.3.0
git bisect run ./check.sh
git bisect reset
```

| Exit code of the script | Meaning                               |
| :---------------------- | :------------------------------------ |
| 0                       | Good                                  |
| 1 to 124, 126, 127      | Bad                                   |
| 125                     | This commit cannot be tested, skip it |
| Others                  | Stop the bisection                    |

> [!WARNING]
> A script that fails for another reason also counts as bad. For the codes 126 and 127, which a shell uses for a command that it cannot start, Git tests a good commit first and stops with `bogus exit code`. It has no such check for the other codes, so run the script once on a commit that you know to be good.

## 3. Search the history

| Question                                        | Command                         |
| :---------------------------------------------- | :------------------------------ |
| Which commits added or removed this text?       | `git log -S'<text>'`            |
| Which commits changed a line with this pattern? | `git log -G'<regex>'`           |
| How did this function change?                   | `git log -L :<function>:<file>` |
| Who last changed this line?                     | `git blame <file>`              |
| Which release contains this fix?                | `git tag --contains <commit>`   |

`-S` counts how often the text occurs before and after a commit. When a line changes and the text stays, the count is the same and `-S` does not show the commit. `-G` does.

`git blame` names the last change and not the reason. Commits that only changed the format hide the interesting ones. List them in a file such as `.git-blame-ignore-revs` and set `blame.ignoreRevsFile`. Since Git 2.98, blame reads a file with this name by itself.

## 4. Recover lost work

| Lost | Where to look |
| :-- | :-- |
| Commits after a reset or rebase | `git reflog` |
| Commits of a deleted branch | `git reflog` if you had them checked out, otherwise `git fsck` |
| A dropped stash | `git fsck --no-reflogs --unreachable`, then look for commits |
| A file that was staged and overwritten | `git fsck --lost-found` |
| An edit that was never staged | Not in Git. Try the local history of the editor |

```mermaid
flowchart TD
    Q["Work is missing"] --> C{"Was it committed?"}
    C -->|"yes"| R["git reflog, then git branch rescue with the id"]
    C -->|"no"| S{"Was it staged or stashed?"}
    S -->|"yes"| F["git fsck, then git show"]
    S -->|"no"| E["Git never had it: look in the editor"]
```

Do not run `git gc --prune=now` while you search. It deletes the objects that you want to find.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The bisection that blamed the wrong commit**

- **Naive assumption / failure mode:** `git bisect run` always finds the guilty commit.
- **Mechanism and observable signal:** the check failed for another reason, such as a missing dependency or a pattern that also matched the broken value. The result is a commit that has nothing to do with the error.
- **Production practice and trade-off:** test the script on one good and one bad commit first, and return 125 when the build fails. Skipped commits can leave several candidates.

**Case 2: Everything was written by the formatter**

- **Naive assumption / failure mode:** `git blame` shows who wrote a line.
- **Mechanism and observable signal:** one commit reformatted the project, and blame names this commit for almost every line.
- **Production practice and trade-off:** make format changes in separate commits and list them in the ignore file. Somebody has to add each new one.

## Expert and Niche Boundary Cases

- **Text that moved within a line — Trigger:** you search with `-S` for a setting whose value changed. **Observable signal:** the commit that changed the value is missing in the output. **Blast radius:** a wrong conclusion about the time of the change. **Decision/containment rule:** use `-G` for changed lines and `-S` for the first and last appearance. Proof: [`../examples/07-investigate.test.ts`](../examples/07-investigate.test.ts) › `"log -S finds the commits that change how often a text occurs, and log -G every changed line"` asserts both lists.
- **Staged once, then reset — Trigger:** you staged a file and then ran `git reset --hard`. **Observable signal:** `git fsck --dangling` lists a blob without a name. **Blast radius:** only the content comes back, without the path. **Decision/containment rule:** search the blobs before any cleanup runs. Proof: [`../examples/07-investigate.test.ts`](../examples/07-investigate.test.ts) › `"fsck finds a staged file whose entry was overwritten"` asserts that the staged text can be read.

## Continuity

- **Previous module:** [Module 06: Remotes, fetch, push and force](06-remotes-fetch-push-and-force.md).
- **Next module:** [Module 08: Team workflows and releases](08-team-workflows-and-releases.md) keeps the history readable.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 7 of 12.
- **Owned here:** [git · Module 07 §2 Bisect](#2-bisect).

## Interview Drill

<details><summary>How many tests does a bisection of 1000 commits need?</summary>

About 10, because each test halves the candidates. See [§1](#1-formal-definition).

</details>

<details><summary>What does exit code 125 mean in git bisect run?</summary>

The commit cannot be tested, and Git skips it. See [§2](#2-bisect).

</details>

<details><summary>What is the difference between log -S and log -G?</summary>

`-S` finds commits that change the number of occurrences. `-G` finds commits whose changed lines match a pattern. See [§3](#3-search-the-history).

</details>

<details><summary>You ran git reset --hard by mistake. What can you save?</summary>

Commits through the reflog and staged files through `git fsck`. Edits that were never staged are not in Git. See [§4](#4-recover-lost-work).

</details>

<details><summary>How do you make git blame useful after a reformat?</summary>

List the commit in a file and name this file in `blame.ignoreRevsFile`. See [§3](#3-search-the-history).

</details>
