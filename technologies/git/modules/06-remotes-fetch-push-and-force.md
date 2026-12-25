# Module 06: Remotes, fetch, push and force

A remote is another repository with a short name. Git copies commits between the two and then moves names. Most problems of a team come from the second step: which name moves, and who was allowed to move it.

## 1. Formal definition

A repository has a set of commits and a map from names to commits. For a remote called `origin`, your clone keeps three separate things:

| Name                            | Where it lives | Who moves it                             |
| :------------------------------ | :------------- | :--------------------------------------- |
| `refs/heads/main` on the server | The server     | An accepted push                         |
| `refs/remotes/origin/main`      | Your clone     | `git fetch`, and your own accepted push  |
| `refs/heads/main`               | Your clone     | Your commits, merges, rebases and resets |

`origin/main` is a **tracking branch**: the last state of the server that your clone has seen. It can be old. Git contacts the server only when you fetch, pull or push.

An update of a branch from commit `old` to commit `new` is a **fast-forward** when `old` is `new` or an ancestor of `new`. A fast-forward removes no commit from the branch. Every other update does.

## 2. Fetch and pull

`git fetch` downloads the missing objects and moves the tracking branches. It does not touch your branches or your files, so you can run it at any time. It has one effect on others: it renews the lease of a later `--force-with-lease`, see [§4](#4-force-pushes).

`git pull` is a fetch followed by a merge or a rebase of the current branch. When both sides have new commits, Git asks you to choose:

| Setting             | Result when both sides have new commits                     |
| :------------------ | :---------------------------------------------------------- |
| `pull.ff=only`      | Git stops, and you decide                                   |
| `pull.rebase=true`  | Your commits are copied on top of the commits of the server |
| `pull.rebase=false` | Git creates a merge commit                                  |

To see the distance before you decide, count the commits on each side:

```bash
git fetch
git rev-list --count --left-right '@{upstream}...'
# 1	0  -> the server has one commit that you do not have
```

`git fetch --prune` deletes tracking branches whose branch no longer exists on the server. It keeps your local branches.

## 3. Push

A push sends objects and then asks the server to move a branch. The server accepts a fast-forward and rejects anything else. A rejected push means that the server has commits that you do not have. Fetch, look at them, then rebase or merge.

```mermaid
sequenceDiagram
    participant A as "Ada"
    participant S as "Server"
    participant B as "Bob"
    B->>S: push commit b
    S-->>B: accepted
    A->>S: push commit a
    S-->>A: rejected, the server has b
    A->>S: fetch
    S-->>A: commit b
    A->>A: rebase a on top of b
    A->>S: push b, a
    S-->>A: accepted
```

With several branches in one push, the server decides about each one separately, so some may move and others not. `git push --atomic` asks for all or none.

## 4. Force pushes

After a rebase or an amend, your branch no longer contains the old commits, so the push is not a fast-forward. You have to replace the branch on the server. The options differ in what they check first:

| Option | The server moves the branch when | What can be lost |
| :-- | :-- | :-- |
| `--force` | Always | Every commit that somebody pushed since your last look |
| `--force-with-lease` | The branch is still where your tracking branch says | Commits that a fetch in the background brought and that you never looked at |
| `--force-with-lease --force-if-includes` | The same, and your local branch had the tracking branch included at some time | Only commits that you integrated and then replaced |

The second row is the trap. An editor that fetches every few minutes moves `origin/main`. The lease then compares the server with a state that you have never seen, and it holds.

`--force-if-includes` closes this gap. It looks in the reflog of your branch for the commit of the tracking branch. It has no effect without a lease.

This option does not protect every commit of other people. When you pull a commit of a colleague and then amend it, Git finds the commit in your reflog and accepts the push. The original commit disappears from the branch. Git treats this as a decision that you made.

> [!TIP]
> `git config set push.useForceIfIncludes true` adds the check to every `--force-with-lease` that names no expected commit.

<!-- algorithm: PUSH_ACCEPTED lib=../examples/lib/remote-branch.ts#Clone -->

```text
PUSH_ACCEPTED(server, local, tracking, integrated, mode)
1  if mode == NORMAL
2      return server is a prefix of local   // fast-forward: no commit is lost
3  if server != tracking                    // the lease is broken
4      return FALSE
5  // invariant: server == tracking, so the branch has not moved since the last fetch
6  if mode == FORCE_WITH_LEASE or server is a prefix of local
7      return TRUE
8  return tracking is a prefix of integrated
```

The lease comes first: with `--force-with-lease`, Git refuses even a fast-forward when your tracking branch is old.

**Optimizations:** the model stores a branch as a list and compares lists, which takes time in proportion to the length of the history. Git compares two commit ids for the lease, which takes constant time, and it uses the commit graph for the ancestor check. The price of the list is that the model cannot show merges.

The TypeScript implementation is in [`remote-branch.ts`](../examples/lib/remote-branch.ts), and [`remote-branch.test.ts`](../examples/remote-branch.test.ts) tests it. A [bounded model](../examples/tla/06-remote-branch.tla.ts) runs all orders of up to six steps of two people, with normal pushes and pushes with `--force-if-includes`. In these bounds, a published commit that Ada never integrated stays on the server. A plain `--force-with-lease` is not in the model; the tests show its gap.

## 5. Then vs now

| Earlier | Now | Why it changed |
| :-- | :-- | :-- |
| `git push --force` after a rebase | `--force-with-lease` since Git 1.8.5, together with `--force-if-includes` since Git 2.30 | The plain option checks nothing |
| `git pull` merged without a question | Since Git 2.33.1 it stops when both sides have new commits and nothing is configured | People created merge commits that they did not want |
| `git checkout -b topic origin/topic` | `git switch topic` since Git 2.23 | One command had too many meanings |

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The editor that fetched**

- **Naive assumption / failure mode:** `--force-with-lease` always protects the work of other people.
- **Mechanism and observable signal:** a fetch in the background moved the tracking branch, so the lease held. The commit of a colleague is missing, and the push reported `forced update` without a warning.
- **Production practice and trade-off:** set `push.useForceIfIncludes`. The push is then refused more often, and you have to integrate the new commits first.

**Case 2: Half of a release was pushed**

- **Naive assumption / failure mode:** `git push origin main v2.0.0` either publishes both names or none.
- **Mechanism and observable signal:** the server rejected `main` and accepted the tag. The pipeline released a commit that is not on `main`.
- **Production practice and trade-off:** use `git push --atomic`. One rejected name then stops the whole push, and the server has to support this option.

## Expert and Niche Boundary Cases

- **Replaced after a pull — Trigger:** you amend a commit of a colleague that you already pulled. **Observable signal:** the push with both force options succeeds, and the original commit is gone. **Blast radius:** everyone who based work on the original commit. **Decision/containment rule:** protect shared branches on the server, because no option of the client covers this case. Proof: [`../examples/06-remotes.test.ts`](../examples/06-remotes.test.ts) › `"force-if-includes lets a push replace a commit of another person that was integrated first"` asserts that the reworded commit stands on the server in place of the original one.
- **Lease after a fetch — Trigger:** a fetch runs between your last look and the push. **Observable signal:** the first push reports `stale info`, and the same push after the fetch succeeds. **Blast radius:** all commits that the fetch brought. **Decision/containment rule:** add `--force-if-includes`. Proof: [`../examples/06-remotes.test.ts`](../examples/06-remotes.test.ts) › `"force-with-lease refuses unseen work, but a fetch in the background removes this protection"` asserts both results.

## Continuity

- **Previous module:** [Module 05: Rewriting history](05-rewriting-history.md) explains why a rebase creates new commits.
- **Next module:** [Module 07: Investigating and recovering](07-investigating-and-recovering.md) finds lost commits again.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 6 of 12.
- **Owned here:** [git · Module 06 §4 Force pushes](#4-force-pushes).

## Interview Drill

<details><summary>What is the difference between main, origin/main and main on the server?</summary>

The first is your branch, the second is the last state of the server that your clone has seen, and the third is the real state now. Only a fetch or an accepted push brings the second and the third together. See [§1](#1-formal-definition).

</details>

<details><summary>Why is git fetch always safe, and git pull not?</summary>

A fetch moves only tracking branches. A pull also changes your current branch and your files, and it can end in a conflict. See [§2](#2-fetch-and-pull).

</details>

<details><summary>A push is rejected. What do you do?</summary>

Fetch and look at the new commits. Then rebase or merge, run the tests and push again. A force push would remove the commits of somebody else. See [§3](#3-push).

</details>

<details><summary>When does --force-with-lease fail to protect a colleague?</summary>

When something fetched after your last look. The tracking branch then equals the server although you have not seen the new commits. See [§4](#4-force-pushes).

</details>

<details><summary>Does --force-if-includes make a force push safe?</summary>

It refuses to remove commits that you never integrated. It lets you replace commits that you did integrate, also those of other people. A shared branch needs protection on the server. See [§4](#4-force-pushes).

</details>

<details><summary>How do you publish a branch and its tag together?</summary>

With `git push --atomic origin main v2.0.0`. Without this option, the server decides about each name separately. See [§3](#3-push).

</details>
