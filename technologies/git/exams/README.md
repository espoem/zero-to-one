# Git: exam format and coverage

## 1. Certifications

No active certification is about Git alone (checked on 2026-12-25). The [README](../README.md#certifications--exams) lists the exams of GitHub and GitLab that touch Git. The recognised substitute is the technical interview: questions about concepts, and situations at a terminal.

**Exam delta:** none, because no exam fixes a version. The questions name a version when the answer depends on it.

## 2. Coverage

The weights are a decision of this track, because no official ones exist. Each module has five questions of 60.

| Domain | Weight | Module | Questions | Status |
| :-- | :-- | :-- | :-- | :-- |
| Objects, commits and ids | 8 % | [01](../modules/01-objects-commits-and-ids.md) | Q-GIT-001 to Q-GIT-005 | ✅ |
| Index, working tree and undo | 9 % | [02](../modules/02-index-working-tree-and-undo.md) | Q-GIT-006 to Q-GIT-010 | ✅ |
| Branches, refs and the reflog | 9 % | [03](../modules/03-branches-refs-and-reflog.md) | Q-GIT-011 to Q-GIT-015 | ✅ |
| Merging and conflicts | 9 % | [04](../modules/04-merging-and-conflicts.md) | Q-GIT-016 to Q-GIT-020 | ✅ |
| Rewriting history | 10 % | [05](../modules/05-rewriting-history.md) | Q-GIT-021 to Q-GIT-025 | ✅ |
| Remotes, fetch, push and force | 10 % | [06](../modules/06-remotes-fetch-push-and-force.md) | Q-GIT-026 to Q-GIT-030 | ✅ |
| Investigating and recovering | 9 % | [07](../modules/07-investigating-and-recovering.md) | Q-GIT-031 to Q-GIT-035 | ✅ |
| Team workflows and releases | 8 % | [08](../modules/08-team-workflows-and-releases.md) | Q-GIT-036 to Q-GIT-040 | ✅ |
| Configuration, attributes and rerere | 7 % | [09](../modules/09-configuration-attributes-and-rerere.md) | Q-GIT-041 to Q-GIT-045 | ✅ |
| Hooks, signing and security | 8 % | [10](../modules/10-hooks-signing-and-security.md) | Q-GIT-046 to Q-GIT-050 | ✅ |
| Packs, large repositories and submodules | 7 % | [11](../modules/11-packs-large-repositories-and-submodules.md) | Q-GIT-051 to Q-GIT-055 | ✅ |
| Git 2.98 and the way to Git 3.0 | 6 % | [12](../modules/12-git-298-and-the-way-to-git-3.md) | Q-GIT-056 to Q-GIT-060 | ✅ |

## 3. Mock exam

The [question bank](interview.md#mock-exam) ends with a mock exam: 24 questions in 45 minutes, two from each module, with a key.

## 4. Practice at a terminal

Interviewers often hand over a broken repository. [The demo](../examples/demo/README.md) and the tests in `examples` create such situations. Change a test, run it and explain the result aloud.
