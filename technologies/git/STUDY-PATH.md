# Git study path

Navigation for [the Git track](README.md). Start with [Module 01](modules/01-objects-commits-and-ids.md), or choose a route for the task that you have now.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Objects"] --> M02["02 Index and undo"]
    M02 --> M03["03 Refs and reflog"]
    M03 --> M04["04 Merging"]
    M04 --> M05["05 Rewriting"]
    M05 --> M06["06 Remotes and force"]
    M06 --> M07["07 Investigating"]
    M07 --> M08["08 Workflows"]
    M08 --> M09["09 Configuration"]
    M09 --> M10["10 Security"]
    M10 --> M11["11 Large repositories"]
    M11 --> M12["12 Git 2.98 and 3.0"]
```

- **After Modules 01–03:** you can say what a command changes: objects, index, files or names. Run `mise exec -- node --test examples/01-objects.test.ts examples/02-index.test.ts examples/03-refs.test.ts`.
- **After Modules 04–07:** you can combine, rewrite, publish and recover work. Run `mise exec -- node --test examples/04-merge.test.ts examples/05-rewrite.test.ts examples/06-remotes.test.ts examples/07-investigate.test.ts`.
- **After Modules 08–12:** you can set the rules for a team. Run `mise exec -- npm test`, and then play [the demo](examples/demo/README.md).

## Mastery Ladder

| Module | Fundamental | Advanced | Expert and niche | Study cases |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-objects-commits-and-ids.md) | Four objects, snapshots | How an id is computed, SHA-256 | [Folder order in a tree; an amended commit still exists](modules/01-objects-commits-and-ids.md#expert-and-niche-boundary-cases) | [Ids of copied commits; generated files](modules/01-objects-commits-and-ids.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-index-working-tree-and-undo.md) | Index, staging, ignore rules | Partial commits, stash as commits, renames | [Tracked and ignored; pop with a conflict](modules/02-index-working-tree-and-undo.md#expert-and-niche-boundary-cases) | [Local configuration; an untested commit](modules/02-index-working-tree-and-undo.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-branches-refs-and-reflog.md) | Branch, `HEAD`, detached state | Ranges, reflog, safe moves in scripts | [Branch and folder with one name; two scripts, one branch](modules/03-branches-refs-and-reflog.md#expert-and-niche-boundary-cases) | [Work on no branch; foreign changes in a review](modules/03-branches-refs-and-reflog.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-merging-and-conflicts.md) | Fast-forward, three-way merge | Merge bases, index stages, strategies | [Two merge bases; a dry run on a server](modules/04-merging-and-conflicts.md#expert-and-niche-boundary-cases) | [A broken build without a conflict; a dropped branch](modules/04-merging-and-conflicts.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-rewriting-history.md) | Rebase, reset, revert | `--onto`, autosquash, `git history` | [Child of a rewritten branch; all branches move](modules/05-rewriting-history.md#expert-and-niche-boundary-cases) | [A feature that did not come back; a shared branch](modules/05-rewriting-history.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-remotes-fetch-push-and-force.md) | Fetch, pull, push | Leases, atomic push | [Replaced after a pull; lease after a fetch](modules/06-remotes-fetch-push-and-force.md#expert-and-niche-boundary-cases) | [The editor that fetched; half of a release](modules/06-remotes-fetch-push-and-force.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-investigating-and-recovering.md) | Log, blame, reflog | Bisect with a script, `-S` and `-G`, `fsck` | [Text that moved within a line; staged once, then reset](modules/07-investigating-and-recovering.md#expert-and-niche-boundary-cases) | [The wrong guilty commit; the formatter](modules/07-investigating-and-recovering.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-team-workflows-and-releases.md) | Workflows, tags | Squash, range-diff, several versions | [Merged, but not for Git; review of a rewritten branch](modules/08-team-workflows-and-releases.md#expert-and-niche-boundary-cases) | [Conflicts with your own work; a version that did not change](modules/08-team-workflows-and-releases.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-configuration-attributes-and-rerere.md) | Scopes of the configuration | Attributes, filters, rerere | [Filter without a command; union merge of a structured file](modules/09-configuration-attributes-and-rerere.md#expert-and-niche-boundary-cases) | [Every line changed; the private address](modules/09-configuration-attributes-and-rerere.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-hooks-signing-and-security.md) | Hooks, credentials | Server hooks, signatures, leaked secrets | [Valid signature with an unknown key; hook outside the folder](modules/10-hooks-signing-and-security.md#expert-and-niche-boundary-cases) | [The skipped rule; the deleted password](modules/10-hooks-signing-and-security.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-packs-large-repositories-and-submodules.md) | Packs, shallow and partial clones | Maintenance, worktrees, submodules | [Contents on demand; one branch in two worktrees](modules/11-packs-large-repositories-and-submodules.md#expert-and-niche-boundary-cases) | [The lost version; the missing submodule commit](modules/11-packs-large-repositories-and-submodules.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-git-298-and-the-way-to-git-3.md) | Formats of a repository | Reftable, preparing scripts | [Hidden bare repository; two object formats](modules/12-git-298-and-the-way-to-git-3.md#expert-and-niche-boundary-cases) | [The script that read a file; the refused repository](modules/12-git-298-and-the-way-to-git-3.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-Be-Done Routes

- **Something is lost:** [Module 07 §4](modules/07-investigating-and-recovering.md#4-recover-lost-work), then [Module 03 §5](modules/03-branches-refs-and-reflog.md#5-the-reflog).
- **A secret was pushed:** [Module 10 §4](modules/10-hooks-signing-and-security.md#4-secrets-in-the-history).
- **Clean up a branch before a review:** [Module 05 §2](modules/05-rewriting-history.md#2-clean-up-before-a-review), then [Module 06 §4](modules/06-remotes-fetch-push-and-force.md#4-force-pushes).
- **Choose rules for a team:** [Module 08](modules/08-team-workflows-and-releases.md), [Module 09](modules/09-configuration-attributes-and-rerere.md) and [Module 10](modules/10-hooks-signing-and-security.md).
- **Make a pipeline or a clone faster:** [Module 11 §3](modules/11-packs-large-repositories-and-submodules.md#3-get-less).
- **Prepare for an interview:** the ordered route, the Interview Drill of each module, and then [the question bank](exams/interview.md).

## Ownership Boundaries

| Topic | Where it is taught |
| :-- | :-- |
| Object model, refs, merging, rewriting, transport, recovery, hooks, packs | This track |
| Pipelines, merge requests and merge queues of GitLab | Optional reading: [GitLab CI/CD](../gitlab-ci/README.md) |
| Hash functions and signatures in general | Optional reading: [Security and identity](../../architecture/security-identity/README.md) |

## Navigation Hygiene

- Each module links to the previous and the next one in its Continuity section.
- A link that leaves the track is marked as optional reading.
- A renamed heading changes its anchor. Run `npm run lint:links` at the root of the repository after each change.
