# Exam Coverage & Preparation: GitLab CI/CD, Runners, and Supply-Chain Security

This document details the examination framework, domain weights, version deltas, and syllabus mapping for the **GitLab CI/CD, Runners, and Software Supply-Chain Security** curriculum.

## Exam Status Table

| Exam | Vendor / Standard | Target Version | Status | Passing Score | Format |
| :-- | :-- | :-- | :-- | :-- | :-- |
| **GitLab Certified CI/CD Associate** | GitLab Inc. | GitLab 19.x | Active | 75% | 50 Multiple-Choice Questions; time limit not published (unverified) |
| **CKS Supply-Chain Security Domain** | CNCF / Linux Foundation | Kubernetes 1.35+ / Container Tooling | Active | 67% | Hands-on Practical Cluster Tasks (2 hours total) |
| **DevSecOps Interview Loop** | Industry Standard | Current Stable Stacks | Active | Hire / No Hire | Live System Architecture & CI/CD Debugging |

## Exam Delta Callouts

Verified against GitLab documentation on 2026-12-20 (https://docs.gitlab.com/ci/components/, https://docs.gitlab.com/runner/executors/docker_machine/, https://docs.gitlab.com/ci/secrets/id_token_authentication/) and the GitLab Certified CI/CD Associate badge page (https://www.credly.com/org/gitlab/badge/gitlab-certified-ci-cd-associate.1).

- **CI/CD Components and `spec:inputs`**: CI/CD components with `spec:inputs` are the current documented way to publish versioned reusable pipeline units, and they are available alongside `include:project` templates. Older versions (pre-16.x) relied only on `include:project` templates with variables; `include:project` templates remain supported, so "GitLab 19 mandates strict typed inputs" is not correct. Prefer typed `spec:inputs` for new reusable components.
- **Keyless OIDC Authentication (`id_tokens`)**: `CI_JOB_JWT`, `CI_JOB_JWT_V1`, and `CI_JOB_JWT_V2` were deprecated in GitLab 15.9 and removed in GitLab 17.0, replaced by `id_tokens` with custom `aud` bindings (verified against https://docs.gitlab.com/update/deprecations/ and https://docs.gitlab.com/ci/secrets/id_token_authentication/ on 2026-12-20). Migrate any legacy JWT references to `id_tokens`.
- **Docker Autoscaler Runner (`docker-autoscaler`)**: The Docker Machine executor (`docker+machine`) was deprecated in GitLab 17.5 and is scheduled for removal in GitLab 20.0 (May 2027); migrate to the `docker-autoscaler` executor. It is still supported until 20.0, so it is not removed in Runner 17 or 19.
- **Secrets Manager and HashiCorp Vault integration**: GitLab Secrets Manager and external secrets providers (including HashiCorp Vault through OIDC `id_tokens`) are current documented mechanisms; file-type and masked CI/CD variables remain available for secrets that cannot use federation. The claim that file-based secret injection has been superseded is not supported by the current documentation.

## Domain → Module Coverage Matrix

GitLab publishes no official domains or weights for the GitLab Certified CI/CD Associate badge; the percentages below are this track's derived coverage weights based on the badge skills list, not vendor-published weights. Every domain objective mapped in this curriculum is covered by the core modules and executable TypeScript test suites:

| Domain | Track weight (derived from badge skills; GitLab publishes no domains or weights) | Target Questions | Covered Modules | Covered Test Files | Status |
| :-- | :-- | :-- | :-- | :-- | :-- |
| **D1: CI/CD Fundamentals, DORA Metrics & GitLab Pipeline DAG Architecture** | 18% | 12 Qs | Modules 01, 02 | `examples/ts/01-cicd-fundamentals-and-dora.test.ts`, `examples/ts/02-gitlab-ci-execution-model-and-dag.test.ts` | ✅ Full |
| **D2: Pipeline Composition, CI/CD Components (`spec:inputs`) & Dynamic Child Pipelines** | 16% | 10 Qs | Module 03 | `examples/ts/03-pipeline-reuse-components-and-child-pipelines.test.ts` | ✅ Full |
| **D3: GitLab Runner Architecture, Executors, Autoscaling & Rootless Image Builds** | 16% | 10 Qs | Module 04 | `examples/ts/04-runners-executors-and-container-builds.test.ts` | ✅ Full |
| **D4: Quality Gates, Matrix Parallelism, Flaky Tests & Merge Trains** | 14% | 9 Qs | Module 05 | `examples/ts/05-testing-quality-gates-and-merge-trains.test.ts` | ✅ Full |
| **D5: Software Supply-Chain Security: SBOMs, Keyless Cosign v3 Signing & SLSA Provenance** | 20% | 13 Qs | Module 06 | `examples/ts/06-supply-chain-security-sbom-cosign-slsa.test.ts` | ✅ Full |
| **D6: Continuous Deployment, Cloud OIDC Federation, Secrets & Monorepo Performance** | 16% | 11 Qs | Modules 07, 08, 09 | `examples/ts/07-deployments-environments-and-gitops-handoff.test.ts`, `examples/ts/08-secrets-management-and-cloud-oidc.test.ts`, `examples/ts/09-pipeline-performance-monorepos-and-operations.test.ts` | ✅ Full |
