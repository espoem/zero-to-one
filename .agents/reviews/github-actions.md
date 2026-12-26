# Review: technologies/github-actions

## Findings of the author's own checks

| Finding | Resolution |
| :-- | :-- |
| actionlint 1.7.12 and act 0.2.99 do not know `cache-mode`, `queue` and `$/`, which the documentation of 2026-12-26 describes | The workflows of the shop use only what the tools accept. `examples/too-new` and a test keep this state visible, so an update of actionlint will show when it changes |
| zizmor proposes `$/` for local references | The test expects exactly this finding, because actionlint and act need `./` |
| The study guide of GH-200 names YAML merges; the documentation names only anchors and aliases | An exam delta in Module 07 and in the coverage matrix |
| The expansion of a matrix could follow a wrong reading of the rules | The example of the documentation with six jobs is a test in all three languages |

## Limits of the checks

- The files in `examples/lib` are small models of the documented behaviour, not the code of GitHub. A step runs with a real bash.
- The bounded models check four runs in one group. `queue: max` keeps the order only under the assumption that runs start to wait in the order of their numbers. GitHub does not promise this order.
- `act` proves the logic of the steps and jobs in `ci.yml`. Environments, permissions, OpenID Connect, attestations and groups were not run on GitHub. `build.yml`, `deploy.yml` and `integration.yml` are only checked by actionlint and zizmor.
- Runners, ARC and the policies of an organization follow the documentation and were not run.
- `tla: not applicable`: matrix-jobs, run-step, env-file, expressions, job-graph, cache-lookup and oidc-subject are functions without a state between calls.

## Sources of the texts

The author wrote all texts and questions. The questions follow the public study guide and the documentation, and none comes from the real exam.

## Verdict

Opus: pass. Neon, medium effort: pass for the question bank in the first round; in the second round, on the corrected texts, pass for Modules 01 to 09, the cheatsheet, the glossary, the README, the coverage page, the study path and the code. Modules 10 to 12 had one more finding, a wrong trigger of an expert case in Module 12. It is corrected, and the third round passed these modules.

## Second gate: Neon, medium effort (2026-12-26)

Neon read all modules, the question bank, the cheatsheet, the glossary and the code in six parts. The question bank passed without a finding.

| Confirmed finding | Correction |
| :-- | :-- |
| Module 02: the bare token does not switch the workflow commands on again | `::<random text>::` |
| Module 03: a secret in the `env` of a step is not the documented way for its `if` | The `env` of the job, and only for the `if` of a step |
| Module 04: "safe as long as it does not touch the code" ignored texts such as the title | Both conditions are named |
| Module 06: `DELETE` needs the number of the artifact or cache | The path is described |
| Module 08: the text denied `post` for local actions and gave composite actions `INPUT_` variables | Only `pre` is missing; composite actions pass `inputs` |
| Module 09: `CODEOWNERS` alone does not protect the secrets of the repository | A ruleset, and an environment that accepts only `main` |
| Module 10: the diagram showed the group after the build; a case counted three merges and its test two; a group without `queue: max` also drops runs on `main` | Corrected |
| Modules 07, 11 and 12: name of the file of a template, `containerMode.type`, `cache@v3` in the search, 42 instead of 40 minutes | Corrected |
| `isTruthy` accepted `NaN` | Corrected, with an assertion |

| Rejected finding | Source |
| :-- | :-- |
| A pull request that the `GITHUB_TOKEN` opens gets no runs | The page about `GITHUB_TOKEN`: the runs are created and wait for an approval |
| The default shell in a container is `bash` | The page about jobs in a container: it is `sh` |
| `pull_request_target` and `workflow_run` can write caches of the default branch | The reference of dependency caching: read-only unless `cache-mode` allows more |
| A renamed repository keeps its old `sub` | The OpenID Connect reference: renames after 15 July 2026 get the new form |
| A green job between a skipped one and the next job lets the next one run | The workflow syntax: a failure or skip applies to the whole chain of jobs. The test of `job-graph.ts` keeps this |

## Code review for smells

The checks for forwarding, renaming, missing callers, repeated logic and mixed responsibilities found one candidate: `isTruthy` only calls `Boolean`. It stays, because it names a rule of the expression language that Module 03 cites, and an implementation may not live inside a test file.
