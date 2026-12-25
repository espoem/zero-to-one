# Fast-Lookup Reference: GitLab CI/CD & Supply-Chain Security

## 1. Core `.gitlab-ci.yml` Keywords

| Keyword | Syntax & Example | Description |
| :-- | :-- | :-- |
| `stages` | `stages: [build, test, deploy]` | Defines the global stage sequence of the pipeline. |
| `workflow:rules` | `workflow: { rules: [{ if: '$CI_PIPELINE_SOURCE == "merge_request_event"' }] }` | Controls whether the entire pipeline is created based on conditions. |
| `rules` | `rules: [{ if: '$CI_COMMIT_BRANCH == "main"', when: 'always' }]` | Conditional execution rules for individual jobs (`if`, `changes`, `exists`, `when`). |
| `needs` | `needs: [{ job: "build", artifacts: true }]` | Builds a Directed Acyclic Graph (DAG) dependency, bypassing stage barriers. |
| `artifacts` | `artifacts: { paths: ["dist/"], expire_in: "7 days" }` | Preserves files after job completion for downstream jobs or download. |
| `cache` | `cache: { key: "$CI_COMMIT_REF_SLUG", paths: [".npm/"] }` | Caches project dependencies across pipeline runs. |
| `resource_group` | `resource_group: production` | Serializes job execution to prevent concurrent deployments to the same environment. |
| `interruptible` | `interruptible: true` | Allows a job to be cancelled automatically when a newer pipeline runs on the same branch. |
| `parallel: matrix` | `parallel: { matrix: [{ PLATFORM: ["linux", "windows"] }] }` | Generates combinatorial job instances across specified matrix dimensions. |
| `id_tokens` | `id_tokens: { OIDC_JWT: { aud: "https://iam.amazonaws.com" } }` | Generates ephemeral OIDC JWT tokens for secure keyless cloud authentication. |

## 2. CI/CD Component Header (`spec:inputs`)

```yaml
spec:
  inputs:
    environment:
      type: string
      default: staging
      description: Target deployment environment
    enable_cache:
      type: boolean
      default: true
---
stages:
  - deploy
deploy-$[[ inputs.environment ]]:
  stage: deploy
  script:
    - echo "Deploying to $[[ inputs.environment ]] (cache: $[[ inputs.enable_cache ]])"
```

## 3. Predefined Variables Reference

| Variable | Description | Example Value |
| :-- | :-- | :-- |
| `CI_COMMIT_SHA` | The full commit hash of the current commit. | `2b1a3f9...` |
| `CI_COMMIT_REF_NAME` | The branch or tag name for which project is built. | `main` |
| `CI_PIPELINE_SOURCE` | How the pipeline was triggered (`push`, `merge_request_event`, `schedule`, `api`). | `merge_request_event` |
| `CI_DEFAULT_BRANCH` | The default branch configured for the project (e.g. `main`). | `main` |
| `CI_OPEN_MERGE_REQUESTS` | List of open merge requests for the current branch/ref. | `42` |
| `CI_REGISTRY_IMAGE` | The base image path for project container registry. | `registry.example.com/group/project` |

## 4. Variable Precedence Order

Variables are evaluated from highest to lowest precedence (earlier overrides later). This is a 15-tier expansion of [GitLab's 10-item variable precedence order](https://docs.gitlab.com/ci/variables/#cicd-variable-precedence), listing the four YAML sources separately and splitting project and group variables by environment scope:

1. Pipeline execution policy or scan execution policy variables (policy-added jobs only) (highest).
2. Manual job variables, set when running a manual job.
3. Pipeline variables from the Run new pipeline page, pipeline schedules, pipelines API, triggers API, `ci.variable` push option, or an upstream pipeline.
4. Project-level CI/CD variables with a matching environment scope.
5. Project-level CI/CD variables with the unscoped `*` default.
6. Group-level CI/CD variables with a matching environment scope (closest subgroup wins).
7. Group-level CI/CD variables with the unscoped `*` default (closest subgroup wins).
8. Instance-level CI/CD variables (admin settings).
9. `dotenv` report variables from jobs in `dependencies` or `needs`.
10. Job-level `rules:variables`.
11. Job-level `variables:` defined in YAML.
12. `workflow:rules:variables`.
13. Root-level (global) `variables:` defined in YAML (called default variables in GitLab's precedence docs; after `extends`/`include` merge).
14. Deployment variables.
15. Predefined variables (`CI_COMMIT_SHA`, etc.; `CI_ENVIRONMENT_ID`, `CI_ENVIRONMENT_SLUG`, `CI_ENVIRONMENT_URL`, and `CI_PAGES_URL` cannot be overridden) (lowest).

## 5. Security & Supply-Chain CLI Cheatsheet

### Git (Revert a Merged Change)

```bash
git show -s --pretty=%P <merge-commit>   # parents; parent 1 is the target branch
git revert -m 1 <merge-commit>           # undo the merge's changes, not its history
git revert <revert-commit>               # run before merging the fixed branch again
```

### Syft (SBOM Generation)

```bash
# Generate CycloneDX JSON SBOM for a container image
syft scan oci-registry:registry.example.com/app:v1.0.0 -o cyclonedx-json=sbom.cdx.json

# Generate SPDX JSON SBOM for local directory
syft scan dir:. -o spdx-json=sbom-spdx.json
```

### Trivy (Vulnerability & Artifact Scanning)

```bash
# Scan container image for vulnerabilities
trivy image --severity HIGH,CRITICAL registry.example.com/app:v1.0.0

# Scan SBOM file for vulnerabilities
trivy sbom sbom.cdx.json
```

### Cosign v3 (Keyless Signing & Attestation)

```bash
# Keyless sign immutable container image digest using GitLab OIDC token
cosign sign --yes --identity-token="$SIGSTORE_ID_TOKEN" registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855

# Attach CycloneDX SBOM and SLSA Provenance v1.0 attestation to image digest
cosign attest --yes --identity-token="$SIGSTORE_ID_TOKEN" --type cyclonedx --predicate sbom.cdx.json registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
cosign attest --yes --identity-token="$SIGSTORE_ID_TOKEN" --type slsaprovenance1 --predicate provenance.json registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855

# Verify signed image digest and attestations
cosign verify --certificate-identity "https://gitlab.com/<group>/<project>//.gitlab-ci.yml@refs/heads/main" --certificate-issuer "https://gitlab.com" registry.example.com/app@sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855
```

### `gitlab-ci-local` (Local Pipeline Execution)

```bash
# Run entire pipeline locally
gitlab-ci-local

# Run specific job locally with variable override
gitlab-ci-local build_job --variable ENVIRONMENT=staging
```
