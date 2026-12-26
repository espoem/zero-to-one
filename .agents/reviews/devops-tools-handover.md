# Hand-over: data-systems M13, Git, Ansible, Jenkins and Backstage

State on 2026-12-25. The work of the branch `track/devops-tools` is merged into `main` as one pull request for each track. This answers points 2 and 3 of the [first hand-over](standalone-tracks-handover.md#decisions-for-the-operator).

## What is finished

| Part | Content | What ran |
| :-- | :-- | :-- |
| `architecture/data-systems` M13 | Dimensional modelling, table formats, data contracts, dbt | TypeScript, Python, Scala, and the integration tests with dbt and real table formats |
| `technologies/git` | 12 modules, 60 questions | Real repositories in temporary folders |
| `technologies/ansible` | 13 modules, 60 questions for EX294 | Real playbooks, a rolling release, practice tasks in a container |
| `technologies/jenkins` | 12 modules, 60 questions | A real controller with configuration as code, pipeline tests without a server |
| `technologies/backstage` | 12 modules, 60 questions for CBA | A real backend with own plugins, the frontend plugin in jsdom |

The findings of each track are in `.agents/reviews/<track>.md`.

`tools/proof-check` changed: it now reads titles of munit tests in Scala, with own tests for the refused cases.

## What was not checked

- **Second gate.** For Git, Ansible, Jenkins and Backstage, the operator chose Sonnet as the second gate. It read all four; the confirmed findings are corrected, and it did not read the corrected texts again. On the same day Antigravity had quota again, and Neon (medium effort) read all four in 68 parts and then the corrections as a diff. The confirmed findings are corrected; the review file of each track names the rejected ones. The weekly limit of OpenCode Go is used up until about 2026-12-28. The council has read data-systems M13. Haiku read all modules of the four tracks on 2026-12-25 as a preliminary step, and the confirmed findings are corrected. This does not replace the second gate.
- **Ansible:** storage and SELinux need a virtual machine. Services, the firewall, users and `cron` ran in a container.
- **Jenkins:** agents in Kubernetes and Docker and single sign-on follow the documentation. The restore of a backup was tried.
- **Backstage:** login with OpenID Connect, the image and Kubernetes follow the documentation. Search, TechDocs with built pages and two replicas were tried. The look of the frontend was not checked in a browser.
- **Exams:** the page of the CloudBees exam for Jenkins redirects to the home page, so its state is not confirmed. The pages of EX294 and CBA name no number of questions.

## Known limits

- `npm audit` shows one high advisory in `technologies/backstage`: `react-router` 6 (GHSA-x8j4-g9rr-8j87, slow matching of long paths). The corrected version is 7, but `@backstage/frontend-test-utils` 1.0.1 allows only 6. The package runs only in the tests of the frontend plugin. The moderate ones come through packages of Backstage 1.58 itself. The other three tracks have none.

## Decisions for the operator

The operator approved the merge on 2026-12-25 and asked for one squashed commit for each pull request. The merged local `track/*` branches and their worktrees are removed. One point is open:

1. Rework the 67 small TLA models, or leave them as they are.

## Upgrade of tla to 0.0.25 (2026-12-25)

The operator asked for the newer version and the rule in `AGENTS.md`. All 732 models have the same exit codes and the same state counts as with 0.0.23, but only on Node 26.15.1. On Node 26.12.1 to 26.14.0, `0.0.25` found 3 of 5 states in `nodejs/07-retry`, missed its seeded bug and reported success. So the root pins Node 26.15.1, and the runner starts the models with it, also from a track with an older Node. The runner also read the number of states from progress lines such as `2,001`, which made the check of large models fail by chance; it now reads the last line.
