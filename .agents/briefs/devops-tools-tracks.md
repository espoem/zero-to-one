# Brief: Data Modelling Module and Four Tool Tracks

Approved by the operator on 2026-12-25. The work happened on `track/devops-tools` and is merged into `main`.

The rules of [the standalone program](standalone-tracks.md) apply: each track is complete on its own, and links to other tracks are optional reading. Its definition of done (§ 8) applies too.

## Order

| Step | Path | Kind |
| :-- | :-- | :-- |
| 1 | `architecture/data-systems` M13 | One module: modelling, table formats, data contracts, dbt |
| 2 | `technologies/git` | New track |
| 3 | `technologies/ansible` | New track |
| 4 | `technologies/jenkins` | New track |
| 5 | `technologies/backstage` | New track |

## Versions, checked on 2026-12-25

| Tool | Version | Source and result of a trial |
| :-- | :-- | :-- |
| dbt | `dbt-oss` 2.0.15 | PyPI. A project with DuckDB builds on Python 3.15.3 |
| PyIceberg, deltalake | 0.12.0, 1.7.0 | PyPI. PyIceberg has no wheel for Python 3.15, so this example stays on 3.14 |
| Git | 2.98.0, released on 2026-12-21 | git-scm.com. The release notes call it one of the last releases before 3.0 |
| ansible-core | 2.22.1 | PyPI. `ansible localhost -m ping` works on Python 3.15.3, together with ansible-lint 26.11.1 and Molecule 26.12.0 |
| Jenkins | LTS 2.580.3 | updates.jenkins.io. Image `jenkins/jenkins:2.580.3-lts-jdk25` exists |
| Backstage | 1.58.0 | GitHub releases. Needs Node 24.15 or 26.13 and later |

## Coordination

The primary writes the syllabus, the code and the prose and runs every check. Cheap OpenCode models draft glossaries, cheatsheets and questions. The Ember council gives the second verdict. No Claude subagents are used, to save the limits.
