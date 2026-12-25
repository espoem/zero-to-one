# Module 08: Team workflows and releases

A workflow is a set of rules about names: which branch is stable, how a change gets there, and what a release points to. Git allows all of them. The choice depends on how often you release and how many versions you support.

## 1. Formal definition

A branch is **stable** when each commit on its first-parent line passed the checks. A workflow answers three questions: how a change reaches the stable branch, how long other branches live, and where a release is marked.

| Workflow | Long-lived branches | Fits when |
| :-- | :-- | :-- |
| Trunk-based | `main` | You release often, and unfinished work can hide behind a flag |
| Short topic branches with a review | `main` | A team reviews every change |
| Release branches | `main` and `release/<version>` | Customers run several versions |
| Git flow | `main` and `develop`, with a short release branch for each version | Releases are rare and planned |

The longer a branch lives, the more it differs from the others. Conflicts then become larger and appear later.

## 2. Three ways to integrate a change

| Way | Result on `main` | Good | Bad |
| :-- | :-- | :-- | :-- |
| Merge commit | All commits of the branch and one merge | One `git revert -m 1` removes the whole change | The full log is hard to read without `--first-parent` |
| Squash | One new commit | Simple log | Git does not know that the branch was merged |
| Rebase and fast-forward | Copies of all commits | A straight line, and each commit is visible | Each commit has to work alone |

Squash works well when the branch is deleted afterwards. When you continue on it, Git compares your new work with the old base and reports conflicts with your own changes. Move only the new commits:

```bash
git rebase --onto main <last squashed commit> topic
```

## 3. Commits that help a reader

A good commit has one purpose and passes the tests. The first line says what changes, in about 50 characters. The text after an empty line says why.

Lines such as `Fixes: #123` or `Reviewed-by:` at the end are **trailers**. `git interpret-trailers` and `git log --format='%(trailers)'` can read them, so a script can build release notes.

## 4. Tags and versions

| Kind | Command | Contains |
| :-- | :-- | :-- |
| Lightweight | `git tag note` | Only the name of a commit |
| Annotated | `git tag -a v1.4.0 -m "…"` | A tag object with tagger, date, message and maybe a signature |

Use annotated tags for releases. `git describe` ignores lightweight tags unless you add `--tags`. Its output `v1.4.0-3-g1a2b3c4` means three commits after `v1.4.0`, on the commit `1a2b3c4`.

A push does not send tags by itself. `git push --follow-tags` sends annotated tags that belong to the pushed commits. Never move a published tag, because a fetch does not replace the old one in other clones.

## 5. Support several versions

Fix the problem on the oldest branch that needs it, and merge this branch upwards into the newer ones. Git itself is developed this way. Every fix then exists once and is contained in all later versions.

The other way is a fix on `main` and a `git cherry-pick -x` to each release branch. This suits teams that rarely support old versions. Compare the branches with `git cherry`, because the copies have new ids.

## 6. Compare two versions of a branch

After a review, the author often rewrites the branch. `git range-diff` pairs the old and the new commits and shows only what changed between them:

```bash
git range-diff main origin/topic@{1} origin/topic
```

Here a fetch has just brought the new version. After several fetches, write the id of the version that you reviewed.

`=` means that a commit is the same, and `!` means that it changed.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Conflicts with your own work**

- **Naive assumption / failure mode:** after a squash merge you can continue on the same branch.
- **Mechanism and observable signal:** `main` has the squashed commit but not the commits of the branch. So the next merge starts from the old base and reports conflicts in lines that only you changed.
- **Production practice and trade-off:** start a new branch from `main`, or move the new commits with `git rebase --onto`. You need the id of the last squashed commit for this.

**Case 2: The version that did not change**

- **Naive assumption / failure mode:** every tag gives a new version number in the build.
- **Mechanism and observable signal:** the build uses `git describe`, and somebody created a lightweight tag. The version still shows the previous release with a growing counter.
- **Production practice and trade-off:** create release tags only as annotated tags in the pipeline. A shallow clone has only the tags that point to a fetched commit, so the job has to fetch the history and the other tags.

## Expert and Niche Boundary Cases

- **Merged, but not for Git — Trigger:** a script deletes the branches that `git branch --merged` lists. **Observable signal:** squashed branches never appear in the list. **Blast radius:** old branches collect on the server. **Decision/containment rule:** let the forge delete the branch when it merges the change. Proof: [`../examples/08-workflows.test.ts`](../examples/08-workflows.test.ts) › `"a squash merge has one parent, so Git does not know that the branch was merged"` asserts one parent and the missing branch.
- **Review of a rewritten branch — Trigger:** a commit was reworded or changed after the review. **Observable signal:** `git range-diff` marks the pair with `!`. **Blast radius:** a normal diff of both versions also shows new work of `main`. **Decision/containment rule:** ask for the range-diff in the second review. Proof: [`../examples/08-workflows.test.ts`](../examples/08-workflows.test.ts) › `"range-diff compares two versions of a branch commit by commit"` asserts one equal and one changed pair.

## Continuity

- **Previous module:** [Module 07: Investigating and recovering](07-investigating-and-recovering.md).
- **Next module:** [Module 09: Configuration, attributes and rerere](09-configuration-attributes-and-rerere.md) explains which settings belong to one clone and which to the project.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 8 of 12.
- **Owned here:** [git · Module 08 §2 Three ways to integrate a change](#2-three-ways-to-integrate-a-change).

## Interview Drill

<details><summary>When would you choose release branches?</summary>

When customers run several versions that all need fixes. With one running version, `main` is enough. See [§1](#1-formal-definition).

</details>

<details><summary>What do you lose with a squash merge?</summary>

The single commits on `main` and the link between the branch and `main`. See [§2](#2-three-ways-to-integrate-a-change).

</details>

<details><summary>Why use annotated tags for releases?</summary>

They have a tagger, a date and a message, they can be signed, and `git describe` uses them. See [§4](#4-tags-and-versions).

</details>

<details><summary>A published tag points to the wrong commit. What do you do?</summary>

Publish a new version. Other clones keep the old tag, so a moved tag means different commits for different people. See [§4](#4-tags-and-versions).

</details>

<details><summary>How do you bring a fix to three supported versions?</summary>

Fix the oldest one and merge upwards, or cherry-pick from `main` with `-x`. See [§5](#5-support-several-versions).

</details>
