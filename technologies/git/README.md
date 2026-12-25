# Git: from objects to large repositories

This track teaches Git from its data model up to team workflows, security and large repositories. It is complete on its own: you need no other track to follow it. It explains Git 2.98 and prepares for Git 3.0.

Verified against Git 2.56.1 (all examples), the release notes of Git 2.98.0, Node.js 26.13.0, TypeScript 7.1.2, Python 3.15.3 and Scala 3.10.1 on 2026-12-25.

## Prerequisites

- You can use a terminal and an editor.
- For the examples you need Git 2.54 or later, [mise](https://mise.jdx.dev/) and `ssh-keygen`.

## Syllabus

| Module | Question that it answers |
| :-- | :-- |
| [01 Objects, commits and ids](modules/01-objects-commits-and-ids.md) | What does Git store, and what does an id promise? |
| [02 Index, working tree and undo](modules/02-index-working-tree-and-undo.md) | What goes into the next commit, and what can I undo? |
| [03 Branches, refs and the reflog](modules/03-branches-refs-and-reflog.md) | What is a branch, and how do I find lost commits? |
| [04 Merging and conflicts](modules/04-merging-and-conflicts.md) | How does Git combine two histories? |
| [05 Rewriting history](modules/05-rewriting-history.md) | When do I use rebase, reset, revert or cherry-pick? |
| [06 Remotes, fetch, push and force](modules/06-remotes-fetch-push-and-force.md) | Which push can remove the work of somebody else? |
| [07 Investigating and recovering](modules/07-investigating-and-recovering.md) | Which commit broke it, and where is my lost work? |
| [08 Team workflows and releases](modules/08-team-workflows-and-releases.md) | How do changes reach a stable branch and a release? |
| [09 Configuration, attributes and rerere](modules/09-configuration-attributes-and-rerere.md) | Which rule belongs to me, and which to the project? |
| [10 Hooks, signing and security](modules/10-hooks-signing-and-security.md) | Which check really holds, and what do I do with a leaked secret? |
| [11 Packs, large repositories and submodules](modules/11-packs-large-repositories-and-submodules.md) | Why is it slow, and what can I leave out? |
| [12 Git 2.98 and the way to Git 3.0](modules/12-git-298-and-the-way-to-git-3.md) | What will change, and how do I prepare my scripts? |

The syllabus follows the [Git reference](https://git-scm.com/docs) and the book [Pro Git](https://git-scm.com/book/en/v2).

### Out of scope

| Topic | Reason |
| :-- | :-- |
| Running a Git server (Pro Git, chapter 4) | Most teams use a forge. Module 10 covers the hooks of a server |
| Pull requests, issues and organisations (Pro Git, chapter 6) | They belong to GitHub or GitLab and not to Git |
| Other version control systems (Pro Git, chapter 9) | The migration tools depend on the old system |
| Git in editors (Pro Git, appendix A) and libgit2 (appendix B) | They change with the product |

## Run the examples

```bash
mise install
mise exec -- npm install
mise exec -- npm test
mise exec -- npm run typecheck
```

Each test creates temporary repositories and deletes them. It does not read your Git configuration, and it does not touch your repositories. The class [`GitLab`](examples/lib/git-lab.ts) does this: it starts Git with an empty environment.

| Part | Content |
| :-- | :-- |
| `examples/*.test.ts` | Situations from the modules, run with real Git |
| `examples/lib` | Object ids, merge bases, bisection and a model of the push rules |
| `examples/python`, `examples/scala` | Object ids, merge bases and bisection in two more languages |
| `examples/tla` | A bounded model that checks which pushes can remove a published commit |

## Demo project

[The team demo](examples/demo/README.md) plays a week of a small team with one server and three clones: a review, a conflict, a refused push, a leaked secret, a search for an error and a release.

## Certifications & Exams

No active certification is about Git alone (checked on 2026-12-25). The track therefore prepares for the technical interview, with 60 questions and a mock exam in [exams](exams/README.md).

| Exam | Vendor | Status and relation to this track |
| :-- | :-- | :-- |
| [GitLab Certified Git Associate](https://university.gitlab.com/courses/gitlab-with-git-essentials-certification-exam) | GitLab | Replaced. The page of the exam names 2026-01-31 as the end of the old version. The [current list](https://university.gitlab.com/pages/certifications) starts with "Certified Fundamentals Associate", which is about the product GitLab |
| [GH-900 GitHub Foundations](https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/gh-900) | GitHub, delivered by Microsoft | Active, 100 minutes, skills outline of January 2026. "Understand Git and GitHub basics" is 25–30 % of the exam. The rest is about the product GitHub and out of scope here |

## Reference

- [STUDY-PATH.md](STUDY-PATH.md): order, goals and shortcuts
- [CHEATSHEET.md](CHEATSHEET.md): commands by situation
- [GLOSSARY.md](GLOSSARY.md): terms in English and Czech
