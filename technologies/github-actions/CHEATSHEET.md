# GitHub Actions cheatsheet

Syntax and commands by situation. The modules explain the reasons.

## 1. A workflow with the useful parts

```yaml
name: CI
on:
  push: { branches: [main] }
  pull_request:
  merge_group:
permissions: {}
concurrency:
  group: ${{ github.workflow }}-${{ github.ref }}
  cancel-in-progress: ${{ github.event_name == 'pull_request' }}
defaults:
  run: { shell: bash } # with pipefail
jobs:
  test:
    runs-on: ubuntu-latest
    timeout-minutes: 10
    permissions: { contents: read }
    strategy:
      fail-fast: false
      matrix: { node: [24, 26] }
    steps:
      - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
        with: { persist-credentials: false }
      - run: npm test
  gate: # the only required check
    if: ${{ always() }}
    needs: [test]
    runs-on: ubuntu-latest
    steps:
      - if: ${{ needs.test.result != 'success' }}
        run: exit 1
```

## 2. Data

| From → to | How |
| :-- | :-- |
| step → later step | `echo "k=v" >> "$GITHUB_OUTPUT"`, then `steps.<id>.outputs.k` |
| step → environment of later steps | `echo "K=v" >> "$GITHUB_ENV"` |
| job → job | `jobs.<id>.outputs`, then `needs.<id>.outputs.k` |
| job → job, files | `upload-artifact`, `download-artifact` |
| run → run, files that may be lost | `actions/cache` |
| called workflow → caller | `on.workflow_call.outputs` |
| text with line breaks | `name<<RANDOM`, the text, `RANDOM` |
| text from outside → script | `env:` and `"$NAME"`, never `${{ }}` in `run` |

## 3. Conditions

| I want | Write |
| :-- | :-- |
| also after a failure | `if: ${{ !cancelled() }}` |
| only after a failure | `if: ${{ failure() }}` |
| only on `main` | `if: github.ref == 'refs/heads/main'` |
| an output that is a boolean | `if: steps.x.outputs.y == 'true'` |
| not for forks | `if: github.event.pull_request.head.repo.full_name == github.repository` |
| a job after `build`, although a job before `build` was skipped | `if: ${{ !cancelled() && needs.build.result == 'success' }}` |

## 4. Which event

| Situation | Event | Secrets for forks |
| :-- | :-- | :-- |
| test a change | `pull_request` | no |
| test in the merge queue | `merge_group` | not a fork |
| comment on a pull request from a fork | `pull_request`, then `workflow_run` | only in the second one, which runs no code of the fork |
| start by hand, by a program | `workflow_dispatch`, `repository_dispatch` | not a fork |

## 5. Permissions that people look for

| Task                           | Permission                               |
| :----------------------------- | :--------------------------------------- |
| checkout                       | `contents: read`                         |
| release, push of a tag         | `contents: write`                        |
| comment on a pull request      | `pull-requests: write`                   |
| push of an image to `ghcr.io`  | `packages: write`                        |
| token for a cloud              | `id-token: write`                        |
| signed statement of the origin | `id-token: write`, `attestations: write` |
| artifacts of another run       | `actions: read`                          |

## 6. Command line

```bash
gh workflow run deploy.yml -f version=1.4.2
gh run list --workflow ci.yml --limit 5
gh run watch
gh run view 123456 --log-failed
gh run rerun 123456 --failed --debug
gh run cancel 123456
gh cache list
gh secret set DEPLOY_KEY --env production
gh variable set DEPLOY_URL --body https://shop.example.com
gh attestation verify dist/cart.js --repo octo-org/shop
gh actions-lock                                   # extension github/gh-actions-lock
actionlint
zizmor --offline .github
act push -W .github/workflows/ci.yml -P ubuntu-latest=-self-hosted   # without a container
```

`act … -self-hosted` runs the steps directly on your computer. Use it only for workflows that you trust.

## 7. Numbers

256 jobs from a matrix · 6 hours for a hosted job, 5 days for an own runner · 24 hours in the queue · 30 days for an approval and for second attempts, at most 50 attempts · 35 days for a run · 10 GB of caches, 7 days without use · 90 days for artifacts by default · 1 MB of outputs for a job · 100 waiting runs with `queue: max`
