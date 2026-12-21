# CGOA and CAPA Certification Preparation Bank & Mock Exam (`technologies/argocd/exams/cgoa-and-capa.md`)

This question bank contains 125 original questions (`Q-ARGO-001` through `Q-ARGO-125`): 60 questions covering all domains of the **Certified GitOps Associate (CGOA)** blueprint, 60 questions covering all domains of the **Certified Argo Project Associate (CAPA)** blueprint, and 5 hands-on tasks.

---

## Question Bank

### Q-ARGO-001 · CGOA D1 GitOps Principles · difficulty 1 · single

Which of the following is one of the four core OpenGitOps principles defined by the CNCF OpenGitOps working group?

- A) Declarative systems must use imperative scripts for execution.
- B) The desired state of a system must be expressed declaratively and version-controlled.
- C) Software deployments must be executed via manual push scripts from developer laptops.
- D) Cluster state changes must bypass version control when urgent patches are required.

<details><summary>Answer</summary>

**B.** The OpenGitOps specification explicitly mandates that the desired state of a system must be declared and stored in a version control system that guarantees immutability, version history, and auditability.

- Why not A: OpenGitOps requires declarative specifications, forbidding procedural imperative scripts.
- Why not C: GitOps enforces pull-based synchronization from central version control, prohibiting manual push deployments from developer workstations.
- Why not D: Bypassing version control violates the foundational auditability and traceability axioms of GitOps.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-002 · CGOA D1 GitOps Principles · difficulty 2 · scenario

An enterprise engineering team currently deploys container images to Kubernetes clusters by running `helm upgrade` inside Jenkins CI pipelines directly against cluster API servers. Leadership decides to migrate to GitOps. What is the fundamental architectural shift in deployment flow?

- A) CI pipelines push manifests directly to Kubernetes API servers via webhook triggers.
- B) Developers commit desired state changes to Git, and an in-cluster pull agent reconciles live cluster state against Git.
- C) Kubernetes API servers poll developer workstations for local code updates every 30 seconds.
- D) Container registries automatically execute kubectl apply commands whenever an image is pushed.

<details><summary>Answer</summary>

**B.** GitOps replaces external push-based CI mechanisms with an in-cluster pull agent (such as Argo CD or Flux) that continuously watches the Git desired state repository and pulls changes into the cluster.

- Why not A: Pushing from CI pipelines to the cluster API server is a push-based deployment model, not GitOps pull.
- Why not C: Kubernetes does not poll developer workstations; version control servers store the declarative truth.
- Why not D: Container registries store container images, not declarative infrastructure manifests.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#2-push-vs-pull-cicd-architecture), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-003 · CGOA D1 GitOps Principles · difficulty 2 · multi

Which of the following guarantees are provided by adhering to OpenGitOps principles? (Select all that apply)

- A) Complete audit trail of who modified configuration and when.
- B) Automated instant rollback capabilities via Git revert commits.
- C) Elimination of all possible application runtime bugs.
- D) Prevention of unauthorized direct `kubectl` cluster modifications when self-heal is enabled.

<details><summary>Answer</summary>

**A, B, D.** Version control provides immutable audit logs (A) and instant rollback via git revert (B). When self-healing is active, Argo CD overwrites unauthorized manual `kubectl` edits, preserving desired state (D).

- Why not C: GitOps ensures configuration and desired state consistency, but cannot eliminate application bugs inside container code.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-004 · CGOA D1 GitOps Principles · difficulty 1 · single

What is the primary distinction between push-based CI/CD pipelines and pull-based GitOps?

- A) Push CI/CD requires credentials stored outside the cluster, whereas pull GitOps requires cluster credentials stored in CI runners.
- B) Push CI/CD initiates deployment from outside the cluster, while pull GitOps runs an authorized agent inside the cluster pulling updates.
- C) Push CI/CD cannot deploy Helm charts, whereas pull GitOps exclusively supports plain YAML.
- D) Push CI/CD is fully declarative, while pull GitOps is entirely imperative.

<details><summary>Answer</summary>

**B.** In push CI/CD, external CI servers hold cluster admin credentials and push updates into the cluster. In pull GitOps, an internal cluster agent pulls updates from Git, keeping cluster access credentials hermetically inside the cluster boundary.

- Why not A: Push CI holds cluster credentials in external CI runners, whereas pull GitOps stores git credentials inside the cluster secret store.
- Why not C: Both push and pull systems support Helm charts and plain YAML.
- Why not D: GitOps is declarative, whereas push CI can be either imperative or declarative.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#2-push-vs-pull-cicd-architecture), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-005 · CGOA D1 GitOps Principles · difficulty 2 · scenario

An operator observes that whenever an administrator manually edits a Deployment replica count in the cluster using `kubectl scale`, Argo CD automatically reverts the replicas back to the count specified in Git within three minutes. Which OpenGitOps principle is demonstrated here?

- A) Automated version promotion
- B) Continuous reconciliation and drift correction
- C) Ephemeral container scheduling
- D) Immutable infrastructure provisioning

<details><summary>Answer</summary>

**B.** Continuous reconciliation is the core OpenGitOps principle stating that software agents must continuously monitor live system state and automatically correct any drift from the declared desired state.

- Why not A: Version promotion involves moving tags or commits across environment branches, not drift correction.
- Why not C: Ephemeral containers refer to debugging sidecars in Kubernetes pods.
- Why not D: Immutable infrastructure involves replacing servers rather than mutating them in place.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#4-internal-mechanics-and-control-loop-pseudocode), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-006 · CGOA D1 GitOps Principles · difficulty 1 · single

Which organization maintains the official OpenGitOps specification and principles?

- A) Cloud Native Computing Foundation (CNCF)
- B) Linux Foundation Enterprise Networking
- C) Apache Software Foundation
- D) Open Source Initiative (OSI)

<details><summary>Answer</summary>

**A.** OpenGitOps is an official CNCF sandbox and incubation project focused on defining standardized GitOps principles.

- Why not B, C, D: These organizations do not host the OpenGitOps project.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-007 · CGOA D1 GitOps Principles · difficulty 2 · multi

Which of the following scenarios represent anti-patterns in GitOps architectures? (Select all that apply)

- A) Storing unencrypted database passwords in plain text in a public Git repository.
- B) Using an automated CI pipeline to update image tags in Git manifests.
- C) Running imperative `kubectl delete pod` commands to troubleshoot live production issues temporarily.
- D) Utilizing a pull-based controller to synchronize Kubernetes CRDs from Git.

<details><summary>Answer</summary>

**A, C.** Storing plaintext secrets in Git violates security fundamentals (A). Executing imperative manual commands directly in production bypasses Git auditability and risks permanent drift if self-heal is disabled (C).

- Why not B: Automated CI image tag updates are standard GitOps automation practices.
- Why not D: Synchronizing CRDs via pull-based controllers is a standard GitOps pattern.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#6-production-failure-modes-and-gotchas), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-008 · CGOA D1 GitOps Principles · difficulty 1 · single

What is the primary benefit of treating infrastructure and application configuration as immutable version-controlled artifacts?

- A) Eliminates the need for container registries.
- B) Enables reproducible environments and deterministic rollbacks.
- C) Speeds up Linux kernel compilation times.
- D) Removes the requirement for Kubernetes RBAC enforcement.

<details><summary>Answer</summary>

**B.** Version-controlled immutable artifacts ensure that any historical environment state can be precisely reproduced and rolled back instantly.

- Why not A: Container registries remain necessary for storing OCI container image layers.
- Why not C: Kernel compilation is unrelated to declarative application configurations.
- Why not D: RBAC remains essential for cluster security regardless of GitOps.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-009 · CGOA D1 GitOps Principles · difficulty 2 · scenario

When designing a GitOps workflow for a multi-tenant enterprise cluster, security auditors require that no cluster credentials ever leave the Kubernetes control plane boundary. Which architectural pattern satisfies this requirement?

- A) Push-based GitHub Actions workflow using cluster admin kubeconfig secrets.
- B) Pull-based Argo CD agent operating inside the cluster using internal API tokens and read-only repository access.
- C) Developer laptops executing `helm install` via VPN tunnels.
- D) Unauthenticated HTTP webhooks pushing configuration payloads.

<details><summary>Answer</summary>

**B.** A pull-based in-cluster agent (Argo CD) operates entirely within the cluster boundary, fetching configuration from Git without exposing cluster credentials to external CI runners.

- Why not A: GitHub Actions holding kubeconfig secrets represents an external push architecture with credential exposure risks.
- Why not C, D: Developer VPN installs and unauthenticated webhooks violate security compliance standards.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#2-push-vs-pull-cicd-architecture), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-010 · CGOA D1 GitOps Principles · difficulty 1 · single

According to OpenGitOps axioms, what happens to the state of software systems if the declarative repository becomes unavailable or corrupted?

- A) All running pods terminate immediately.
- B) The system continues running its last successfully synchronized state until connectivity or repository integrity is restored.
- C) Kubernetes automatically deletes all custom resources.
- D) The cluster reverts to factory default settings.

<details><summary>Answer</summary>

**B.** Because GitOps relies on pull reconciliation, temporary repository unavailability prevents new updates but leaves existing successfully reconciled live workloads running unaffected.

- Why not A, C, D: Pull agents do not destroy workloads when repositories are temporarily unreachable.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#6-production-failure-modes-and-gotchas), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-011 · CGOA D2 GitOps Terminology · difficulty 1 · single

What does the term "Desired State" refer to in GitOps terminology?

- A) The live memory consumption of Kubernetes worker nodes.
- B) The declarative configuration stored in version control representing how the system should be configured.
- C) The CPU throttle limits defined by container runtimes.
- D) The network packet drop rate reported by CNI plugins.

<details><summary>Answer</summary>

**B.** Desired state refers to the declarative YAML, JSON, or Helm manifests stored in Git that define what resources must exist in the target cluster.

- Why not A, C, D: These represent live runtime metrics and hardware telemetry, not declarative desired state.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#4-internal-mechanics-and-control-loop-pseudocode), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-012 · CGOA D2 GitOps Terminology · difficulty 2 · scenario

An engineer runs `argocd app diff my-app` and notices differences listed between Git and the cluster. What term best describes this condition?

- A) Network Partition
- B) Configuration Drift
- C) Kernel Panic
- D) Pod Eviction

<details><summary>Answer</summary>

**B.** Configuration drift occurs when the live state of cluster resources diverges from the version-controlled desired state stored in Git.

- Why not A: Network partitions refer to network link failures between nodes.
- Why not C: Kernel panic is an operating system crash.
- Why not D: Pod eviction occurs under resource pressure.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#normalization-and-ignoredifferences), https://argo-cd.readthedocs.io/en/stable/user-guide/diffing/

</details>

### Q-ARGO-013 · CGOA D2 GitOps Terminology · difficulty 1 · single

What is the function of an Argo CD "Application" Custom Resource?

- A) It compiles container source code into binary executables.
- B) It binds a Git manifest source repository and path to a target Kubernetes cluster and namespace.
- C) It provisions physical cloud provider virtual machines.
- D) It generates TLS certificates for Ingress controllers.

<details><summary>Answer</summary>

**B.** An Argo CD `Application` CRD acts as the primary deployment unit linking a source repository revision to a target Kubernetes destination.

- Why not A: Compilation is handled by CI tools (e.g., GitLab CI), not Argo CD.
- Why not C: Infrastructure provisioning is typically handled by Terraform or Crossplane.
- Why not D: TLS certs are managed by cert-manager.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#3-custom-resource-definitions-crds), https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/

</details>

### Q-ARGO-014 · CGOA D2 GitOps Terminology · difficulty 2 · multi

Which of the following components are part of the core Argo CD control plane architecture? (Select all that apply)

- A) API Server (`argocd-server`)
- B) Application Controller (`argocd-application-controller`)
- C) Repository Server (`argocd-repo-server`)
- D) Linux Kernel Scheduler (`ksoftirqd`)

<details><summary>Answer</summary>

**A, B, C.** Argo CD consists of the API server for UI/CLI requests (A), application controller for reconciliation (B), and repo-server for cloning repos and rendering manifests (C).

- Why not D: `ksoftirqd` is a Linux kernel thread, not an Argo CD component.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#1-introduction-and-core-architectural-components), https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/

</details>

### Q-ARGO-015 · CGOA D2 GitOps Terminology · difficulty 1 · single

What is an Argo CD `AppProject` used for?

- A) Grouping container image registries for vulnerability scanning.
- B) Enforcing multi-tenancy boundaries, source repository allowlists, and destination namespace restrictions.
- C) Storing database encryption keys.
- D) Configuring Kubernetes CNI network policies.

<details><summary>Answer</summary>

**B.** `AppProject` provides multi-tenancy isolation by restricting which Git repositories, destination clusters, namespaces, and Kubernetes resource kinds an Application can deploy.

- Why not A: Vulnerability scanning is handled by container security tools.
- Why not C: Encryption keys are managed by Secret stores (SOPS, External Secrets).
- Why not D: Network policies are managed by CNI plugins.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#1-multi-tenancy-foundations-with-appprojects), https://argo-cd.readthedocs.io/en/stable/user-guide/projects/

</details>

### Q-ARGO-016 · CGOA D2 GitOps Terminology · difficulty 2 · scenario

An operator needs to deploy an application across 50 distinct customer clusters simultaneously without writing 50 separate `Application` manifests. Which Argo CD resource CRD should be used?

- A) AppProject
- B) ApplicationSet
- C) AnalysisTemplate
- D) ConfigMap

<details><summary>Answer</summary>

**B.** `ApplicationSet` uses generators (such as Cluster or List generators) to automate the generation and management of multiple `Application` resources from a single template.

- Why not A: AppProject handles multi-tenancy boundaries, not multi-cluster application generation.
- Why not C: AnalysisTemplate is an Argo Rollouts resource for metric analysis.
- Why not D: ConfigMap stores key-value configuration data.
- Ref: [modules/06-applicationsets-and-generators.md](../modules/06-applicationsets-and-generators.md#2-deep-dive-into-applicationset-generators), https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/

</details>

### Q-ARGO-017 · CGOA D2 GitOps Terminology · difficulty 1 · single

What purpose do "Sync Waves" serve in Argo CD?

- A) They schedule network packet routing priorities across service meshes.
- B) They sequence the creation and updating of Kubernetes resources during synchronization based on integer annotations.
- C) They control CPU frequency scaling on worker nodes.
- D) They dictate the order of container image builds in CI pipelines.

<details><summary>Answer</summary>

**B.** Sync waves (`argocd.argoproj.io/sync-wave`) allow operators to assign integer values to manifests ensuring foundational resources (like CRDs or Namespaces) deploy before dependent workloads.

- Why not A, C, D: Sync waves govern manifest deployment sequencing within Argo CD sync operations.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#sync-waves-and-phases), https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/

</details>

### Q-ARGO-018 · CGOA D2 GitOps Terminology · difficulty 2 · multi

Which lifecycle hook phases are natively supported by Argo CD during a synchronization operation? (Select all that apply)

- A) PreSync
- B) Sync
- C) PostSync
- D) SyncFail

<details><summary>Answer</summary>

**A, B, C, D.** Argo CD supports PreSync, Sync, PostSync, SyncFail, and PostDelete lifecycle hooks for executing custom jobs around deployment phases.

- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#2-deep-dive-into-sync-mechanics-and-features), https://argo-cd.readthedocs.io/en/stable/user-guide/resource_hooks/

</details>

### Q-ARGO-019 · CGOA D3 GitOps Patterns · difficulty 2 · scenario

An engineering organization manages 20 microservices across development, staging, and production environments. To prevent developers from accidentally deploying staging configurations to production clusters, which GitOps architectural pattern should be implemented?

- A) Storing all environments in a single root directory with random file naming.
- B) Folder-per-environment repository structure combined with AppProjects enforcing strict destination namespace boundaries.
- C) Disabling Argo CD authentication completely to allow unrestricted deployments.
- D) Running all microservices in the default Kubernetes namespace.

<details><summary>Answer</summary>

**B.** A folder-per-environment repository topology combined with AppProjects restricting destination clusters and namespaces ensures strict separation of concerns and security boundaries.

- Why not A, C, D: Single root directories, disabled auth, and default namespace deployments violate enterprise security and isolation standards.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#the-folder-per-environment-monorepo-or-polyrepo-pattern), https://argo-cd.readthedocs.io/en/stable/user-guide/best_practices/

</details>

### Q-ARGO-020 · CGOA D3 GitOps Patterns · difficulty 1 · single

What is the "App-of-Apps" pattern in Argo CD?

- A) An application that installs other applications by managing a master set of Argo CD `Application` CRDs in Git.
- B) A script that deletes all Kubernetes namespaces when system memory is exhausted.
- C) A method for running mobile phone applications inside Kubernetes pods.
- D) A cluster autoscaling algorithm based on git commit frequency.

<details><summary>Answer</summary>

**A.** The App-of-Apps pattern uses a root Argo CD `Application` whose source points to a directory of child `Application` manifests, enabling declarative bootstrap of entire platform fleets.

- Why not B, C, D: These definitions are unrelated to the Argo CD App-of-Apps deployment pattern.
- Ref: [modules/05-drift-reconciliation-and-app-of-apps.md](../modules/05-drift-reconciliation-and-app-of-apps.md#app-of-apps-pattern), https://argo-cd.readthedocs.io/en/stable/operator-manual/cluster-bootstrapping/

</details>

### Q-ARGO-021 · CGOA D3 GitOps Patterns · difficulty 2 · multi

When implementing secret management in GitOps, which patterns are considered secure and compliant? (Select all that apply)

- A) Committing plaintext database passwords directly into public GitHub repositories.
- B) Utilizing Mozilla SOPS to encrypt secret YAML files stored in Git, decrypting them via in-cluster CMP plugins or operators.
- C) Using External Secrets Operator (ESO) to sync secrets from HashiCorp Vault or AWS Secrets Manager into Kubernetes Secret objects.
- D) Storing base64-encoded Kubernetes secrets directly in Git repositories.

<details><summary>Answer</summary>

**B, C.** Mozilla SOPS (B) and External Secrets Operator (C) ensure that sensitive credentials are never stored in plaintext in Git.

- Why not A, D: Plaintext passwords and base64-encoded strings (which are trivially decoded) stored in Git represent severe security vulnerabilities.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#4-gitops-secrets-management-sops-and-external-secrets-operator), https://argo-cd.readthedocs.io/en/stable/operator-manual/secret-management/

</details>

### Q-ARGO-022 · CGOA D3 GitOps Patterns · difficulty 2 · scenario

An Argo CD application managing an autoscaling Deployment experiences perpetual `OutOfSync` status because the Horizontal Pod Autoscaler (HPA) constantly modifies the replica count in the cluster. How should this conflict be resolved?

- A) Delete the HPA controller from the cluster permanently.
- B) Add an `ignoreDifferences` entry targeting `/spec/replicas` on the Deployment in the Argo CD Application spec.
- C) Disable Argo CD synchronization across the entire cluster.
- D) Manually execute `kubectl scale` every 5 minutes.

<details><summary>Answer</summary>

**B.** `ignoreDifferences` instructs Argo CD to ignore specific JSON path fields (such as HPA-managed replicas) during diffing and reconciliation.

- Why not A: Deleting HPA breaks autoscaling functionality.
- Why not C, D: Disabling sync or manual scaling defeats the purpose of GitOps automation.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#normalization-and-ignoredifferences), https://argo-cd.readthedocs.io/en/stable/user-guide/diffing/

</details>

### Q-ARGO-023 · CGOA D3 GitOps Patterns · difficulty 1 · single

What is the function of the `resources-finalizer.argocd.argoproj.io` finalizer on an Argo CD Application resource?

- A) It prevents the Kubernetes API server from deleting worker nodes.
- B) It ensures that when an Argo CD Application is deleted, all managed child resources deployed in the cluster are also automatically deleted (cascading deletion).
- C) It prevents users from logging into the Argo CD user interface.
- D) It automatically compresses application log files.

<details><summary>Answer</summary>

**B.** The Argo CD finalizer enables cascading deletion, ensuring that deleting an `Application` CRD automatically cleans up all Kubernetes resources managed by that application.

- Why not A, C, D: The finalizer governs cascading cleanup of managed application resources.
- Ref: [modules/05-drift-reconciliation-and-app-of-apps.md](../modules/05-drift-reconciliation-and-app-of-apps.md#finalizers-and-cascading-deletion), https://argo-cd.readthedocs.io/en/stable/user-guide/app_deletion/

</details>

### Q-ARGO-024 · CGOA D3 GitOps Patterns · difficulty 2 · multi

Which synchronization options can be configured in an Argo CD Application sync policy? (Select all that apply)

- A) `Prune` (delete resources no longer in Git)
- B) `SelfHeal` (automatically apply corrections upon live drift)
- C) `CreateNamespace` (automatically create destination namespace if missing)
- D) `AutoFormatHardDrive` (format node storage on sync failure)

<details><summary>Answer</summary>

**A, B, C.** Argo CD supports Prune (A), SelfHeal (B), and CreateNamespace (C) sync options.

- Why not D: AutoFormatHardDrive is fictitious and destructive.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#2-deep-dive-into-sync-mechanics-and-features), https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/

</details>

### Q-ARGO-025 · CGOA D4 Related Practices · difficulty 1 · single

In a secure GitOps pipeline, what role does a CI (Continuous Integration) system play relative to Argo CD?

- A) The CI system deploys workloads directly to production clusters using admin kubeconfigs.
- B) The CI system builds container images, runs tests, pushes images to a registry, and updates image tags in the GitOps configuration repository.
- C) The CI system replaces the Argo CD repo-server entirely.
- D) The CI system acts as an OIDC identity provider for Dex.

<details><summary>Answer</summary>

**B.** In standard GitOps separation of concerns, CI handles building, testing, and pushing images while updating manifest tags in Git, leaving deployment execution to Argo CD.

- Why not A: Direct CI deployments to production bypass GitOps pull principles.
- Why not C, D: CI does not replace repo-servers or act as OIDC providers.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#6-cross-references--upstream-integration), https://argo-cd.readthedocs.io/en/stable/user-guide/ci_automation/

</details>

### Q-ARGO-026 · CGOA D4 Related Practices · difficulty 2 · scenario

An enterprise security team mandates that all Kubernetes manifests deployed via GitOps must be validated against compliance and security policies (e.g., forbidding privileged containers) before Argo CD applies them. Where in the GitOps workflow should this policy check execute?

- A) Inside the Kubernetes kube-proxy daemonset.
- B) In the CI pipeline or as an Argo CD PreSync validation hook / server-side admission controller (OPA Gatekeeper / Kyverno).
- C) Directly inside developer web browsers via JavaScript.
- D) Inside the Argo CD Redis cache instance.

<details><summary>Answer</summary>

**B.** Policy enforcement should occur during CI manifest generation, via admission controllers (OPA Gatekeeper / Kyverno) in the cluster, or via Argo CD validation hooks before workloads launch.

- Why not A, C, D: kube-proxy, browser JS, and Redis do not perform policy-as-code validation checks.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#7-cross-references--policy-as-code-integration), https://argo-cd.readthedocs.io/en/stable/operator-manual/security/

</details>

### Q-ARGO-027 · CGOA D4 Related Practices · difficulty 1 · single

What is the primary purpose of container image update automation tools such as "Argo CD Image Updater"?

- A) To automatically compile Linux kernel modules.
- B) To monitor container registries for new image tags and automatically commit updates to Git manifest repositories.
- C) To delete old pods when disk space runs low.
- D) To rotate TLS certificates in Ingress gateways.

<details><summary>Answer</summary>

**B.** Argo CD Image Updater monitors container registries and automatically updates image tags in Git repositories when new tagged releases become available.

- Why not A, C, D: Image Updater focuses strictly on registry tag monitoring and Git manifest updates.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#2-the-source-hydrator-and-gitops-promoter-patterns), https://argocd-image-updater.readthedocs.io/en/stable/

</details>

### Q-ARGO-028 · CGOA D4 Related Practices · difficulty 2 · multi

Which practices enhance supply-chain security in GitOps workflows? (Select all that apply)

- A) Cryptographically signing container images using Cosign and verifying signatures via admission controllers.
- B) Storing database credentials in plaintext comments inside Dockerfiles.
- C) Generating and verifying Software Bill of Materials (SBOM) for all deployed artifacts.
- D) Pinning git references to immutable commit SHAs or release tags rather than floating `HEAD` branches in production.

<details><summary>Answer</summary>

**A, C, D.** Container image signing (A), SBOM generation (C), and pinning immutable Git commit SHAs (D) are core supply-chain security best practices.

- Why not B: Plaintext credentials in Dockerfiles represent severe security flaws.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#4-gitops-secrets-management-sops-and-external-secrets-operator), https://argo-cd.readthedocs.io/en/stable/operator-manual/security/

</details>

### Q-ARGO-029 · CGOA D4 Related Practices · difficulty 2 · scenario

A financial institution requires a complete audit trail proving that every production change originated from an approved pull request merged by two staff engineers. How does GitOps satisfy this audit requirement?

- A) By deleting all git commit history daily to save disk space.
- B) By relying on immutable version control commit logs, pull request review records, and merge signatures.
- C) By allowing any developer to execute unauthenticated cluster admin commands.
- D) By disabling logging across all Kubernetes API servers.

<details><summary>Answer</summary>

**B.** GitOps provides immutable audit trails through version control commit logs, pull request approvals, and cryptographic merge records.

- Why not A, C, D: Deleting history, unauthenticated commands, and disabled logs destroy auditability.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-030 · CGOA D5 Tooling · difficulty 1 · single

Which tool is the primary CNCF continuous delivery and GitOps engine designed specifically for Kubernetes?

- A) Apache Spark
- B) Argo CD
- C) Prometheus
- D) Fluent Bit

<details><summary>Answer</summary>

**B.** Argo CD is the leading CNCF continuous delivery and GitOps engine for Kubernetes.

- Why not A, C, D: Spark is for big data, Prometheus for metrics, Fluent Bit for logging.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#3-argo-cd-vs-flux-architecture-comparison), https://argo-cd.readthedocs.io/en/stable/getting_started/

</details>

### Q-ARGO-031 · CGOA D5 Tooling · difficulty 2 · scenario

An engineering team is evaluating GitOps tools and compares Argo CD with Flux. What is a key architectural differentiator of Argo CD?

- A) Argo CD provides a rich graphical user interface (Web UI) and command-line interface out of the box, whereas Flux relies primarily on Kubernetes custom controllers and CLI tooling without a native UI.
- B) Argo CD only supports plain YAML and cannot render Helm charts.
- C) Flux runs exclusively on bare-metal servers without Kubernetes.
- D) Argo CD does not support multi-cluster deployments.

<details><summary>Answer</summary>

**A.** Argo CD is distinguished by its comprehensive Web UI and CLI capabilities, whereas Flux is primarily controller-centric with `flux` CLI tooling.

- Why not B: Argo CD has native support for Helm, Kustomize, and CMP plugins.
- Why not C: Flux runs on Kubernetes.
- Why not D: Argo CD natively supports multi-cluster deployments via registered cluster contexts.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#3-argo-cd-vs-flux-architecture-comparison), https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/

</details>

### Q-ARGO-032 · CGOA D5 Tooling · difficulty 1 · single

What command-line utility is used to interact with Argo CD servers?

- A) `kubectl`
- B) `argocd`
- C) `terraform`
- D) `helm`

<details><summary>Answer</summary>

**B.** The `argocd` CLI is the dedicated command-line interface for managing Argo CD applications, projects, clusters, and admin settings.

- Why not A, C, D: These are general Kubernetes, IaC, and package management tools.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#1-introduction-and-core-architectural-components), https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd/

</details>

### Q-ARGO-033 · CGOA D5 Tooling · difficulty 2 · multi

Which manifest formatting engines and tools does Argo CD support natively out of the box? (Select all that apply)

- A) Plain Kubernetes YAML manifests
- B) Helm charts (`helm`)
- C) Kustomize (`kustomize`)
- D) Config Management Plugins (CMP) for custom rendering

<details><summary>Answer</summary>

**A, B, C, D.** Argo CD natively supports plain YAML (A), Helm charts (B), Kustomize (C), and extensible CMP plugins (D).

- Ref: [modules/03-applications-and-manifest-sources.md](../modules/03-applications-and-manifest-sources.md#2-deep-dive-into-supported-source-types), https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/

</details>

### Q-ARGO-034 · CGOA D5 Tooling · difficulty 2 · scenario

An organization uses a proprietary templating engine that outputs Kubernetes YAML. How can Argo CD be configured to render these proprietary files before deployment?

- A) By rewriting the engine in Go and recompiling the Kubernetes kernel.
- B) By configuring a Config Management Plugin (CMP) sidecar container in the `argocd-repo-server` pod.
- C) By converting all files into binary images.
- D) By disabling manifest rendering entirely.

<details><summary>Answer</summary>

**B.** Config Management Plugins (CMP) run as sidecar containers in the `argocd-repo-server`, allowing integration of arbitrary CLI rendering tools into Argo CD.

- Why not A, C, D: Kernel recompilation and binary conversions are incorrect; CMP sidecars provide custom rendering.
- Ref: [modules/03-applications-and-manifest-sources.md](../modules/03-applications-and-manifest-sources.md#config-management-plugins-cmps-and-sidecar-containers), https://argo-cd.readthedocs.io/en/stable/user-guide/config-management-plugins/

</details>

### Q-ARGO-035 · CAPA D1 Argo Workflows · difficulty 1 · single

What is Argo Workflows?

- A) A container-native workflow engine for orchestrating parallel jobs and Directed Acyclic Graphs (DAGs) on Kubernetes.
- B) A database indexing engine for PostgreSQL.
- C) A browser-based IDE for editing YAML files.
- D) A network load balancer for ingress traffic.

<details><summary>Answer</summary>

**A.** Argo Workflows is a container-native workflow engine designed to execute complex pipelines, steps, and DAGs as native Kubernetes pods.

- Why not B, C, D: Argo Workflows orchestrates containerized workflows and pipelines.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#1-argo-workflows-container-native-dags-and-step-based-pipelines), https://argo-workflows.readthedocs.io/en/latest/workflow-concepts/

</details>

### Q-ARGO-036 · CAPA D1 Argo Workflows · difficulty 2 · scenario

An automated data processing pipeline requires Step A to execute first, followed by Step B and Step C running in parallel, with Step D executing only after both B and C successfully finish. Which Argo Workflows construct defines this execution topology?

- A) Linear shell script
- B) Directed Acyclic Graph (DAG) or steps structure with dependencies
- C) Infinite while loop
- D) Stateless CronJob

<details><summary>Answer</summary>

**B.** DAGs and step templates in Argo Workflows explicitly model complex execution dependencies, parallel branching, and convergence points.

- Why not A, C, D: Shell scripts lack native container orchestration, while loops and CronJobs do not model complex DAG dependencies.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#formal-workflow-dag-definition), https://argo-workflows.readthedocs.io/en/latest/dag-and-steps-execution/

</details>

### Q-ARGO-037 · CAPA D1 Argo Workflows · difficulty 1 · single

How are individual steps or tasks executed in Argo Workflows?

- A) As dedicated individual Kubernetes Pods where each container executes a workflow step.
- B) As systemd services running on the master node.
- C) As raw SQL queries inside MySQL.
- D) As browser extensions.

<details><summary>Answer</summary>

**A.** Argo Workflows executes workflow steps as isolated Kubernetes Pods, leveraging container isolation and Kubernetes scheduling.

- Why not B, C, D: Steps execute as Kubernetes Pods.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#1-argo-workflows-container-native-dags-and-step-based-pipelines), https://argo-workflows.readthedocs.io/en/latest/workflow-concepts/

</details>

### Q-ARGO-038 · CAPA D1 Argo Workflows · difficulty 2 · multi

Which features are supported by Argo Workflows? (Select all that apply)

- A) Passing artifacts (files/data) between workflow steps using object storage (S3/GCS).
- B) Retrying failed steps with exponential backoff.
- C) Suspending workflows for manual human approval.
- D) Compiling Python code directly into Linux kernel space.

<details><summary>Answer</summary>

**A, B, C.** Argo Workflows supports artifact passing via S3/GCS (A), step retries with backoff (B), and manual suspension gates for human approval (C).

- Why not D: Workflows execute container pods, not kernel space code.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/fields/

</details>

### Q-ARGO-039 · CAPA D1 Argo Workflows · difficulty 2 · scenario

A machine learning training workflow generates a 50GB model weights file in Step 1 that must be consumed by Step 2. How does Argo Workflows handle data artifact passing between steps?

- A) By printing the binary weights into standard output text logs.
- B) By uploading the artifact from Step 1 to an artifact repository (such as S3 or MinIO) and downloading it into Step 2's container pod.
- C) By transmitting the file over unencrypted UDP broadcast.
- D) By storing the file in the etcd key-value store.

<details><summary>Answer</summary>

**B.** Argo Workflows integrates with artifact repositories (S3, MinIO, GCS) to persist and transfer large files between isolated step pods.

- Why not A, C, D: Binary files cannot be piped through logs, UDP broadcast, or etcd (which has strict size limits).
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/artifact-repository-ref/

</details>

### Q-ARGO-040 · CAPA D2 Argo CD · difficulty 1 · single

What is the role of the `argocd-repo-server` component in Argo CD architecture?

- A) It manages cluster networking and CNI routing rules.
- B) It clones Git repositories, fetches Helm charts, and generates live manifests for the application controller.
- C) It stores user passwords in plaintext.
- D) It executes container security scans.

<details><summary>Answer</summary>

**B.** The `argocd-repo-server` is a stateless microservice responsible for interacting with Git repositories, rendering Helm/Kustomize/CMP manifests, and returning YAML to the application controller.

- Why not A, C, D: Repo-server handles manifest generation and repository caching, not CNI, plaintext storage, or security scanners.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#1-introduction-and-core-architectural-components), https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/

</details>

### Q-ARGO-041 · CAPA D2 Argo CD · difficulty 2 · scenario

An administrator notices high CPU and memory utilization on the Argo CD `repo-server` pod when thousands of applications reconcile simultaneously. What architectural feature mitigates this load?

- A) Disabling the Kubernetes API server.
- B) Enabling the repo-server manifest cache (Redis-backed caching) and scaling repo-server replicas horizontally.
- C) Deleting all Git repository credentials.
- D) Reducing cluster worker node RAM.

<details><summary>Answer</summary>

**B.** Scaling `repo-server` replicas horizontally and utilizing Redis-backed manifest caching significantly reduces redundant Git cloning and manifest rendering overhead.

- Why not A, C, D: Disabling API servers, deleting credentials, or reducing RAM will break or destabilize the platform.
- Ref: [modules/10-operating-argocd-at-scale.md](../modules/10-operating-argocd-at-scale.md#2-repo-server-scaling-and-manifest-caching), https://argo-cd.readthedocs.io/en/stable/operator-manual/high_availability/

</details>

### Q-ARGO-042 · CAPA D2 Argo CD · difficulty 1 · single

What is the function of the Argo CD application controller's reconciliation loop?

- A) To periodically compare the desired state in Git with the live state in the target Kubernetes cluster and calculate sync status.
- B) To backup cluster databases onto magnetic tape.
- C) To generate SSL certificates for user browsers.
- D) To compile source code into container images.

<details><summary>Answer</summary>

**A.** The application controller runs a continuous reconciliation loop comparing Git desired state against live cluster state, determining whether applications are Synced or OutOfSync.

- Why not B, C, D: These tasks belong to backup systems, certificate managers, and CI pipelines.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#4-control-loop-internals-and-pseudocode), https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/

</details>

### Q-ARGO-043 · CAPA D2 Argo CD · difficulty 2 · multi

Which components are involved in Argo CD high-availability deployments? (Select all that apply)

- A) High-availability Redis cache cluster
- B) Multiple sharded or replicated application controllers
- C) Replicated API servers (`argocd-server`)
- D) Replicated repo-servers (`argocd-repo-server`)

<details><summary>Answer</summary>

**A, B, C, D.** Production HA Argo CD installations replicate API servers, repo-servers, application controllers (with sharding), and Redis instances.

- Ref: [modules/10-operating-argocd-at-scale.md](../modules/10-operating-argocd-at-scale.md#1-controller-sharding-and-load-distribution), https://argo-cd.readthedocs.io/en/stable/operator-manual/high_availability/

</details>

### Q-ARGO-044 · CAPA D2 Argo CD · difficulty 2 · scenario

An Argo CD installation manages 5,000 applications, causing the single default application-controller pod to suffer frequent OOM (Out Of Memory) crashes. What is the recommended remediation?

- A) Increase the pod memory limit to 500GB on a single pod.
- B) Configure application controller sharding (`ARGOCD_CONTROLLER_REPLICAS`) to distribute application reconciliation across multiple controller replicas.
- C) Delete 4,500 applications.
- D) Switch Argo CD to push mode.

<details><summary>Answer</summary>

**B.** Controller sharding distributes the workload of reconciling thousands of applications across multiple application-controller replicas.

- Why not A: Vertical scaling has physical limits and single-point-of-failure risks.
- Why not C, D: Deleting apps or switching to push mode is incorrect.
- Ref: [modules/10-operating-argocd-at-scale.md](../modules/10-operating-argocd-at-scale.md#sharding-architecture), https://argo-cd.readthedocs.io/en/stable/operator-manual/high_availability/

</details>

### Q-ARGO-045 · CAPA D3 Argo Rollouts · difficulty 1 · single

What is Argo Rollouts?

- A) A Kubernetes controller and set of CRDs providing progressive delivery features such as blue/green and canary deployments.
- B) A database migration tool for relational schemas.
- C) A log aggregation agent for Elasticsearch.
- D) A network packet analyzer.

<details><summary>Answer</summary>

**A.** Argo Rollouts is a Kubernetes progressive delivery controller providing advanced deployment strategies like canary analysis and blue/green switches.

- Why not B, C, D: Argo Rollouts manages progressive Kubernetes deployments.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#1-the-rollout-custom-resource-definition-crd), https://argoproj.github.io/argo-rollouts/features/canary/

</details>

### Q-ARGO-046 · CAPA D3 Argo Rollouts · difficulty 2 · scenario

During a canary rollout managed by Argo Rollouts, the automated analysis template queries Prometheus for HTTP 5xx error rates. If the error rate exceeds 1% during a canary step, what action does Argo Rollouts take?

- A) It automatically aborts the rollout and rolls back traffic to the stable version.
- B) It scales the cluster worker nodes to zero.
- C) It deletes the Prometheus database.
- D) It ignores the metric failure and promotes the canary to 100%.

<details><summary>Answer</summary>

**A.** When analysis fails criteria thresholds, Argo Rollouts automatically aborts the rollout, halting progression and rolling back to stable workloads.

- Why not B, C, D: Deleting nodes, databases, or ignoring failures violates progressive delivery safety protocols.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#2-analysistemplates-and-continuous-verification), https://argoproj.github.io/argo-rollouts/features/analysis/

</details>

### Q-ARGO-047 · CAPA D3 Argo Rollouts · difficulty 1 · single

Which Custom Resource replaces standard Kubernetes `Deployment` objects when using Argo Rollouts for advanced deployments?

- A) Application
- B) Rollout
- C) AppProject
- D) DaemonSet

<details><summary>Answer</summary>

**B.** The `Rollout` CRD (`argoproj.io/v1alpha1`) replaces standard `Deployment` objects, providing native canary and blue/green progressive delivery controls.

- Why not A, C, D: Application and AppProject are Argo CD resources; DaemonSet runs pods on all nodes.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#1-the-rollout-custom-resource-definition-crd), https://argoproj.github.io/argo-rollouts/features/canary/

</details>

### Q-ARGO-048 · CAPA D3 Argo Rollouts · difficulty 2 · multi

What metrics providers are natively supported by Argo Rollouts `AnalysisTemplate` objects? (Select all that apply)

- A) Prometheus / Thanos / VictoriaMetrics
- B) Web (HTTP JSON endpoints)
- C) Datadog / New Relic / CloudWatch
- D) Direct kernel memory inspection

<details><summary>Answer</summary>

**A, B, C.** Argo Rollouts analysis templates support Prometheus (A), Web HTTP APIs (B), and APM providers like Datadog and New Relic (C).

- Why not D: Kernel inspection is not a Rollouts analysis provider.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#2-analysistemplates-and-continuous-verification), https://argoproj.github.io/argo-rollouts/features/analysis/

</details>

### Q-ARGO-049 · CAPA D3 Argo Rollouts · difficulty 2 · scenario

An engineer configures a blue/green deployment strategy using Argo Rollouts. What happens when a new version is promoted?

- A) Pods are deleted randomly across nodes without traffic redirection.
- B) New preview (green) pods spin up alongside stable (blue) pods; once ready, traffic switches atomically to green, and blue pods scale down after a preview/scale-down delay.
- C) The cluster operating system reboots.
- D) All traffic is dropped for 10 minutes.

<details><summary>Answer</summary>

**B.** Blue/green rollouts spin up the new green version, verify health, atomically switch traffic router rules, and retain blue for rollback capability before scaling down.

- Why not A, C, D: Random deletion, reboots, and dropped traffic violate zero-downtime deployment principles.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#bluegreen-deployment-architecture), https://argoproj.github.io/argo-rollouts/features/bluegreen/

</details>

### Q-ARGO-050 · CAPA D4 Argo Events · difficulty 1 · single

What is Argo Events?

- A) An event-driven dependency manager for Kubernetes that connects event sources (webhooks, S3, PubSub) to triggers (Argo Workflows, serverless functions).
- B) A logging tool that prints kernel timestamps.
- C) A packet sniffing utility for CNI interfaces.
- D) A cluster autoscaler.

<details><summary>Answer</summary>

**A.** Argo Events is an event-driven automation framework for Kubernetes that triggers workflows and workloads in response to external events.

- Why not B, C, D: Argo Events coordinates event-driven triggers and dependencies.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#2-argo-events-event-driven-sensors-and-eventsources), https://argoproj.github.io/argo-events/concepts/event_source/

</details>

### Q-ARGO-051 · CAPA D4 Argo Events · difficulty 2 · scenario

An automated workflow needs to trigger whenever a new object is uploaded to an AWS S3 bucket. Which Argo Events custom resources collaborate to achieve this?

- A) Application and AppProject
- B) EventSource and Sensor
- C) Rollout and AnalysisTemplate
- D) Deployment and Service

<details><summary>Answer</summary>

**B.** `EventSource` captures incoming events from external providers (like S3), and `Sensor` evaluates event conditions to trigger downstream actions (like Argo Workflows).

- Why not A, C, D: These are Argo CD and Kubernetes workload resources.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#architecture-of-argo-events), https://argoproj.github.io/argo-events/concepts/sensor/

</details>

### Q-ARGO-052 · CAPA D4 Argo Events · difficulty 1 · single

In Argo Events terminology, what does an `EventSource` CRD define?

- A) The configuration for receiving events from external event brokers and services (e.g., GitHub, AWS S3, Webhooks, Kafka).
- B) The CPU architecture of worker nodes.
- C) The database connection string for Argo CD.
- D) The TLS cipher suites for Ingress controllers.

<details><summary>Answer</summary>

**A.** `EventSource` defines how Argo Events connects to and consumes events from external event providers and message queues.

- Why not B, C, D: EventSource configures event source ingestion listeners.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#2-argo-events-event-driven-sensors-and-eventsources), https://argoproj.github.io/argo-events/concepts/event_source/

</details>

### Q-ARGO-053 · CAPA D4 Argo Events · difficulty 2 · multi

Which event sources are natively supported by Argo Events `EventSource` definitions? (Select all that apply)

- A) Webhooks (GitHub, GitLab, Bitbucket)
- B) AWS S3 / MinIO object storage
- C) Apache Kafka / NATS / RabbitMQ messaging systems
- D) Direct physical mouse clicks on server bezels

<details><summary>Answer</summary>

**A, B, C.** Argo Events supports webhooks (A), object storage (B), and message brokers like Kafka and NATS (C).

- Why not D: Physical mouse clicks cannot be captured by Kubernetes cluster controllers.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#architecture-of-argo-events), https://argoproj.github.io/argo-events/eventsources/services/

</details>

### Q-ARGO-054 · Hands-on Task · difficulty 3 · hands-on

**Hands-On Task 1: Declarative Sync Wave Ordering Verification** Verify that the hermetic Argo CD sync sorter orders PreSync wave `-1` resources before Sync wave `0` application workloads.

- Task Script Reference: `examples/ts/04-sync-waves-hooks-and-health.test.ts`
- Verification Steps:
  1. Inspect the `sortSyncWaveItems` fixture in the cited test with a PreSync wave `-1` CustomResourceDefinition, a PreSync wave `-1` migration Job, and a Sync wave `0` Deployment.
  2. Run the hermetic test: `node --import tsx --test examples/ts/04-sync-waves-hooks-and-health.test.ts`
  3. Treat the printed order `crd`, `migration`, `app` as the pass signal; no live Kubernetes cluster is required.

<details><summary>Answer</summary>

**A.** The test calls `sortSyncWaveItems` and asserts that the wave `-1` CustomResourceDefinition sorts first, the wave `-1` Job second, and the wave `0` Deployment last through the phase and wave tuple. It is a hermetic sorter check and does not claim live cluster synchronization or health status.

- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#sync-waves-and-phases), https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/

</details>

### Q-ARGO-055 · Hands-on Task · difficulty 3 · hands-on

**Hands-On Task 2: Negative Sync Wave Ordering Validation** Validate that resources assigned a negative sync wave sort before application workloads in wave `0`.

- Task Script Reference: `examples/ts/04-sync-waves-hooks-and-health.test.ts`
- Verification Steps:
  1. Review the PreSync wave `-1` items and Sync wave `0` item in the cited test fixture.
  2. Run: `node --import tsx --test examples/ts/04-sync-waves-hooks-and-health.test.ts`
  3. Confirm the asserted sorted order is CustomResourceDefinition, migration Job, then Deployment.

<details><summary>Answer</summary>

**A.** The assertions verify the sorted array positions: PreSync wave `-1` CRD at index 0, PreSync wave `-1` Job at index 1, and Sync wave `0` Deployment at index 2. The test checks deterministic sorter output, not live execution timestamps from a cluster.

- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#sync-waves-and-phases), https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/

</details>

### Q-ARGO-056 · Hands-on Task · difficulty 3 · hands-on

**Hands-On Task 3: ApplicationSet Matrix Generator Verification** Verify that the ApplicationSet matrix generator model computes the Cartesian product of two cluster generators and two region generators.

- Task Script Reference: `examples/ts/06-applicationsets-and-generators.test.ts`
- Verification Steps:
  1. Inspect the `evaluateMatrixGenerator` fixture with clusters `cluster-a`, `cluster-b` and regions `us-east-1`, `eu-west-1`.
  2. Run the hermetic test: `node --import tsx --test examples/ts/06-applicationsets-and-generators.test.ts`
  3. Confirm the result length is 4 and the first generated pair is `cluster-a` with `us-east-1`.

<details><summary>Answer</summary>

**A.** The test calls `evaluateMatrixGenerator` and asserts a 2 x 2 Cartesian product of length 4 with first element `{ cluster: 'cluster-a', region: 'us-east-1' }`. It proves the matrix expansion helper, not live Application custom resource creation in a cluster.

- Ref: [modules/06-applicationsets-and-generators.md](../modules/06-applicationsets-and-generators.md#matrix-and-merge-generators), https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Generators-Matrix/

</details>

### Q-ARGO-057 · Hands-on Task · difficulty 3 · hands-on

**Hands-On Task 4: AppProject Boundary Authorization Audit** Audit the AppProject boundary predicate so `team-a` can deploy only from its allowed source repository pattern to its allowed destination namespace, while a forbidden repository is rejected.

- Task Script Reference: `examples/ts/07-multi-tenancy-rbac-and-secrets.test.ts`
- Verification Steps:
  1. Inspect the `team-a` AppProject fixture with source pattern `https://github.com/org/team-a-*` and namespace pattern `team-a-*`.
  2. Run the hermetic test: `node --import tsx --test examples/ts/07-multi-tenancy-rbac-and-secrets.test.ts`
  3. Confirm `validateAppProjectAccess` returns `true` for the allowed repository and `false` for `forbidden-repo`.

<details><summary>Answer</summary>

**A.** The test calls `validateAppProjectAccess` and asserts `true` for `https://github.com/org/team-a-repo` targeting `team-a-dev`, then `false` for `https://github.com/org/forbidden-repo`. It proves the pure AppProject source and destination predicate; it does not issue live developer tokens or exercise HTTP 403 responses.

- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#pseudocode-appproject-validation-algorithm), https://argo-cd.readthedocs.io/en/stable/operator-manual/rbac/

</details>

### Q-ARGO-058 · Hands-on Task · difficulty 3 · hands-on

**Hands-On Task 5: Argo Rollouts Step Evaluation Verification** Verify that the hermetic canary step evaluator aborts a failed analysis to weight 0 and promotes a successful 100 percent step.

- Task Script Reference: `examples/ts/09-progressive-delivery-argo-rollouts.test.ts`
- Verification Steps:
  1. Inspect the `evaluateRolloutStep` assertions for successful 10-to-20, failed 20-to-40, and successful 90-to-100 transitions.
  2. Run the hermetic test: `node --import tsx --test examples/ts/09-progressive-delivery-argo-rollouts.test.ts`
  3. Confirm the statuses `Progressing`, `Aborted`, and `Promoted` with weights 20, 0, and 100.

<details><summary>Answer</summary>

**A.** The test asserts `evaluateRolloutStep(10, 20, 'Successful')` returns weight 20 and `Progressing`, `evaluateRolloutStep(20, 40, 'Failed')` returns weight 0 and `Aborted`, and `evaluateRolloutStep(90, 100, 'Successful')` returns weight 100 and `Promoted`. It proves the pure step-transition helper, not live Rollout controller status or traffic reversion.

- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#pseudocode-canary-step-evaluation-algorithm), https://argoproj.github.io/argo-rollouts/features/analysis/

</details>

### Q-ARGO-059 · CGOA D1 GitOps Principles · difficulty 2 · multi

Which core tenets distinguish GitOps from traditional configuration management tools like Ansible or Chef? (Select all that apply)

- A) Continuous automated reconciliation loop running inside the target cluster.
- B) Version control serving as the single source of truth for all system state.
- C) Imperative shell scripts executing ad-hoc SSH commands against remote servers.
- D) Cryptographic audit trails linking every change to git commits and pull requests.

<details><summary>Answer</summary>

**A, B, D.** GitOps relies on continuous in-cluster reconciliation (A), version control as single source of truth (B), and cryptographic PR audit trails (D).

- Why not C: Imperative SSH scripts represent traditional configuration management anti-patterns, not GitOps.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-060 · CAPA D2 Argo CD · difficulty 2 · scenario

An operator needs to prevent Argo CD from managing or reconciling custom resource definitions (CRDs) installed by third-party operators that frequently update internal annotations. How can this be achieved safely?

- A) Uninstall Kubernetes completely.
- B) Add the CRD API group and kind to `resource.exclusions` in the `argocd-cm` ConfigMap.
- C) Delete all Argo CD application controllers.
- D) Switch to unauthenticated HTTP mode.

<details><summary>Answer</summary>

**B.** `resource.exclusions` in `argocd-cm` instructs the Argo CD controller to ignore specified resource kinds or API groups entirely.

- Why not A, C, D: Uninstalling Kubernetes, deleting controllers, or disabling auth disrupts platform operations.
- Ref: [modules/10-operating-argocd-at-scale.md](../modules/10-operating-argocd-at-scale.md#8-production-failure-modes--gotchas), https://argo-cd.readthedocs.io/en/stable/operator-manual/declarative-setup/

</details>

### Q-ARGO-061 · CGOA D3 GitOps Patterns · difficulty 2 · scenario

When structuring a monorepo for multiple microservices across staging and production environments, why is a folder-per-environment structure preferred over a branch-per-environment structure?

- A) Folder-per-environment allows atomic cross-service promotions via pull requests and avoids complex git merge conflict overhead across diverging long-lived branches.
- B) Branch-per-environment is required by Kubernetes API servers.
- C) Folder-per-environment prevents container images from being built.
- D) Branch-per-environment consumes zero disk space.

<details><summary>Answer</summary>

**A.** Folder-per-environment structures enable transparent diffing, atomic pull requests across environments, and avoid the notorious merge conflict hell of branch-per-environment models.

- Why not B, C, D: Kubernetes does not mandate branch models, and branches consume git storage.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#the-branch-per-environment-anti-pattern), https://argo-cd.readthedocs.io/en/stable/user-guide/best_practices/

</details>

### Q-ARGO-062 · CAPA D1 Argo Workflows · difficulty 2 · scenario

An Argo Workflow step fails due to a transient network timeout when calling an external API. How can the workflow be configured to automatically retry the failed step up to 3 times with exponential backoff?

- A) By restarting the entire Kubernetes cluster.
- B) By configuring `retryStrategy` with `limit: 3` and `backoff: { duration: "10s", factor: 2 }` on the workflow template step.
- C) By setting pod CPU requests to zero.
- D) By disabling workflow persistence.

<details><summary>Answer</summary>

**B.** Argo Workflows supports native `retryStrategy` configurations with backoff factors and limits for resilient task execution.

- Why not A, C, D: Cluster restarts and zero CPU requests do not solve transient step retries.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/retries/

</details>

### Q-ARGO-063 · CAPA D3 Argo Rollouts · difficulty 2 · scenario

An engineer wants to route 10% of production traffic to a canary Argo Rollout pod using an existing Istio ServiceMesh VirtualService. How does Argo Rollouts integrate with Istio for traffic splitting?

- A) By manually editing Istio YAML files every 5 minutes.
- B) By configuring the Rollout `strategy.canary.trafficRouting.istio` section referencing virtualServices and destinationRules.
- C) By deleting the Istio control plane.
- D) By routing all traffic through local host files.

<details><summary>Answer</summary>

**B.** Argo Rollouts integrates directly with traffic routers (Istio, Gateway API, NGINX, ALB) via declarative traffic routing plugin stanzas in the Rollout spec.

- Why not A, C, D: Manual edits, deleting control planes, and host files bypass declarative progressive delivery controller automation.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#canary-deployment-steps-and-traffic-shifting), https://argoproj.github.io/argo-rollouts/features/traffic-management/istio/

</details>

### Q-ARGO-064 · CGOA D2 GitOps Terminology · difficulty 1 · single

What is the function of an Argo CD "Webhook"?

- A) To allow external Git hosting providers (GitHub, GitLab, Bitbucket) to notify Argo CD instantly when code changes are pushed, triggering immediate reconciliation.
- B) To capture audio recordings of server rooms.
- C) To connect printer peripherals to Kubernetes worker nodes.
- D) To compile container source code.

<details><summary>Answer</summary>

**A.** Webhooks notify Argo CD of Git push events instantly, bypassing polling intervals for immediate reconciliation.

- Why not B, C, D: Webhooks handle event notifications from Git providers.
- Ref: [modules/05-drift-reconciliation-and-app-of-apps.md](../modules/05-drift-reconciliation-and-app-of-apps.md#polling-jitter-and-webhook-integration), https://argo-cd.readthedocs.io/en/stable/operator-manual/webhook/

</details>

### Q-ARGO-065 · CAPA D2 Argo CD · difficulty 2 · scenario

An Argo CD application encounters synchronization failure because a large custom resource manifest exceeds the maximum annotation size limit during client-side apply. What Argo CD sync option resolves this issue?

- A) `Replace=true`
- B) `ServerSideApply=true`
- C) `Prune=false`
- D) `SkipDryRunOnMissingResource=true`

<details><summary>Answer</summary>

**B.** Enabling `ServerSideApply=true` delegates manifest application to the Kubernetes API server, eliminating client-side annotation size constraints and managing field ownership cleanly.

- Why not A, C, D: Replace, Prune=false, and SkipDryRun do not address client-side annotation size limits.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#server-side-apply-ssa), https://argo-cd.readthedocs.io/en/stable/user-guide/sync-options/

</details>

### Q-ARGO-066 · CGOA D1 GitOps Principles · difficulty 1 · single

Which OpenGitOps principle requires software agents to obtain desired state from the repository without being triggered by an external push pipeline?

- A) Continuously Reconciled
- B) Pulled Automatically
- C) Versioned and Immutable
- D) Declarative

<details><summary>Answer</summary>

**B.** Pulled Automatically means agents pull desired state from the source of truth on their own schedule and apply it without an external deployment trigger.

- Why not A: Continuous reconciliation is the ongoing comparison and correction of live state against desired state after it is pulled.
- Why not C: Versioned and immutable describes how desired state is stored with complete history in version control.
- Why not D: Declarative describes expressing the desired end state rather than procedural execution steps.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#2-push-vs-pull-cicd-architecture), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-067 · CGOA D1 GitOps Principles · difficulty 2 · scenario

A team stores Kubernetes manifests in Git, but a Jenkins job runs `kubectl apply` against production on every merge. Which principle is directly violated because deployment is initiated by an external push pipeline?

- A) Declarative desired state
- B) Versioned and immutable desired state
- C) Pulled Automatically
- D) Single shared operator workstation

<details><summary>Answer</summary>

**C.** The manifests are declarative and versioned, but an external CI job pushes changes into the cluster, so no in-cluster agent pulls and applies desired state automatically.

- Why not A: The manifests still describe desired end state, so the declarative requirement is present.
- Why not B: Storing changes in version control satisfies the versioned and immutable requirement.
- Why not D: A shared workstation is an operational anti-pattern, not one of the four OpenGitOps principles.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#2-push-vs-pull-cicd-architecture), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-068 · CGOA D1 GitOps Principles · difficulty 2 · multi

Which properties belong to the Versioned and Immutable principle? (Select all that apply)

- A) Desired state is stored in version control with complete history and auditability.
- B) Each desired-state change is traceable to a commit or pull request.
- C) Agents continuously compare live state with desired state and correct drift.
- D) The version control system preserves an immutable record of past desired states.

<details><summary>Answer</summary>

**A, B, D.** Versioned and immutable means desired state lives in version control with complete history, traceability to commits and reviews, and immutable past revisions.

- Why not C: Continuous comparison and drift correction belongs to the Continuously Reconciled principle, not Versioned and Immutable.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-069 · CGOA D1 GitOps Principles · difficulty 2 · scenario

A developer uses `kubectl edit` to change a Service selector in production. Within minutes Argo CD restores the selector from Git. Which principle explains why the unauthorized live edit is reverted without a new commit?

- A) Manual change approval
- B) Imperative infrastructure scripting
- C) Continuous reconciliation
- D) Container image immutability

<details><summary>Answer</summary>

**C.** Continuous reconciliation is the agent loop that compares live state with the desired state in Git and corrects divergence automatically.

- Why not A: Manual approval gates may exist in a workflow, but they are not the OpenGitOps principle that drives automatic drift correction.
- Why not B: Imperative scripting is the opposite of declarative GitOps desired state.
- Why not D: Image immutability concerns artifacts; the Service selector drift is corrected by the reconciliation loop.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#4-internal-mechanics-and-control-loop-pseudocode), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-070 · CGOA D1 GitOps Principles · difficulty 3 · scenario

Two active clusters run pull agents pointed at the same Git repository. The repository becomes unreachable after the last successful sync. What is the expected GitOps behavior?

- A) Both agents delete all workloads because desired state is unreachable.
- B) Workloads remain at the last reconciled state and no new desired-state updates propagate until the repository is reachable.
- C) Agents switch to imperative local scripts until Git returns.
- D) Agents read desired state from another cluster etcd.

<details><summary>Answer</summary>

**B.** A temporary repository outage stops new desired-state updates, but running workloads keep the last successfully reconciled state; agents do not destroy workloads or invent local desired state.

- Why not A: Pull agents do not interpret unreachable Git as an instruction to delete every managed object.
- Why not C: Falling back to imperative local mutations breaks the declarative source of truth and auditability.
- Why not D: Git is the source of truth; another cluster etcd is not a GitOps desired-state repository.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#6-production-failure-modes-and-gotchas), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-071 · CGOA D1 GitOps Principles · difficulty 2 · single

Which statement best captures the Declarative principle in OpenGitOps?

- A) Operators write ordered shell scripts that describe each command needed to reach a target state.
- B) The desired end state of the system is described, and a controller determines the steps needed to reconcile toward it.
- C) All Kubernetes manifests must be stored in a single YAML file.
- D) Cluster state is frozen so no controller may change it.

<details><summary>Answer</summary>

**B.** Declarative systems describe the desired end state; controllers observe live state and choose the operations needed to converge toward that description.

- Why not A: Ordered command scripts are imperative procedures, not declarative desired state.
- Why not C: File count or layout is unrelated to the declarative principle.
- Why not D: GitOps expects controllers to reconcile live state toward desired state rather than freezing the cluster.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-072 · CGOA D1 GitOps Principles · difficulty 2 · multi

Which controls support a pull-based security boundary in a GitOps platform? (Select all that apply)

- A) CI runners build and test artifacts and open commits, but hold no production cluster write credentials.
- B) The in-cluster agent has read-only access to the desired-state repository and authenticated access to the target cluster.
- C) Developer laptops hold cluster-admin kubeconfigs for emergency hotfixes.
- D) Desired-state changes flow through pull requests with branch protection and review.

<details><summary>Answer</summary>

**A, B, D.** Pull-based GitOps keeps cluster write credentials inside the cluster boundary, limits the agent repository access to read-only, and uses reviewed pull requests for desired-state changes.

- Why not C: Distributing cluster-admin kubeconfigs to laptops expands the credential blast radius and bypasses GitOps review and auditability.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#2-push-vs-pull-cicd-architecture), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-073 · CGOA D2 GitOps Terminology · difficulty 1 · single

What do Argo CD's Synced and Healthy statuses measure?

- A) Both statuses compare the Git desired state with the live cluster state.
- B) Synced compares desired and live configuration, while Healthy evaluates whether the resources are operationally healthy and ready.
- C) Synced measures pod readiness, while Healthy measures the Git commit timestamp.
- D) They are synonyms and always have the same value.

<details><summary>Answer</summary>

**B.** Sync status is a diff between desired manifests and live objects; health status is the resource-level assessment of whether those objects are operating correctly.

- Why not A: Health is not a Git-to-live comparison; it evaluates resource conditions and custom health checks.
- Why not C: Pod readiness can feed health, but Synced does not measure readiness and Healthy does not measure Git timestamps.
- Why not D: An Application can be Synced but Degraded when live configuration matches Git while a workload is unhealthy.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#2-deep-dive-into-subsystems-and-data-flow), https://argo-cd.readthedocs.io/en/stable/operator-manual/health/

</details>

### Q-ARGO-074 · CGOA D2 GitOps Terminology · difficulty 2 · scenario

An Argo CD Application reports Sync Status `Synced` but Health Status `Degraded` after a sync. What does this combination indicate?

- A) Argo CD has not fetched the Git repository yet.
- B) The live objects match the desired manifests, but a workload health check is failing, such as a Deployment whose pods are crash looping.
- C) An HPA changed the spec replica count away from Git.
- D) The destination cluster API server is unreachable.

<details><summary>Answer</summary>

**B.** Synced means the applied manifests match desired state; Degraded means health assessment found a resource failing readiness or availability, even though its spec matches Git.

- Why not A: If Git had not been fetched, the Application would lack a compared desired state and would not report a normal Synced result.
- Why not C: Replica drift would make the Application OutOfSync rather than only Degraded.
- Why not D: An unreachable destination prevents live comparison and normally leaves comparison or health Unknown, not a healthy Synced proof.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#2-deep-dive-into-subsystems-and-data-flow), https://argo-cd.readthedocs.io/en/stable/operator-manual/health/

</details>

### Q-ARGO-075 · CGOA D2 GitOps Terminology · difficulty 1 · single

In an Argo CD Application source, what does `targetRevision` identify?

- A) The destination cluster API server URL.
- B) The Git revision such as a branch, tag, or commit SHA, or the chart version for a Helm chart source.
- C) The AppProject namespace allowlist.
- D) The sync wave integer for a resource.

<details><summary>Answer</summary>

**B.** `targetRevision` selects the source revision to render, such as a Git branch, tag, commit, or Helm chart version, while the destination is configured separately.

- Why not A: The destination cluster is configured under `spec.destination.server`, not `targetRevision`.
- Why not C: Namespace restrictions belong to the AppProject destination rules, not the source revision.
- Why not D: Sync waves are per-resource annotations, not source revision metadata.
- Ref: [modules/03-applications-and-manifest-sources.md](../modules/03-applications-and-manifest-sources.md#2-deep-dive-into-supported-source-types), https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/

</details>

### Q-ARGO-076 · CGOA D3 GitOps Patterns · difficulty 2 · scenario

A platform team registers clusters as cluster secrets with labels such as `env=prod`. It wants one ApplicationSet to create an Application per registered cluster without editing a static list whenever a cluster joins. Which generator matches this requirement?

- A) List generator with a manually maintained cluster array.
- B) Cluster generator that selects registered clusters by label or selector.
- C) Git file generator reading a single values file.
- D) Pull request generator.

<details><summary>Answer</summary>

**B.** The Cluster generator discovers Argo CD registered clusters that match its selector and emits generator parameters for each, so new labeled clusters are picked up automatically.

- Why not A: A List generator requires the cluster list to be edited explicitly whenever a cluster is added.
- Why not C: A Git file generator reads repository files rather than registered Argo CD cluster secrets.
- Why not D: The pull request generator targets pull request repositories, not cluster registration inventory.
- Ref: [modules/06-applicationsets-and-generators.md](../modules/06-applicationsets-and-generators.md#cluster-generator), https://argo-cd.readthedocs.io/en/stable/operator-manual/applicationset/Generators-Cluster/

</details>

### Q-ARGO-077 · CGOA D3 GitOps Patterns · difficulty 2 · scenario

An Application must render an upstream Helm chart from a vendor repository and use a `values.yaml` file from a separate internal Git repository. Which Argo CD multi-source pattern is correct?

- A) Copy the vendored chart into the internal repository before every sync.
- B) Declare two entries in `spec.sources`: one internal source with `ref: values` and one Helm chart source that references `$values/values.yaml` in `helm.valueFiles`.
- C) Join both repository URLs with a comma in a single `repoURL`.
- D) Run `helm template` in CI and commit the fully rendered output only.

<details><summary>Answer</summary>

**B.** Multi-source Applications can give one source a `ref` name and reference files from that source with `$ref/path` in another source's Helm value files or parameters.

- Why not A: Copying the chart duplicates upstream state and loses the benefit of multi-source composition.
- Why not C: `repoURL` is a single repository URL; comma-separated URLs are invalid.
- Why not D: Committing rendered output hides the source composition and shifts rendering away from Argo CD as described.
- Ref: [modules/03-applications-and-manifest-sources.md](../modules/03-applications-and-manifest-sources.md#multi-source-applications-sources), https://argo-cd.readthedocs.io/en/stable/user-guide/multiple_sources/

</details>

### Q-ARGO-078 · CGOA D3 GitOps Patterns · difficulty 2 · scenario

A platform team wants shared base manifests plus small per-environment patches, while avoiding long-lived branch-per-environment merge conflicts. Which repository pattern fits?

- A) One branch per environment with independent cherry-picks.
- B) A shared base directory with folder-per-environment overlays, such as Kustomize overlays, referenced by per-environment Applications.
- C) A random top-level directory for each deployment.
- D) A separate Git repository created for every commit.

<details><summary>Answer</summary>

**B.** Folder-per-environment overlays keep environments in one reviewable repository, allow small environment deltas over a shared base, and avoid diverging long-lived environment branches.

- Why not A: Branch-per-environment causes divergent history and merge conflict overhead when promoting changes.
- Why not C: Random directory names destroy discoverability and reviewability.
- Why not D: One repository per commit does not produce a maintainable environment promotion layout.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#the-folder-per-environment-monorepo-or-polyrepo-pattern), https://argo-cd.readthedocs.io/en/stable/user-guide/kustomize/

</details>

### Q-ARGO-079 · CGOA D3 GitOps Patterns · difficulty 3 · scenario

A CRD and custom resources that use it live in the same Git directory and are applied in the same sync. The custom resources intermittently fail because the CRD is not established yet. Which GitOps pattern fixes the ordering deterministically?

- A) Assign the CRD a negative `argocd.argoproj.io/sync-wave` annotation and keep dependent custom resources in a later wave.
- B) Disable pruning so the CRD is never deleted.
- C) Increase the application controller memory limit.
- D) Convert the CRD to a Helm template with random suffixes.

<details><summary>Answer</summary>

**A.** Sync waves order resources by integer annotation within a phase, so placing the CRD in wave `-1` makes Argo CD wait for it before applying dependent resources in wave `0`.

- Why not B: Pruning concerns deletions of resources removed from Git; it does not order creation.
- Why not C: Controller memory does not change the API server ordering of CRD creation and custom resource submission.
- Why not D: Random suffixes do not establish the CRD before its custom resources and would create perpetual drift.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#sync-waves-and-phases), https://argo-cd.readthedocs.io/en/stable/user-guide/sync-waves/

</details>

### Q-ARGO-080 · CGOA D3 GitOps Patterns · difficulty 2 · multi

Which GitOps patterns limit the blast radius of a production change? (Select all that apply)

- A) Per-environment AppProjects that restrict allowed source repositories and destination namespaces.
- B) Progressive delivery such as canary or blue/green with automated analysis before full traffic promotion.
- C) Sharing one cluster-admin credential across every CI job and developer workstation.
- D) Pinning production deployments to immutable image digests or fixed Git revisions.

<details><summary>Answer</summary>

**A, B, D.** Scoped AppProjects contain unauthorized destinations, progressive delivery limits exposure, and immutable references prevent unexpected upstream movement.

- Why not C: Shared cluster-admin credentials maximize blast radius and remove per-actor auditability.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#1-multi-tenancy-foundations-with-appprojects), https://argo-cd.readthedocs.io/en/stable/user-guide/projects/

</details>

### Q-ARGO-081 · CGOA D4 Related Practices · difficulty 2 · scenario

A team wants a clean CI-to-GitOps handoff for a containerized service. Which boundary is correct?

- A) CI runs tests, builds and scans the image, pushes it to a registry, and commits the updated immutable image reference to the GitOps repository while Argo CD performs the sync.
- B) CI holds the production kubeconfig and applies manifests directly to production.
- C) CI edits live Deployment objects with `kubectl set image` after the build.
- D) CI disables Argo CD auto-sync so only pipeline credentials can mutate production.

<details><summary>Answer</summary>

**A.** In the standard handoff, CI produces verified artifacts and updates desired state in Git; the in-cluster agent pulls and applies the change, keeping cluster credentials inside the cluster boundary.

- Why not B: Direct CI application is push deployment with production cluster credentials outside the cluster.
- Why not C: Mutating live objects bypasses Git desired state and creates drift.
- Why not D: Disabling the agent and using pipeline credentials reverts to push deployment rather than a GitOps handoff.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#6-cross-references--upstream-integration), https://argo-cd.readthedocs.io/en/stable/user-guide/ci_automation/

</details>

### Q-ARGO-082 · CGOA D4 Related Practices · difficulty 2 · scenario

Operations wants to detect when Argo CD is failing to reconcile Applications promptly or when Applications remain OutOfSync. Which practice provides this signal without relying on manual UI checks?

- A) Scrape Argo CD controller and Application metrics, configure notifications for sync failures and degraded health, and alert on reconciliation errors or latency.
- B) Ask developers to inspect the UI once a week.
- C) Delete the application controller logs to reduce disk use.
- D) Grant every user cluster-admin so any user can fix status.

<details><summary>Answer</summary>

**A.** Argo CD exposes Prometheus metrics and a notifications controller; alerting on sync failures, OutOfSync duration, and reconciliation errors gives continuous operational feedback.

- Why not B: Manual weekly inspection is not timely detection and scales poorly across many Applications.
- Why not C: Deleting controller logs removes diagnostic evidence and does not create alerts.
- Why not D: Broad cluster-admin rights increase risk and do not measure reconciliation health.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#6-production-failure-modes-and-gotchas), https://argo-cd.readthedocs.io/en/stable/operator-manual/metrics/

</details>

### Q-ARGO-083 · CGOA D4 Related Practices · difficulty 2 · multi

Which controls help enforce four-eyes review for changes to a GitOps desired-state repository? (Select all that apply)

- A) Branch protection requiring pull request review before merging to the production branch.
- B) Required commit signing or verified merge records so authorship can be checked.
- C) Allowing direct pushes to the protected branch for administrators without review.
- D) Required CI status checks that must pass before a pull request can merge.

<details><summary>Answer</summary>

**A, B, D.** Protected branches with required reviewers, verified commit provenance, and required checks make every production change reviewable and attributable before it becomes desired state.

- Why not C: Unreviewed administrator bypasses defeat the four-eyes control and leave no reviewable change gate.
- Ref: [modules/01-gitops-principles-and-architecture-comparison.md](../modules/01-gitops-principles-and-architecture-comparison.md#1-introduction-and-formal-foundations), https://github.com/open-gitops/documents/blob/main/PRINCIPLES.md

</details>

### Q-ARGO-084 · CGOA D4 Related Practices · difficulty 3 · scenario

A bad configuration merge reaches production. What is the safest GitOps-aligned rollback?

- A) Use `kubectl edit` to change the live Deployment back to the old image and leave Git unchanged.
- B) Revert the bad commit or open a pull request restoring the last known-good desired state, then let the GitOps agent reconcile.
- C) Disable self-heal permanently and patch live resources by hand.
- D) Delete the Application custom resource and all target namespaces.

<details><summary>Answer</summary>

**B.** Rolling back through Git restores a reviewed, auditable desired state and lets the agent converge the cluster while preserving the GitOps source of truth.

- Why not A: A live-only edit drifts from Git and will be reverted by self-heal or create a false sense of recovery.
- Why not C: Permanent manual patching abandons declarative desired state and auditability.
- Why not D: Deleting the Application and namespaces destroys workloads instead of restoring the previous configuration.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#1-introduction-and-synchronization-fundamentals), https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/

</details>

### Q-ARGO-085 · CGOA D4 Related Practices · difficulty 2 · scenario

A CI pipeline must validate encrypted SOPS secret manifests in a GitOps repository without exposing the production decryption key. Which practice is best?

- A) Store the production private key in CI variables and decrypt every production secret on every pipeline run.
- B) Run envelope and syntax validation in CI when possible, and keep decryption inside the cluster-scoped CMP or workload controller that holds the production key.
- C) Commit plaintext secrets to a private branch for CI checks.
- D) Base64-encode the secrets and treat the encoding as encryption.

<details><summary>Answer</summary>

**B.** Production decryption keys should stay scoped to the cluster consumer; CI can validate repository structure and envelopes without holding the key that decrypts production secrets.

- Why not A: Putting the production decryption key in CI expands its exposure surface to runners, logs, and artifacts.
- Why not C: Plaintext secrets in Git history remain exposed even on a private branch.
- Why not D: Base64 is reversible encoding, not encryption.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#paradigm-a-mozilla-sops-via-configuration-management-plugins-cmps), https://argo-cd.readthedocs.io/en/stable/operator-manual/secret-management/

</details>

### Q-ARGO-086 · CGOA D5 Tooling · difficulty 1 · single

Which `argocd` CLI command rolls back an Application to a previous synced deployment history revision?

- A) `argocd app rollback guestbook 2`
- B) `argocd app delete guestbook --revision 2`
- C) `argocd app history guestbook --set 2`
- D) `kubectl rollout undo application/guestbook`

<details><summary>Answer</summary>

**A.** `argocd app rollback <app> [revision]` restores a previous Application deployment history revision through Argo CD.

- Why not B: `argocd app delete` deletes the Application rather than restoring an earlier revision.
- Why not C: `argocd app history` displays history and has no `--set` rollback action.
- Why not D: `kubectl rollout undo` targets workload controllers such as Deployments, not an Argo CD Application CRD.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#2-deep-dive-into-sync-mechanics-and-features), https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_app_rollback/

</details>

### Q-ARGO-087 · CGOA D5 Tooling · difficulty 2 · scenario

An Application source points at a repository path whose manifests live in nested subdirectories. Argo CD renders only files at the top level. Which source setting should be enabled to scan recursively?

- A) `directory.recurse: true`
- B) `helm.valueFiles`
- C) `kustomize.images`
- D) `syncPolicy.syncOptions: [CreateNamespace=true]`

<details><summary>Answer</summary>

**A.** For a plain YAML directory source, `spec.source.directory.recurse: true` tells Argo CD to walk nested subdirectories while looking for manifests.

- Why not B: `helm.valueFiles` selects values files for a Helm source, not recursive YAML discovery.
- Why not C: `kustomize.images` overrides image references in a Kustomize build.
- Why not D: `CreateNamespace` controls destination namespace creation during sync.
- Ref: [modules/03-applications-and-manifest-sources.md](../modules/03-applications-and-manifest-sources.md#plain-yaml-and-directory-recursion), https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/

</details>

### Q-ARGO-088 · CGOA D5 Tooling · difficulty 2 · multi

Which source renderers can an Argo CD Application use natively without writing a custom plugin? (Select all that apply)

- A) Plain YAML directory sources
- B) Helm chart sources
- C) Kustomize sources
- D) An arbitrary Next.js TypeScript build pipeline

<details><summary>Answer</summary>

**A, B, C.** Argo CD natively renders plain YAML directories, Helm charts, and Kustomize applications; other generators require Config Management Plugins or similar extensibility.

- Why not D: An arbitrary Node/Next.js build pipeline is not a native Argo CD manifest renderer and would need a custom CMP or CI build step.
- Ref: [modules/03-applications-and-manifest-sources.md](../modules/03-applications-and-manifest-sources.md#2-deep-dive-into-supported-source-types), https://argo-cd.readthedocs.io/en/stable/user-guide/application-specification/

</details>

### Q-ARGO-089 · CAPA D1 Argo Workflows · difficulty 1 · single

What is the purpose of an Argo Workflows `WorkflowTemplate`?

- A) It is a reusable Workflow specification stored as a cluster resource and referenced from a Workflow via `templateRef`.
- B) It is only a cron scheduler and cannot be executed directly.
- C) It stores container images for the cluster.
- D) It replaces the workflow controller process.

<details><summary>Answer</summary>

**A.** A WorkflowTemplate packages a reusable Workflow spec so multiple Workflows can reference it instead of duplicating definitions.

- Why not B: Scheduled execution is the role of CronWorkflow; a WorkflowTemplate is a reusable template resource.
- Why not C: Container images live in image registries, not WorkflowTemplates.
- Why not D: The workflow controller is a control-plane component, while WorkflowTemplate is a stored template object.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/workflow-templates/

</details>

### Q-ARGO-090 · CAPA D1 Argo Workflows · difficulty 2 · scenario

A team needs a data export to run every weekday at 02:00 Europe/Prague time. Which Argo Workflows resource should schedule it?

- A) A CronWorkflow with an appropriate cron schedule and timezone.
- B) A Workflow with a `suspend` template and no schedule.
- C) A WorkflowTemplate alone, without a controlling Workflow.
- D) A Kubernetes NetworkPolicy.

<details><summary>Answer</summary>

**A.** CronWorkflow adds cron scheduling and timezone support around a Workflow spec, including concurrency policy and starting deadline controls.

- Why not B: A suspended step pauses waiting for resume; it is not a calendar scheduler.
- Why not C: A WorkflowTemplate is a reusable definition and does not run on a schedule by itself.
- Why not D: NetworkPolicy restricts traffic and does not schedule workflows.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/cron-workflows/

</details>

### Q-ARGO-091 · CAPA D1 Argo Workflows · difficulty 2 · scenario

A workflow task should run only when the workflow parameter `deployTarget` equals `prod`. Which step or task field expresses this conditional execution?

- A) `when: "{{workflow.parameters.deployTarget}} == 'prod'"`
- B) `retryStrategy`
- C) `suspend`
- D) `activeDeadlineSeconds`

<details><summary>Answer</summary>

**A.** Argo Workflows supports `when` expressions on steps and DAG tasks to evaluate conditions using template expressions before running the task.

- Why not B: `retryStrategy` controls retries after failure, not conditional execution.
- Why not C: `suspend` pauses execution for manual or timed resumption.
- Why not D: `activeDeadlineSeconds` enforces a timeout rather than selecting whether a task runs.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/workflow-concepts/

</details>

### Q-ARGO-092 · CAPA D1 Argo Workflows · difficulty 2 · multi

Which mechanisms can pass data between Argo Workflows steps? (Select all that apply)

- A) Output parameters captured from a container output file with `outputs.parameters.valueFrom.path` and referenced by later steps.
- B) Artifacts uploaded by one step to an artifact repository and downloaded by another step.
- C) Relying on files left on a completed pod's root filesystem because all steps share that filesystem.
- D) Writing the output into the workflow controller's process memory through a shared log stream.

<details><summary>Answer</summary>

**A, B.** Steps run in separate pods, so explicit outputs parameters or artifacts through an artifact repository are the supported handoff mechanisms.

- Why not C: Each step pod has its own ephemeral filesystem; a file left behind by a completed pod is not shared implicitly with later pods.
- Why not D: Log streams are not a controller-memory data channel and do not provide structured parameter handoff.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/workflow-inputs/

</details>

### Q-ARGO-093 · CAPA D1 Argo Workflows · difficulty 1 · single

What does a `suspend` template do in an Argo Workflow?

- A) It pauses the workflow until it is resumed, optionally after a specified duration, and is commonly used for manual approval gates.
- B) It permanently terminates the workflow and deletes all pods.
- C) It retries failed pods with exponential backoff.
- D) It schedules the workflow as a nightly CronWorkflow.

<details><summary>Answer</summary>

**A.** A suspend template halts execution and can wait indefinitely or for a duration, making it useful for approval and manual coordination points.

- Why not B: Termination is not the purpose of suspend; resume continues the workflow at that point.
- Why not C: Retries are configured with `retryStrategy`.
- Why not D: Scheduling is handled by CronWorkflow, not a suspend template.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/suspend-template/

</details>

### Q-ARGO-094 · CAPA D1 Argo Workflows · difficulty 2 · scenario

A step occasionally fails with exit code 137 from transient node pressure, but exit code 2 indicates a real bug that should not be retried. Which Argo Workflows capability can limit retries to the transient exit code?

- A) `activeDeadlineSeconds` on the workflow.
- B) `retryStrategy` with an expression that inspects the last retry exit code.
- C) A `suspend` template before the step.
- D) `podGC` cleanup of completed pods.

<details><summary>Answer</summary>

**B.** `retryStrategy` supports retry limits, backoff, and an expression over retry state such as the last exit code so retries can be conditioned on failure details.

- Why not A: `activeDeadlineSeconds` limits workflow duration and does not decide which failures are retried.
- Why not C: `suspend` pauses for manual approval or duration and does not retry failed pods.
- Why not D: `podGC` removes completed pods and does not control retry policy.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/retries/

</details>

### Q-ARGO-095 · CAPA D1 Argo Workflows · difficulty 2 · single

What does `activeDeadlineSeconds` at the Workflow level enforce?

- A) A maximum duration after which the workflow is terminated for exceeding its deadline.
- B) The CPU limit assigned to each workflow pod.
- C) How long artifacts are retained in object storage.
- D) The maximum number of retries for every step.

<details><summary>Answer</summary>

**A.** `activeDeadlineSeconds` bounds total workflow execution time; when the deadline is exceeded, the controller terminates the workflow.

- Why not B: CPU limits are pod/container resource settings, not workflow deadlines.
- Why not C: Artifact retention is governed by artifact repository lifecycle settings, not this field.
- Why not D: Retry counts come from `retryStrategy.limit`, not `activeDeadlineSeconds`.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/fields/

</details>

### Q-ARGO-096 · CAPA D1 Argo Workflows · difficulty 2 · scenario

Completed workflow pods accumulate and exhaust node capacity. How can the team automate cleanup after completion?

- A) Configure `podGC` and/or `ttlStrategy` on the Workflow or controller defaults so completed pods are garbage collected.
- B) Increase kubelet eviction thresholds and delete pods manually each morning.
- C) Disable the Kubernetes scheduler for workflow namespaces.
- D) Reduce the number of Workers by pausing the workflow controller.

<details><summary>Answer</summary>

**A.** Argo Workflows provides pod garbage collection and workflow TTL strategies that automatically clean up completed pods and old Workflow objects.

- Why not B: Raising eviction thresholds treats the symptom and manual deletion does not scale.
- Why not C: Disabling scheduling prevents new workflow pods from running.
- Why not D: Pausing the controller stops progress and does not clean completed pods.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#8-production-failure-modes--gotchas), https://argo-workflows.readthedocs.io/en/latest/fields/

</details>

### Q-ARGO-097 · CAPA D1 Argo Workflows · difficulty 1 · single

What is an exit handler (`onExit` template) in Argo Workflows?

- A) A template that runs at workflow completion regardless of whether the workflow succeeded or failed, commonly for cleanup or notification.
- B) A container entrypoint override for every pod.
- C) An admission controller that mutates Workflow objects.
- D) An external event source that creates Workflows.

<details><summary>Answer</summary>

**A.** The `onExit` template referenced by a Workflow runs after completion on success or failure, making it suitable for cleanup and notification tasks.

- Why not B: Command and args configure container entrypoints; they are not an exit handler.
- Why not C: Admission control is a Kubernetes API server concern, not a Workflow template type.
- Why not D: External events are the role of Argo Events EventSources.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/workflow-concepts/

</details>

### Q-ARGO-098 · CAPA D1 Argo Workflows · difficulty 2 · multi

Which artifact repository backends are supported for Argo Workflows artifacts? (Select all that apply)

- A) S3-compatible object storage such as Amazon S3 or MinIO
- B) Google Cloud Storage
- C) Azure Blob Storage
- D) Kubernetes etcd used as a general-purpose artifact repository driver

<details><summary>Answer</summary>

**A, B, C.** Argo Workflows supports configured artifact repository drivers including S3/MinIO, GCS, and Azure Blob Storage for inputs and outputs.

- Why not D: etcd is the cluster key-value state store with size constraints, not an Argo Workflows artifact repository driver.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/artifact-repository-ref/

</details>

### Q-ARGO-099 · CAPA D1 Argo Workflows · difficulty 2 · scenario

A cluster has a default artifact repository, but one namespace must use a dedicated bucket and credentials for its workflow artifacts. Which mechanism selects that repository for the Workflow?

- A) Set `artifactRepositoryRef` on the Workflow or template to reference the named repository configuration and its namespace-scoped secret.
- B) Hardcode bucket credentials inside every step command.
- C) Bake the artifact into the container image.
- D) Disable artifact passing for the namespace.

<details><summary>Answer</summary>

**A.** `artifactRepositoryRef` lets a Workflow select a named artifact repository configuration instead of the controller default, with credentials referenced through Kubernetes secrets.

- Why not B: Embedding credentials in step commands leaks secrets into Workflow specs and logs.
- Why not C: Artifacts are runtime outputs; baking them into images does not configure repository selection.
- Why not D: Disabling artifacts prevents the required data handoff rather than choosing a dedicated bucket.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/artifact-repository-ref/

</details>

### Q-ARGO-100 · CAPA D1 Argo Workflows · difficulty 2 · multi

Which practices harden Argo Workflows pod execution? (Select all that apply)

- A) Run Workflows with dedicated least-privilege ServiceAccounts and only the RBAC permissions each workflow needs.
- B) Avoid mounting a ServiceAccount token automatically when the workflow does not need Kubernetes API access, or scope it narrowly.
- C) Grant every workflow pod cluster-admin for convenience.
- D) Apply pod security contexts such as non-root execution and dropped capabilities, and restrict which image registries are allowed.

<details><summary>Answer</summary>

**A, B, D.** Workflow pods execute arbitrary containers, so least-privilege service accounts, minimal token mounting, and pod security controls reduce the impact of a compromised step.

- Why not C: Cluster-admin on every workflow pod lets any step or image compromise the whole cluster.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#8-production-failure-modes--gotchas), https://argo-workflows.readthedocs.io/en/latest/workflow-rbac/

</details>

### Q-ARGO-101 · CAPA D1 Argo Workflows · difficulty 1 · single

What is the role of the Argo Workflows controller?

- A) It watches Workflow custom resources, creates and monitors execution pods, and records workflow status.
- B) It serves only static UI files and runs no controllers.
- C) It builds and signs container images.
- D) It permanently stores artifacts instead of an artifact repository.

<details><summary>Answer</summary>

**A.** The workflow controller reconciles Workflow CRDs by scheduling template pods, observing their state, and updating Workflow status and outputs.

- Why not B: A static UI alone would not execute workflows; the controller performs reconciliation.
- Why not C: Image builds belong to CI/build tools rather than the workflow controller.
- Why not D: Artifacts are stored in configured artifact repositories, not permanently inside the controller.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#1-argo-workflows-container-native-dags-and-step-based-pipelines), https://argo-workflows.readthedocs.io/en/latest/architecture/

</details>

### Q-ARGO-102 · CAPA D1 Argo Workflows · difficulty 2 · scenario

Multiple workflows each launch pods that must not run at the same time because they operate on the same external resource. Which Argo Workflows feature provides cross-workflow mutual exclusion?

- A) Workflow-level `synchronization` with a mutex or semaphore.
- B) `retryStrategy` on each step.
- C) A `suspend` template in each workflow.
- D) Reducing `activeDeadlineSeconds` for each workflow.

<details><summary>Answer</summary>

**A.** `synchronization` defines mutexes or semaphores that coordinate workflow execution across Workflows so only the allowed count proceeds at once.

- Why not B: Retry strategy retries failures and does not prevent concurrent execution.
- Why not C: Suspend pauses a workflow but does not coordinate locks between workflows.
- Why not D: Shorter deadlines only cause earlier termination, not mutual exclusion.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/synchronization/

</details>

### Q-ARGO-103 · CAPA D1 Argo Workflows · difficulty 2 · multi

Which template types can an Argo Workflow define? (Select all that apply)

- A) A `container` template that runs a container image.
- B) `steps` and `dag` templates that orchestrate other templates.
- C) A `script` template that runs an inline script in a container.
- D) A `systemd-service` template that installs a host service on the node.

<details><summary>Answer</summary>

**A, B, C.** Argo Workflows includes container, script, steps, dag, resource, suspend, HTTP, plugin, and container-set template types among its workload templates.

- Why not D: Workflow templates execute Kubernetes pods/containers, not host systemd services on cluster nodes.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/workflow-templates/

</details>

### Q-ARGO-104 · CAPA D1 Argo Workflows · difficulty 3 · scenario

Step `build` writes an image digest to `/tmp/digest`, and step `deploy` must consume that digest. Which wiring is correct?

- A) Declare `outputs.parameters` on `build` with `valueFrom.path: /tmp/digest`, then pass `{{steps.build.outputs.parameters.digest}}` to `deploy`.
- B) Have `deploy` grep the completed build pod logs for the digest.
- C) Write the digest to a hostPath directory and hardcode it in the next run.
- D) Assume the build container filesystem remains mounted in the deploy pod because they are steps of one workflow.

<details><summary>Answer</summary>

**A.** Steps run in separate pods, so producing a parameter from a file with `outputs.parameters` and referencing the preceding step output is the supported handoff.

- Why not B: Logs may not contain the exact value and scraping them is brittle compared with explicit output parameters.
- Why not C: A hostPath couples pods to a node and hardcoding loses per-run values.
- Why not D: Each step pod has its own ephemeral filesystem; completed pod filesystems are not shared with later steps.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#workflow-core-concepts), https://argo-workflows.readthedocs.io/en/latest/workflow-inputs/

</details>

### Q-ARGO-105 · CAPA D2 Argo CD · difficulty 1 · single

Which Argo CD component exposes the UI and CLI API and enforces authentication and RBAC for user requests?

- A) `argocd-application-controller`
- B) `argocd-server`
- C) `argocd-repo-server`
- D) `argocd-dex`

<details><summary>Answer</summary>

**B.** `argocd-server` serves the API and web UI used by users and the CLI, handling authentication and RBAC authorization for those requests.

- Why not A: The application controller reconciles Applications and clusters; it is not the user-facing API server.
- Why not C: The repo-server renders manifests from Git and chart sources.
- Why not D: Dex can act as an OIDC identity provider, not the Argo CD API server.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#1-introduction-and-core-architectural-components), https://argo-cd.readthedocs.io/en/stable/operator-manual/architecture/

</details>

### Q-ARGO-106 · CAPA D2 Argo CD · difficulty 2 · scenario

After an upstream branch changes, an Application still shows a stale diff even after a normal refresh. Which action bypasses the cached manifest in `argocd-repo-server`?

- A) Run a hard refresh for the Application, such as `argocd app get <app> --hard-refresh`, to invalidate the repo-server manifest cache.
- B) Delete the Application custom resource.
- C) Scale the application controller to zero replicas.
- D) Turn off automated sync and rely on the old cache.

<details><summary>Answer</summary>

**A.** A hard refresh instructs Argo CD to ignore cached manifests and re-render from the source, which helps when a Git revision moved or cached output is stale.

- Why not B: Deleting the Application destroys desired deployment tracking rather than refreshing its source cache.
- Why not C: Scaling the controller down stops reconciliation instead of refreshing manifests.
- Why not D: Disabling automated sync leaves the stale cached result in place.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#2-deep-dive-into-subsystems-and-data-flow), https://argo-cd.readthedocs.io/en/stable/user-guide/commands/argocd_app_get/

</details>

### Q-ARGO-107 · CAPA D2 Argo CD · difficulty 2 · multi

Which AppProject fields restrict what Applications in that project may deploy? (Select all that apply)

- A) `sourceRepos` to allowlist permitted source repositories.
- B) `destinations` to allowlist permitted cluster API servers and namespaces.
- C) `clusterResourceWhitelist` to control allowed cluster-scoped resource kinds.
- D) An arbitrary kubeconfig pasted into the Application metadata as a project override.

<details><summary>Answer</summary>

**A, B, C.** AppProject boundaries combine source repository allowlists, destination server/namespace pairs, and resource whitelist or blacklist rules.

- Why not D: Projects do not accept arbitrary Application metadata kubeconfigs; cluster credentials are managed by Argo CD cluster secrets.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#1-multi-tenancy-foundations-with-appprojects), https://argo-cd.readthedocs.io/en/stable/user-guide/projects/

</details>

### Q-ARGO-108 · CAPA D2 Argo CD · difficulty 2 · scenario

An Application uses automated sync. An object is removed from Git, and the team wants Argo CD to delete the live object during reconciliation. Which setting must be enabled?

- A) `spec.syncPolicy.automated.prune: true`
- B) `spec.ignoreDifferences` for the object.
- C) `syncOptions: [CreateNamespace=true]`
- D) `preserveResourcesOnDeletion: true`

<details><summary>Answer</summary>

**A.** Prune instructs an automated sync to delete live resources that are no longer present in the desired manifests from Git.

- Why not B: `ignoreDifferences` suppresses diff fields and does not cause deletion of removed objects.
- Why not C: `CreateNamespace` creates a destination namespace if missing, unrelated to pruning.
- Why not D: Resource preservation on deletion prevents pruning or deletion cleanup instead of enabling it.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#2-deep-dive-into-sync-mechanics-and-features), https://argo-cd.readthedocs.io/en/stable/user-guide/auto_sync/

</details>

### Q-ARGO-109 · CAPA D2 Argo CD · difficulty 2 · single

Where is a custom Lua health assessment for a custom resource kind configured in Argo CD?

- A) In `argocd-cm` under a `resource.customizations.health.<group>_<kind>` key.
- B) In the Application `ignoreDifferences` list.
- C) In an `argocd.argoproj.io/sync-wave` annotation.
- D) In the `argocd-rbac-cm` Casbin policy.

<details><summary>Answer</summary>

**A.** Custom health checks are configured as Lua scripts in `argocd-cm` resource customizations keyed by API group and kind.

- Why not B: `ignoreDifferences` controls diff normalization, not health evaluation.
- Why not C: Sync waves order application, not deployment health.
- Why not D: `argocd-rbac-cm` defines authorization policies, not resource health scripts.
- Ref: [modules/04-sync-mechanics-waves-and-hooks.md](../modules/04-sync-mechanics-waves-and-hooks.md#custom-health-assessment-via-lua), https://argo-cd.readthedocs.io/en/stable/operator-manual/health/

</details>

### Q-ARGO-110 · CAPA D2 Argo CD · difficulty 2 · scenario

In Argo CD v3.x, how are live resources associated with their owning Application by default?

- A) Only through the legacy `app.kubernetes.io/instance` label.
- B) Through the annotation tracking identifier `argocd.argoproj.io/tracking-id`.
- C) By matching only resource names to Application names.
- D) By destination namespace alone.

<details><summary>Answer</summary>

**B.** Argo CD 3.x defaults to annotation-based resource tracking using `argocd.argoproj.io/tracking-id`, reducing collisions that label-based tracking can cause.

- Why not A: Label-based tracking with `app.kubernetes.io/instance` is the legacy default and remains selectable but is not the v3 default.
- Why not C: Name matching is not the tracking mechanism and would collide across Applications and namespaces.
- Why not D: Multiple Applications can target the same namespace, so namespace alone cannot identify ownership.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#6-then-vs-now-multi-tenancy-and-security-evolution), https://argo-cd.readthedocs.io/en/stable/user-guide/tracking_strategies/

</details>

### Q-ARGO-111 · CAPA D2 Argo CD · difficulty 2 · scenario

Two teams share one Argo CD instance, but team A must not deploy cluster-scoped CRDs. Which AppProject configuration best enforces that boundary?

- A) Leave `clusterResourceWhitelist` empty or limited to approved cluster kinds, and allow only necessary namespaced resources in the project.
- B) Disable Argo CD RBAC so anyone can edit Applications.
- C) Set `sourceRepos: ["*"]` for every team and rely on trust.
- D) Give team A cluster-admin directly in the destination cluster.

<details><summary>Answer</summary>

**A.** Cluster-scoped resources such as CRDs are governed by the AppProject cluster resource allowlist; denying cluster-scoped kinds by default limits tenant authority.

- Why not B: Disabling RBAC removes the authorization layer rather than scoping project resources.
- Why not C: Wildcard source repositories admit untrusted manifests and do not restrict cluster-scoped kinds.
- Why not D: Cluster-admin bypasses AppProject enforcement and grants far more authority than required.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#1-multi-tenancy-foundations-with-appprojects), https://argo-cd.readthedocs.io/en/stable/user-guide/projects/

</details>

### Q-ARGO-112 · CAPA D2 Argo CD · difficulty 1 · single

Which ConfigMap stores Argo CD RBAC policies that map subjects to roles and permissions?

- A) `argocd-cm`
- B) `argocd-rbac-cm`
- C) `argocd-secret`
- D) `argocd-notifications-cm`

<details><summary>Answer</summary>

**B.** `argocd-rbac-cm` holds the RBAC policy CSV and role definitions consumed by Argo CD authorization.

- Why not A: `argocd-cm` holds general Argo CD configuration, not the RBAC policy CSV.
- Why not C: `argocd-secret` stores sensitive server credentials and signing data.
- Why not D: `argocd-notifications-cm` configures notification templates, triggers, and subscriptions.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#2-casbin-3x-fine-grained-rbac-and-impersonation), https://argo-cd.readthedocs.io/en/stable/operator-manual/rbac/

</details>

### Q-ARGO-113 · CAPA D2 Argo CD · difficulty 2 · scenario

An Argo CD installation manages 4,000 Applications and the controller logs frequent API server 429 responses while controller CPU stays moderate. Which remediation matches Argo CD scale guidance?

- A) Increase controller memory only and ignore the API responses.
- B) Tune controller API QPS/burst and status processor settings, exclude high-churn resource kinds with `resource.exclusions`, and distribute Applications across controller shards.
- C) Delete half of the Applications immediately.
- D) Disable RBAC and allow every user cluster-admin.

<details><summary>Answer</summary>

**B.** Controller throttling against destination API servers needs API client limit tuning, reduced watch churn through exclusions, and sharding so reconciliation load and API pressure are distributed.

- Why not A: Memory tuning alone does not address outbound API rate limiting or watch load.
- Why not C: Deleting Applications is destructive and does not fix the underlying controller capacity design.
- Why not D: RBAC changes are unrelated to controller API throttling and weaken security.
- Ref: [modules/10-operating-argocd-at-scale.md](../modules/10-operating-argocd-at-scale.md#8-production-failure-modes--gotchas), https://argo-cd.readthedocs.io/en/stable/operator-manual/high_availability/

</details>

### Q-ARGO-114 · CAPA D2 Argo CD · difficulty 2 · multi

Which practices are recommended for production Argo CD high availability and upgrades? (Select all that apply)

- A) Run replicated API servers and repo-servers plus redundant controllers with a highly available Redis topology.
- B) Back up Argo CD configuration and state and review breaking changes and upgrade notes before a minor-version upgrade.
- C) Run a single unbacked Redis pod with no replication in production.
- D) Pin the deployed version and follow a supported upgrade path rather than jumping unsupported versions.

<details><summary>Answer</summary>

**A, B, D.** HA Argo CD replicates stateless components and provides Redis redundancy; safe upgrades pin versions, review breaking changes, and back up configuration before changing control-plane state.

- Why not C: A single unbacked Redis pod is a cache and availability single point of failure in production.
- Ref: [modules/10-operating-argocd-at-scale.md](../modules/10-operating-argocd-at-scale.md#1-controller-sharding-and-load-distribution), https://argo-cd.readthedocs.io/en/stable/operator-manual/high_availability/

</details>

### Q-ARGO-115 · CAPA D2 Argo CD · difficulty 2 · scenario

Operations wants an alert whenever an Application sync fails, without modifying every Application manifest. Where should this be configured?

- A) In Argo CD Notifications configuration, such as `argocd-notifications-cm` subscriptions and triggers consumed by the notifications controller.
- B) In the kubelet configuration file on every node.
- C) Only in a Git server post-receive hook.
- D) By manually editing Redis keys after each sync.

<details><summary>Answer</summary>

**A.** Argo CD Notifications uses ConfigMaps for templates, triggers, and subscriptions and a controller that evaluates Application events and sends alerts to configured services.

- Why not B: Kubelet configuration controls node runtime behavior, not Application sync notifications.
- Why not C: A Git hook knows about pushes, not Argo CD sync failures and health state.
- Why not D: Direct Redis key edits are not a supported alerting integration and are volatile.
- Ref: [modules/02-argocd-architecture-and-controllers.md](../modules/02-argocd-architecture-and-controllers.md#1-introduction-and-core-architectural-components), https://argo-cd.readthedocs.io/en/stable/operator-manual/notifications/

</details>

### Q-ARGO-116 · CAPA D2 Argo CD · difficulty 3 · scenario

Why would a team adopt Argo CD Source Hydrator instead of relying only on live repo-server rendering in the Application controller?

- A) Source Hydrator runs server-side hydration and commits deterministic rendered manifests to a configured hydrator branch or source for reviewable promotion.
- B) It builds container images and pushes them to registries.
- C) It replaces ApplicationSets for all cluster generation.
- D) It stores unencrypted secrets in the Git repository.

<details><summary>Answer</summary>

**A.** The Source Hydrator moves hydration into a dedicated controller that writes hydrated manifests back to Git, making the rendered output inspectable and usable for environment promotion.

- Why not B: Image building belongs to CI and BuildKit-style tooling, not Source Hydrator.
- Why not C: Source Hydrator addresses manifest hydration, not fleet Application generation.
- Why not D: Hydration must not introduce plaintext secrets into Git; secret handling stays with encrypted or external secret mechanisms.
- Ref: [modules/08-repo-structure-promotion-and-hydrator.md](../modules/08-repo-structure-promotion-and-hydrator.md#the-source-hydrator-pattern), https://argo-cd.readthedocs.io/en/stable/user-guide/source-hydrator/

</details>

### Q-ARGO-117 · CAPA D2 Argo CD · difficulty 2 · scenario

What does Argo CD API-server request impersonation during application sync provide?

- A) Sync operations can be performed under a project-scoped destination ServiceAccount identity rather than always using the controller's broad credentials, improving least privilege and auditability.
- B) It encrypts Git repository secrets at rest.
- C) It caches rendered manifests in Redis.
- D) It resolves cluster DNS names for health checks.

<details><summary>Answer</summary>

**A.** Sync impersonation lets Argo CD act as a configured destination ServiceAccount for project syncs, narrowing effective permissions and attributing actions to a scoped identity.

- Why not B: Secret encryption is handled by Kubernetes secret encryption and external secret mechanisms, not request impersonation.
- Why not C: Manifest caching is the repo-server and Redis cache path.
- Why not D: DNS resolution is unrelated to API request impersonation.
- Ref: [modules/07-multi-tenancy-rbac-and-secrets.md](../modules/07-multi-tenancy-rbac-and-secrets.md#api-server-request-impersonation), https://argo-cd.readthedocs.io/en/stable/operator-manual/app-sync-using-impersonation/

</details>

### Q-ARGO-118 · CAPA D3 Argo Rollouts · difficulty 2 · single

What is the relationship between an `AnalysisTemplate` and an `AnalysisRun`?

- A) `AnalysisTemplate` is a reusable parameterized metric-check definition, while `AnalysisRun` is the per-rollout instance that records measurements and pass/fail results.
- B) `AnalysisRun` defines the Rollout workload, while `AnalysisTemplate` schedules cron jobs.
- C) `AnalysisTemplate` is a cluster RBAC role and `AnalysisRun` is a ServiceAccount.
- D) They are duplicate names for the same object and only one exists at a time.

<details><summary>Answer</summary>

**A.** A template describes metrics, queries, args, and success conditions; each rollout creates its own AnalysisRun instance that evaluates those checks and records results.

- Why not B: The Rollout CRD defines the workload and strategy; analysis objects perform verification rather than scheduling workloads.
- Why not C: RBAC roles and ServiceAccounts are Kubernetes identity objects, not analysis verification resources.
- Why not D: Template and run are distinct resources: one reusable definition, many concrete runs.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#2-analysistemplates-and-continuous-verification), https://argoproj.github.io/argo-rollouts/features/analysis/

</details>

### Q-ARGO-119 · CAPA D3 Argo Rollouts · difficulty 2 · scenario

A canary step sets weight to 20 with an empty `pause: {}` and no duration. How does the rollout proceed to the next step?

- A) It automatically advances after a fixed five-minute timeout.
- B) It stays paused until the rollout is manually promoted or resumed.
- C) It immediately aborts and scales canary pods to zero.
- D) It skips the pause and promotes directly to 100 percent.

<details><summary>Answer</summary>

**B.** An empty pause without `duration` waits indefinitely for manual promotion, making it a deliberate approval gate.

- Why not A: No implicit timeout is applied to an empty pause; indefinite waiting requires an operator promote action.
- Why not C: A pause does not fail analysis or trigger abort by itself.
- Why not D: A pause holds the current step and does not advance automatically to full promotion.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#canary-deployment-steps-and-traffic-shifting), https://argoproj.github.io/argo-rollouts/features/canary/

</details>

### Q-ARGO-120 · CAPA D3 Argo Rollouts · difficulty 2 · multi

Which traffic routing providers can Argo Rollouts integrate with for canary or blue/green traffic shifting? (Select all that apply)

- A) Istio virtual services and destination rules
- B) Gateway API HTTPRoute resources
- C) AWS Application Load Balancer target groups
- D) A Linux bridge L2 forwarding table configured only by host `brctl` commands

<details><summary>Answer</summary>

**A, B, C.** Argo Rollouts traffic management supports providers such as Istio, Gateway API, AWS ALB, NGINX, and other supported ingress/mesh integrations.

- Why not D: Argo Rollouts integrates with supported L7 traffic routers, not ad hoc host bridge commands.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#canary-deployment-steps-and-traffic-shifting), https://argoproj.github.io/argo-rollouts/features/traffic-management/istio/

</details>

### Q-ARGO-121 · CAPA D3 Argo Rollouts · difficulty 2 · scenario

A blue/green Rollout should bring up green pods but not switch active traffic automatically when green becomes ready; it requires manual promotion. Which field enforces this?

- A) `strategy.blueGreen.autoPromotionEnabled: false`
- B) `analysis.successCondition`
- C) `strategy.blueGreen.scaleDownDelayRevisionLimit`
- D) `spec.revisionHistoryLimit`

<details><summary>Answer</summary>

**A.** In the blue/green strategy, `autoPromotionEnabled: false` stops the controller from switching the active service automatically, waiting for manual promotion.

- Why not B: `successCondition` defines when an analysis run passes, not blue/green automatic traffic promotion.
- Why not C: `scaleDownDelayRevisionLimit` bounds how many old ReplicaSets retained by scale-down delay; it does not gate promotion.
- Why not D: `revisionHistoryLimit` controls retained ReplicaSet history for the workload, not the promotion gate.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#bluegreen-deployment-architecture), https://argoproj.github.io/argo-rollouts/features/bluegreen/

</details>

### Q-ARGO-122 · CAPA D3 Argo Rollouts · difficulty 2 · single

What does `scaleDownDelaySeconds` in an Argo Rollouts blue/green strategy control?

- A) The delay before the previous active ReplicaSet is scaled down after promotion, preserving a rollback window.
- B) The interval between Prometheus analysis queries.
- C) The initial readiness delay for new pods.
- D) The timeout for an HTTP metric query.

<details><summary>Answer</summary>

**A.** A blue/green scale-down delay keeps the old ReplicaSet available after traffic switches so it can be restored quickly before being scaled down.

- Why not B: Analysis query intervals are analysis template settings rather than blue/green scale-down timing.
- Why not C: Pod readiness delays belong to probes on the pods, not the blue/green strategy.
- Why not D: Metric query timeout is configured in the analysis metric provider.
- Ref: [modules/09-progressive-delivery-argo-rollouts.md](../modules/09-progressive-delivery-argo-rollouts.md#bluegreen-deployment-architecture), https://argoproj.github.io/argo-rollouts/features/bluegreen/

</details>

### Q-ARGO-123 · CAPA D4 Argo Events · difficulty 2 · scenario

Why configure an Argo Events EventBus backed by NATS JetStream rather than an ephemeral in-memory bus?

- A) JetStream can persist and buffer events across Sensor downtime and restarts for more reliable delivery.
- B) It encrypts the GitOps repository at rest.
- C) It schedules Argo Workflows on a cron timetable.
- D) It replaces the Sensor controller with a static webhook.

<details><summary>Answer</summary>

**A.** A durable EventBus such as NATS JetStream retains events so transient Sensor unavailability does not immediately lose them, subject to configured retention and stream limits.

- Why not B: Repository encryption is a Git/secret management concern, not the role of the EventBus.
- Why not C: Cron scheduling is handled by CronWorkflow, not the EventBus transport.
- Why not D: Sensors still evaluate events and invoke triggers; the EventBus provides transport durability.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#2-argo-events-event-driven-sensors-and-eventsources), https://argoproj.github.io/argo-events/eventbus/jetstream/

</details>

### Q-ARGO-124 · CAPA D4 Argo Events · difficulty 2 · multi

Which targets can Argo Events Sensor triggers invoke? (Select all that apply)

- A) An Argo Workflow
- B) An HTTP endpoint
- C) A Kafka topic
- D) A systemd service on the controller host via a built-in trigger type

<details><summary>Answer</summary>

**A, B, C.** Argo Events includes trigger types such as Argo Workflow, HTTP, Kafka, NATS, Kubernetes object triggers, and other integrations.

- Why not D: Argo Events triggers act through cluster/API and messaging integrations, not a built-in host systemd trigger type.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#architecture-of-argo-events), https://argoproj.github.io/argo-events/sensors/triggers/argo-workflow/

</details>

### Q-ARGO-125 · CAPA D4 Argo Events · difficulty 2 · scenario

A GitHub webhook EventSource receives a push payload, and a Sensor must start an Argo Workflow with the commit SHA as a workflow parameter. What configuration performs this mapping?

- A) Configure a Sensor `argoWorkflow` trigger whose parameters map values from the event payload and context into the Workflow arguments.
- B) Hardcode the commit SHA in the EventSource URL.
- C) Require developers to SSH into the controller and submit the Workflow manually.
- D) Write the commit SHA into the controller kubeconfig.

<details><summary>Answer</summary>

**A.** Sensor triggers can construct Argo Workflow arguments from event payload data and context, so the triggered Workflow receives the commit SHA as a parameter.

- Why not B: A webhook URL does not hardcode each commit SHA; the payload carries commit data.
- Why not C: Manual SSH submission defeats event-driven automation.
- Why not D: Kubeconfig is cluster authentication configuration, not Workflow parameter storage.
- Ref: [modules/11-argo-workflows-events-and-version-history.md](../modules/11-argo-workflows-events-and-version-history.md#architecture-of-argo-events), https://argoproj.github.io/argo-events/sensors/triggers/argo-workflow/

</details>

---

## Complete Scoring Key

This complete scoring key covers all 125 questions in the bank with their official domain, type, difficulty, answer, and target module.

| Question ID | Domain | Type | Difficulty | Correct Answer | Target Module |
| :-- | :-- | :-- | :-- | :-- | :-- |
| Q-ARGO-001 | CGOA D1 GitOps Principles | single | 1 | B | Module 01 |
| Q-ARGO-002 | CGOA D1 GitOps Principles | scenario | 2 | B | Module 01 |
| Q-ARGO-003 | CGOA D1 GitOps Principles | multi | 2 | A,B,D | Module 01 |
| Q-ARGO-004 | CGOA D1 GitOps Principles | single | 1 | B | Module 01 |
| Q-ARGO-005 | CGOA D1 GitOps Principles | scenario | 2 | B | Module 01 |
| Q-ARGO-006 | CGOA D1 GitOps Principles | single | 1 | A | Module 01 |
| Q-ARGO-007 | CGOA D1 GitOps Principles | multi | 2 | A,C | Module 01 |
| Q-ARGO-008 | CGOA D1 GitOps Principles | single | 1 | B | Module 01 |
| Q-ARGO-009 | CGOA D1 GitOps Principles | scenario | 2 | B | Module 01 |
| Q-ARGO-010 | CGOA D1 GitOps Principles | single | 1 | B | Module 01 |
| Q-ARGO-011 | CGOA D2 GitOps Terminology | single | 1 | B | Module 01 |
| Q-ARGO-012 | CGOA D2 GitOps Terminology | scenario | 2 | B | Module 04 |
| Q-ARGO-013 | CGOA D2 GitOps Terminology | single | 1 | B | Module 02 |
| Q-ARGO-014 | CGOA D2 GitOps Terminology | multi | 2 | A,B,C | Module 02 |
| Q-ARGO-015 | CGOA D2 GitOps Terminology | single | 1 | B | Module 07 |
| Q-ARGO-016 | CGOA D2 GitOps Terminology | scenario | 2 | B | Module 06 |
| Q-ARGO-017 | CGOA D2 GitOps Terminology | single | 1 | B | Module 04 |
| Q-ARGO-018 | CGOA D2 GitOps Terminology | multi | 2 | A,B,C,D | Module 04 |
| Q-ARGO-019 | CGOA D3 GitOps Patterns | scenario | 2 | B | Module 08 |
| Q-ARGO-020 | CGOA D3 GitOps Patterns | single | 1 | A | Module 05 |
| Q-ARGO-021 | CGOA D3 GitOps Patterns | multi | 2 | B,C | Module 07 |
| Q-ARGO-022 | CGOA D3 GitOps Patterns | scenario | 2 | B | Module 04 |
| Q-ARGO-023 | CGOA D3 GitOps Patterns | single | 1 | B | Module 05 |
| Q-ARGO-024 | CGOA D3 GitOps Patterns | multi | 2 | A,B,C | Module 04 |
| Q-ARGO-025 | CGOA D4 Related Practices | single | 1 | B | Module 08 |
| Q-ARGO-026 | CGOA D4 Related Practices | scenario | 2 | B | Module 07 |
| Q-ARGO-027 | CGOA D4 Related Practices | single | 1 | B | Module 08 |
| Q-ARGO-028 | CGOA D4 Related Practices | multi | 2 | A,C,D | Module 07 |
| Q-ARGO-029 | CGOA D4 Related Practices | scenario | 2 | B | Module 01 |
| Q-ARGO-030 | CGOA D5 Tooling | single | 1 | B | Module 01 |
| Q-ARGO-031 | CGOA D5 Tooling | scenario | 2 | A | Module 01 |
| Q-ARGO-032 | CGOA D5 Tooling | single | 1 | B | Module 02 |
| Q-ARGO-033 | CGOA D5 Tooling | multi | 2 | A,B,C,D | Module 03 |
| Q-ARGO-034 | CGOA D5 Tooling | scenario | 2 | B | Module 03 |
| Q-ARGO-035 | CAPA D1 Argo Workflows | single | 1 | A | Module 11 |
| Q-ARGO-036 | CAPA D1 Argo Workflows | scenario | 2 | B | Module 11 |
| Q-ARGO-037 | CAPA D1 Argo Workflows | single | 1 | A | Module 11 |
| Q-ARGO-038 | CAPA D1 Argo Workflows | multi | 2 | A,B,C | Module 11 |
| Q-ARGO-039 | CAPA D1 Argo Workflows | scenario | 2 | B | Module 11 |
| Q-ARGO-040 | CAPA D2 Argo CD | single | 1 | B | Module 02 |
| Q-ARGO-041 | CAPA D2 Argo CD | scenario | 2 | B | Module 10 |
| Q-ARGO-042 | CAPA D2 Argo CD | single | 1 | A | Module 02 |
| Q-ARGO-043 | CAPA D2 Argo CD | multi | 2 | A,B,C,D | Module 10 |
| Q-ARGO-044 | CAPA D2 Argo CD | scenario | 2 | B | Module 10 |
| Q-ARGO-045 | CAPA D3 Argo Rollouts | single | 1 | A | Module 09 |
| Q-ARGO-046 | CAPA D3 Argo Rollouts | scenario | 2 | A | Module 09 |
| Q-ARGO-047 | CAPA D3 Argo Rollouts | single | 1 | B | Module 09 |
| Q-ARGO-048 | CAPA D3 Argo Rollouts | multi | 2 | A,B,C | Module 09 |
| Q-ARGO-049 | CAPA D3 Argo Rollouts | scenario | 2 | B | Module 09 |
| Q-ARGO-050 | CAPA D4 Argo Events | single | 1 | A | Module 11 |
| Q-ARGO-051 | CAPA D4 Argo Events | scenario | 2 | B | Module 11 |
| Q-ARGO-052 | CAPA D4 Argo Events | single | 1 | A | Module 11 |
| Q-ARGO-053 | CAPA D4 Argo Events | multi | 2 | A,B,C | Module 11 |
| Q-ARGO-054 | Hands-on Task | hands-on | 3 | A | Module 04 |
| Q-ARGO-055 | Hands-on Task | hands-on | 3 | A | Module 04 |
| Q-ARGO-056 | Hands-on Task | hands-on | 3 | A | Module 06 |
| Q-ARGO-057 | Hands-on Task | hands-on | 3 | A | Module 07 |
| Q-ARGO-058 | Hands-on Task | hands-on | 3 | A | Module 09 |
| Q-ARGO-059 | CGOA D1 GitOps Principles | multi | 2 | A,B,D | Module 01 |
| Q-ARGO-060 | CAPA D2 Argo CD | scenario | 2 | B | Module 10 |
| Q-ARGO-061 | CGOA D3 GitOps Patterns | scenario | 2 | A | Module 08 |
| Q-ARGO-062 | CAPA D1 Argo Workflows | scenario | 2 | B | Module 11 |
| Q-ARGO-063 | CAPA D3 Argo Rollouts | scenario | 2 | B | Module 09 |
| Q-ARGO-064 | CGOA D2 GitOps Terminology | single | 1 | A | Module 05 |
| Q-ARGO-065 | CAPA D2 Argo CD | scenario | 2 | B | Module 04 |
| Q-ARGO-066 | CGOA D1 GitOps Principles | single | 1 | B | Module 01 |
| Q-ARGO-067 | CGOA D1 GitOps Principles | scenario | 2 | C | Module 01 |
| Q-ARGO-068 | CGOA D1 GitOps Principles | multi | 2 | A,B,D | Module 01 |
| Q-ARGO-069 | CGOA D1 GitOps Principles | scenario | 2 | C | Module 01 |
| Q-ARGO-070 | CGOA D1 GitOps Principles | scenario | 3 | B | Module 01 |
| Q-ARGO-071 | CGOA D1 GitOps Principles | single | 2 | B | Module 01 |
| Q-ARGO-072 | CGOA D1 GitOps Principles | multi | 2 | A,B,D | Module 01 |
| Q-ARGO-073 | CGOA D2 GitOps Terminology | single | 1 | B | Module 02 |
| Q-ARGO-074 | CGOA D2 GitOps Terminology | scenario | 2 | B | Module 02 |
| Q-ARGO-075 | CGOA D2 GitOps Terminology | single | 1 | B | Module 03 |
| Q-ARGO-076 | CGOA D3 GitOps Patterns | scenario | 2 | B | Module 06 |
| Q-ARGO-077 | CGOA D3 GitOps Patterns | scenario | 2 | B | Module 03 |
| Q-ARGO-078 | CGOA D3 GitOps Patterns | scenario | 2 | B | Module 08 |
| Q-ARGO-079 | CGOA D3 GitOps Patterns | scenario | 3 | A | Module 04 |
| Q-ARGO-080 | CGOA D3 GitOps Patterns | multi | 2 | A,B,D | Module 07 |
| Q-ARGO-081 | CGOA D4 Related Practices | scenario | 2 | A | Module 08 |
| Q-ARGO-082 | CGOA D4 Related Practices | scenario | 2 | A | Module 01 |
| Q-ARGO-083 | CGOA D4 Related Practices | multi | 2 | A,B,D | Module 01 |
| Q-ARGO-084 | CGOA D4 Related Practices | scenario | 3 | B | Module 04 |
| Q-ARGO-085 | CGOA D4 Related Practices | scenario | 2 | B | Module 07 |
| Q-ARGO-086 | CGOA D5 Tooling | single | 1 | A | Module 04 |
| Q-ARGO-087 | CGOA D5 Tooling | scenario | 2 | A | Module 03 |
| Q-ARGO-088 | CGOA D5 Tooling | multi | 2 | A,B,C | Module 03 |
| Q-ARGO-089 | CAPA D1 Argo Workflows | single | 1 | A | Module 11 |
| Q-ARGO-090 | CAPA D1 Argo Workflows | scenario | 2 | A | Module 11 |
| Q-ARGO-091 | CAPA D1 Argo Workflows | scenario | 2 | A | Module 11 |
| Q-ARGO-092 | CAPA D1 Argo Workflows | multi | 2 | A,B | Module 11 |
| Q-ARGO-093 | CAPA D1 Argo Workflows | single | 1 | A | Module 11 |
| Q-ARGO-094 | CAPA D1 Argo Workflows | scenario | 2 | B | Module 11 |
| Q-ARGO-095 | CAPA D1 Argo Workflows | single | 2 | A | Module 11 |
| Q-ARGO-096 | CAPA D1 Argo Workflows | scenario | 2 | A | Module 11 |
| Q-ARGO-097 | CAPA D1 Argo Workflows | single | 1 | A | Module 11 |
| Q-ARGO-098 | CAPA D1 Argo Workflows | multi | 2 | A,B,C | Module 11 |
| Q-ARGO-099 | CAPA D1 Argo Workflows | scenario | 2 | A | Module 11 |
| Q-ARGO-100 | CAPA D1 Argo Workflows | multi | 2 | A,B,D | Module 11 |
| Q-ARGO-101 | CAPA D1 Argo Workflows | single | 1 | A | Module 11 |
| Q-ARGO-102 | CAPA D1 Argo Workflows | scenario | 2 | A | Module 11 |
| Q-ARGO-103 | CAPA D1 Argo Workflows | multi | 2 | A,B,C | Module 11 |
| Q-ARGO-104 | CAPA D1 Argo Workflows | scenario | 3 | A | Module 11 |
| Q-ARGO-105 | CAPA D2 Argo CD | single | 1 | B | Module 02 |
| Q-ARGO-106 | CAPA D2 Argo CD | scenario | 2 | A | Module 02 |
| Q-ARGO-107 | CAPA D2 Argo CD | multi | 2 | A,B,C | Module 07 |
| Q-ARGO-108 | CAPA D2 Argo CD | scenario | 2 | A | Module 04 |
| Q-ARGO-109 | CAPA D2 Argo CD | single | 2 | A | Module 04 |
| Q-ARGO-110 | CAPA D2 Argo CD | scenario | 2 | B | Module 07 |
| Q-ARGO-111 | CAPA D2 Argo CD | scenario | 2 | A | Module 07 |
| Q-ARGO-112 | CAPA D2 Argo CD | single | 1 | B | Module 07 |
| Q-ARGO-113 | CAPA D2 Argo CD | scenario | 2 | B | Module 10 |
| Q-ARGO-114 | CAPA D2 Argo CD | multi | 2 | A,B,D | Module 10 |
| Q-ARGO-115 | CAPA D2 Argo CD | scenario | 2 | A | Module 02 |
| Q-ARGO-116 | CAPA D2 Argo CD | scenario | 3 | A | Module 08 |
| Q-ARGO-117 | CAPA D2 Argo CD | scenario | 2 | A | Module 07 |
| Q-ARGO-118 | CAPA D3 Argo Rollouts | single | 2 | A | Module 09 |
| Q-ARGO-119 | CAPA D3 Argo Rollouts | scenario | 2 | B | Module 09 |
| Q-ARGO-120 | CAPA D3 Argo Rollouts | multi | 2 | A,B,C | Module 09 |
| Q-ARGO-121 | CAPA D3 Argo Rollouts | scenario | 2 | A | Module 09 |
| Q-ARGO-122 | CAPA D3 Argo Rollouts | single | 2 | A | Module 09 |
| Q-ARGO-123 | CAPA D4 Argo Events | scenario | 2 | A | Module 11 |
| Q-ARGO-124 | CAPA D4 Argo Events | multi | 2 | A,B,C | Module 11 |
| Q-ARGO-125 | CAPA D4 Argo Events | scenario | 2 | A | Module 11 |

### Per-Domain Score Breakdown & Remediation

Thresholds are `ceil(0.75 x total questions)` for each domain row, computed from the question headers above.

| Domain | Total Questions | Passing Threshold (75%) | Remediation Module |
| :-- | :-- | :-- | :-- |
| **CGOA D1 GitOps Principles** | 18 | 14 | [`modules/01-gitops-principles-and-architecture-comparison.md`](../modules/01-gitops-principles-and-architecture-comparison.md) |
| **CGOA D2 GitOps Terminology** | 12 | 9 | [`modules/01-gitops-principles-and-architecture-comparison.md`](../modules/01-gitops-principles-and-architecture-comparison.md), [`modules/02-argocd-architecture-and-controllers.md`](../modules/02-argocd-architecture-and-controllers.md) |
| **CGOA D3 GitOps Patterns** | 12 | 9 | [`modules/04-sync-mechanics-waves-and-hooks.md`](../modules/04-sync-mechanics-waves-and-hooks.md), [`modules/05-drift-reconciliation-and-app-of-apps.md`](../modules/05-drift-reconciliation-and-app-of-apps.md), [`modules/08-repo-structure-promotion-and-hydrator.md`](../modules/08-repo-structure-promotion-and-hydrator.md) |
| **CGOA D4 Related Practices** | 10 | 8 | [`modules/07-multi-tenancy-rbac-and-secrets.md`](../modules/07-multi-tenancy-rbac-and-secrets.md), [`modules/08-repo-structure-promotion-and-hydrator.md`](../modules/08-repo-structure-promotion-and-hydrator.md) |
| **CGOA D5 Tooling** | 8 | 6 | [`modules/01-gitops-principles-and-architecture-comparison.md`](../modules/01-gitops-principles-and-architecture-comparison.md), [`modules/03-applications-and-manifest-sources.md`](../modules/03-applications-and-manifest-sources.md), [`modules/06-applicationsets-and-generators.md`](../modules/06-applicationsets-and-generators.md) |
| **CAPA D1 Argo Workflows** | 22 | 17 | [`modules/11-argo-workflows-events-and-version-history.md`](../modules/11-argo-workflows-events-and-version-history.md) |
| **CAPA D2 Argo CD** | 20 | 15 | [`modules/02-argocd-architecture-and-controllers.md`](../modules/02-argocd-architecture-and-controllers.md), [`modules/03-applications-and-manifest-sources.md`](../modules/03-applications-and-manifest-sources.md), [`modules/04-sync-mechanics-waves-and-hooks.md`](../modules/04-sync-mechanics-waves-and-hooks.md), [`modules/10-operating-argocd-at-scale.md`](../modules/10-operating-argocd-at-scale.md) |
| **CAPA D3 Argo Rollouts** | 11 | 9 | [`modules/09-progressive-delivery-argo-rollouts.md`](../modules/09-progressive-delivery-argo-rollouts.md) |
| **CAPA D4 Argo Events** | 7 | 6 | [`modules/11-argo-workflows-events-and-version-history.md`](../modules/11-argo-workflows-events-and-version-history.md) |
| **Hands-on Task** | 5 | 4 | [`modules/04-sync-mechanics-waves-and-hooks.md`](../modules/04-sync-mechanics-waves-and-hooks.md), [`modules/06-applicationsets-and-generators.md`](../modules/06-applicationsets-and-generators.md), [`modules/07-multi-tenancy-rbac-and-secrets.md`](../modules/07-multi-tenancy-rbac-and-secrets.md), [`modules/09-progressive-delivery-argo-rollouts.md`](../modules/09-progressive-delivery-argo-rollouts.md) |

---

## Mock Exam 1: Certified GitOps Associate (CGOA)

**Format:** 60 questions, 90 minutes, 75% passing score (45/60 correct). **Domain blueprint:** GitOps Principles 18, GitOps Terminology 12, GitOps Patterns 12, Related Practices 10, Tooling 8.

**Instructions:** Answer the listed bank questions without consulting their answer blocks. Use a timer for the stated limit, record your answers, then score them against the scoring key below. Each listed question appears once in the domain order of the official blueprint.

| #   | Question ID | Domain                     |
| :-- | :---------- | :------------------------- |
| 1   | Q-ARGO-001  | CGOA D1 GitOps Principles  |
| 2   | Q-ARGO-002  | CGOA D1 GitOps Principles  |
| 3   | Q-ARGO-003  | CGOA D1 GitOps Principles  |
| 4   | Q-ARGO-004  | CGOA D1 GitOps Principles  |
| 5   | Q-ARGO-005  | CGOA D1 GitOps Principles  |
| 6   | Q-ARGO-006  | CGOA D1 GitOps Principles  |
| 7   | Q-ARGO-007  | CGOA D1 GitOps Principles  |
| 8   | Q-ARGO-008  | CGOA D1 GitOps Principles  |
| 9   | Q-ARGO-009  | CGOA D1 GitOps Principles  |
| 10  | Q-ARGO-010  | CGOA D1 GitOps Principles  |
| 11  | Q-ARGO-059  | CGOA D1 GitOps Principles  |
| 12  | Q-ARGO-066  | CGOA D1 GitOps Principles  |
| 13  | Q-ARGO-067  | CGOA D1 GitOps Principles  |
| 14  | Q-ARGO-068  | CGOA D1 GitOps Principles  |
| 15  | Q-ARGO-069  | CGOA D1 GitOps Principles  |
| 16  | Q-ARGO-070  | CGOA D1 GitOps Principles  |
| 17  | Q-ARGO-071  | CGOA D1 GitOps Principles  |
| 18  | Q-ARGO-072  | CGOA D1 GitOps Principles  |
| 19  | Q-ARGO-011  | CGOA D2 GitOps Terminology |
| 20  | Q-ARGO-012  | CGOA D2 GitOps Terminology |
| 21  | Q-ARGO-013  | CGOA D2 GitOps Terminology |
| 22  | Q-ARGO-014  | CGOA D2 GitOps Terminology |
| 23  | Q-ARGO-015  | CGOA D2 GitOps Terminology |
| 24  | Q-ARGO-016  | CGOA D2 GitOps Terminology |
| 25  | Q-ARGO-017  | CGOA D2 GitOps Terminology |
| 26  | Q-ARGO-018  | CGOA D2 GitOps Terminology |
| 27  | Q-ARGO-064  | CGOA D2 GitOps Terminology |
| 28  | Q-ARGO-073  | CGOA D2 GitOps Terminology |
| 29  | Q-ARGO-074  | CGOA D2 GitOps Terminology |
| 30  | Q-ARGO-075  | CGOA D2 GitOps Terminology |
| 31  | Q-ARGO-019  | CGOA D3 GitOps Patterns    |
| 32  | Q-ARGO-020  | CGOA D3 GitOps Patterns    |
| 33  | Q-ARGO-021  | CGOA D3 GitOps Patterns    |
| 34  | Q-ARGO-022  | CGOA D3 GitOps Patterns    |
| 35  | Q-ARGO-023  | CGOA D3 GitOps Patterns    |
| 36  | Q-ARGO-024  | CGOA D3 GitOps Patterns    |
| 37  | Q-ARGO-061  | CGOA D3 GitOps Patterns    |
| 38  | Q-ARGO-076  | CGOA D3 GitOps Patterns    |
| 39  | Q-ARGO-077  | CGOA D3 GitOps Patterns    |
| 40  | Q-ARGO-078  | CGOA D3 GitOps Patterns    |
| 41  | Q-ARGO-079  | CGOA D3 GitOps Patterns    |
| 42  | Q-ARGO-080  | CGOA D3 GitOps Patterns    |
| 43  | Q-ARGO-025  | CGOA D4 Related Practices  |
| 44  | Q-ARGO-026  | CGOA D4 Related Practices  |
| 45  | Q-ARGO-027  | CGOA D4 Related Practices  |
| 46  | Q-ARGO-028  | CGOA D4 Related Practices  |
| 47  | Q-ARGO-029  | CGOA D4 Related Practices  |
| 48  | Q-ARGO-081  | CGOA D4 Related Practices  |
| 49  | Q-ARGO-082  | CGOA D4 Related Practices  |
| 50  | Q-ARGO-083  | CGOA D4 Related Practices  |
| 51  | Q-ARGO-084  | CGOA D4 Related Practices  |
| 52  | Q-ARGO-085  | CGOA D4 Related Practices  |
| 53  | Q-ARGO-030  | CGOA D5 Tooling            |
| 54  | Q-ARGO-031  | CGOA D5 Tooling            |
| 55  | Q-ARGO-032  | CGOA D5 Tooling            |
| 56  | Q-ARGO-033  | CGOA D5 Tooling            |
| 57  | Q-ARGO-034  | CGOA D5 Tooling            |
| 58  | Q-ARGO-086  | CGOA D5 Tooling            |
| 59  | Q-ARGO-087  | CGOA D5 Tooling            |
| 60  | Q-ARGO-088  | CGOA D5 Tooling            |

### Mock Exam 1 Scoring Key

| Question ID | Domain                     | Type     | Difficulty | Correct Answer |
| :---------- | :------------------------- | :------- | :--------- | :------------- |
| Q-ARGO-001  | CGOA D1 GitOps Principles  | single   | 1          | B              |
| Q-ARGO-002  | CGOA D1 GitOps Principles  | scenario | 2          | B              |
| Q-ARGO-003  | CGOA D1 GitOps Principles  | multi    | 2          | A,B,D          |
| Q-ARGO-004  | CGOA D1 GitOps Principles  | single   | 1          | B              |
| Q-ARGO-005  | CGOA D1 GitOps Principles  | scenario | 2          | B              |
| Q-ARGO-006  | CGOA D1 GitOps Principles  | single   | 1          | A              |
| Q-ARGO-007  | CGOA D1 GitOps Principles  | multi    | 2          | A,C            |
| Q-ARGO-008  | CGOA D1 GitOps Principles  | single   | 1          | B              |
| Q-ARGO-009  | CGOA D1 GitOps Principles  | scenario | 2          | B              |
| Q-ARGO-010  | CGOA D1 GitOps Principles  | single   | 1          | B              |
| Q-ARGO-059  | CGOA D1 GitOps Principles  | multi    | 2          | A,B,D          |
| Q-ARGO-066  | CGOA D1 GitOps Principles  | single   | 1          | B              |
| Q-ARGO-067  | CGOA D1 GitOps Principles  | scenario | 2          | C              |
| Q-ARGO-068  | CGOA D1 GitOps Principles  | multi    | 2          | A,B,D          |
| Q-ARGO-069  | CGOA D1 GitOps Principles  | scenario | 2          | C              |
| Q-ARGO-070  | CGOA D1 GitOps Principles  | scenario | 3          | B              |
| Q-ARGO-071  | CGOA D1 GitOps Principles  | single   | 2          | B              |
| Q-ARGO-072  | CGOA D1 GitOps Principles  | multi    | 2          | A,B,D          |
| Q-ARGO-011  | CGOA D2 GitOps Terminology | single   | 1          | B              |
| Q-ARGO-012  | CGOA D2 GitOps Terminology | scenario | 2          | B              |
| Q-ARGO-013  | CGOA D2 GitOps Terminology | single   | 1          | B              |
| Q-ARGO-014  | CGOA D2 GitOps Terminology | multi    | 2          | A,B,C          |
| Q-ARGO-015  | CGOA D2 GitOps Terminology | single   | 1          | B              |
| Q-ARGO-016  | CGOA D2 GitOps Terminology | scenario | 2          | B              |
| Q-ARGO-017  | CGOA D2 GitOps Terminology | single   | 1          | B              |
| Q-ARGO-018  | CGOA D2 GitOps Terminology | multi    | 2          | A,B,C,D        |
| Q-ARGO-064  | CGOA D2 GitOps Terminology | single   | 1          | A              |
| Q-ARGO-073  | CGOA D2 GitOps Terminology | single   | 1          | B              |
| Q-ARGO-074  | CGOA D2 GitOps Terminology | scenario | 2          | B              |
| Q-ARGO-075  | CGOA D2 GitOps Terminology | single   | 1          | B              |
| Q-ARGO-019  | CGOA D3 GitOps Patterns    | scenario | 2          | B              |
| Q-ARGO-020  | CGOA D3 GitOps Patterns    | single   | 1          | A              |
| Q-ARGO-021  | CGOA D3 GitOps Patterns    | multi    | 2          | B,C            |
| Q-ARGO-022  | CGOA D3 GitOps Patterns    | scenario | 2          | B              |
| Q-ARGO-023  | CGOA D3 GitOps Patterns    | single   | 1          | B              |
| Q-ARGO-024  | CGOA D3 GitOps Patterns    | multi    | 2          | A,B,C          |
| Q-ARGO-061  | CGOA D3 GitOps Patterns    | scenario | 2          | A              |
| Q-ARGO-076  | CGOA D3 GitOps Patterns    | scenario | 2          | B              |
| Q-ARGO-077  | CGOA D3 GitOps Patterns    | scenario | 2          | B              |
| Q-ARGO-078  | CGOA D3 GitOps Patterns    | scenario | 2          | B              |
| Q-ARGO-079  | CGOA D3 GitOps Patterns    | scenario | 3          | A              |
| Q-ARGO-080  | CGOA D3 GitOps Patterns    | multi    | 2          | A,B,D          |
| Q-ARGO-025  | CGOA D4 Related Practices  | single   | 1          | B              |
| Q-ARGO-026  | CGOA D4 Related Practices  | scenario | 2          | B              |
| Q-ARGO-027  | CGOA D4 Related Practices  | single   | 1          | B              |
| Q-ARGO-028  | CGOA D4 Related Practices  | multi    | 2          | A,C,D          |
| Q-ARGO-029  | CGOA D4 Related Practices  | scenario | 2          | B              |
| Q-ARGO-081  | CGOA D4 Related Practices  | scenario | 2          | A              |
| Q-ARGO-082  | CGOA D4 Related Practices  | scenario | 2          | A              |
| Q-ARGO-083  | CGOA D4 Related Practices  | multi    | 2          | A,B,D          |
| Q-ARGO-084  | CGOA D4 Related Practices  | scenario | 3          | B              |
| Q-ARGO-085  | CGOA D4 Related Practices  | scenario | 2          | B              |
| Q-ARGO-030  | CGOA D5 Tooling            | single   | 1          | B              |
| Q-ARGO-031  | CGOA D5 Tooling            | scenario | 2          | A              |
| Q-ARGO-032  | CGOA D5 Tooling            | single   | 1          | B              |
| Q-ARGO-033  | CGOA D5 Tooling            | multi    | 2          | A,B,C,D        |
| Q-ARGO-034  | CGOA D5 Tooling            | scenario | 2          | B              |
| Q-ARGO-086  | CGOA D5 Tooling            | single   | 1          | A              |
| Q-ARGO-087  | CGOA D5 Tooling            | scenario | 2          | A              |
| Q-ARGO-088  | CGOA D5 Tooling            | multi    | 2          | A,B,C          |

---

## Mock Exam 2: Certified Argo Project Associate (CAPA)

**Format:** 60 questions, 90 minutes, 75% passing score (45/60 correct). **Domain blueprint:** Argo Workflows 22, Argo CD 20, Argo Rollouts 11, Argo Events 7.

**Instructions:** Answer the listed bank questions without consulting their answer blocks. Use a timer for the stated limit, record your answers, then score them against the scoring key below. Each listed question appears once in the domain order of the official blueprint.

| #   | Question ID | Domain                 |
| :-- | :---------- | :--------------------- |
| 1   | Q-ARGO-035  | CAPA D1 Argo Workflows |
| 2   | Q-ARGO-036  | CAPA D1 Argo Workflows |
| 3   | Q-ARGO-037  | CAPA D1 Argo Workflows |
| 4   | Q-ARGO-038  | CAPA D1 Argo Workflows |
| 5   | Q-ARGO-039  | CAPA D1 Argo Workflows |
| 6   | Q-ARGO-062  | CAPA D1 Argo Workflows |
| 7   | Q-ARGO-089  | CAPA D1 Argo Workflows |
| 8   | Q-ARGO-090  | CAPA D1 Argo Workflows |
| 9   | Q-ARGO-091  | CAPA D1 Argo Workflows |
| 10  | Q-ARGO-092  | CAPA D1 Argo Workflows |
| 11  | Q-ARGO-093  | CAPA D1 Argo Workflows |
| 12  | Q-ARGO-094  | CAPA D1 Argo Workflows |
| 13  | Q-ARGO-095  | CAPA D1 Argo Workflows |
| 14  | Q-ARGO-096  | CAPA D1 Argo Workflows |
| 15  | Q-ARGO-097  | CAPA D1 Argo Workflows |
| 16  | Q-ARGO-098  | CAPA D1 Argo Workflows |
| 17  | Q-ARGO-099  | CAPA D1 Argo Workflows |
| 18  | Q-ARGO-100  | CAPA D1 Argo Workflows |
| 19  | Q-ARGO-101  | CAPA D1 Argo Workflows |
| 20  | Q-ARGO-102  | CAPA D1 Argo Workflows |
| 21  | Q-ARGO-103  | CAPA D1 Argo Workflows |
| 22  | Q-ARGO-104  | CAPA D1 Argo Workflows |
| 23  | Q-ARGO-040  | CAPA D2 Argo CD        |
| 24  | Q-ARGO-041  | CAPA D2 Argo CD        |
| 25  | Q-ARGO-042  | CAPA D2 Argo CD        |
| 26  | Q-ARGO-043  | CAPA D2 Argo CD        |
| 27  | Q-ARGO-044  | CAPA D2 Argo CD        |
| 28  | Q-ARGO-060  | CAPA D2 Argo CD        |
| 29  | Q-ARGO-065  | CAPA D2 Argo CD        |
| 30  | Q-ARGO-105  | CAPA D2 Argo CD        |
| 31  | Q-ARGO-106  | CAPA D2 Argo CD        |
| 32  | Q-ARGO-107  | CAPA D2 Argo CD        |
| 33  | Q-ARGO-108  | CAPA D2 Argo CD        |
| 34  | Q-ARGO-109  | CAPA D2 Argo CD        |
| 35  | Q-ARGO-110  | CAPA D2 Argo CD        |
| 36  | Q-ARGO-111  | CAPA D2 Argo CD        |
| 37  | Q-ARGO-112  | CAPA D2 Argo CD        |
| 38  | Q-ARGO-113  | CAPA D2 Argo CD        |
| 39  | Q-ARGO-114  | CAPA D2 Argo CD        |
| 40  | Q-ARGO-115  | CAPA D2 Argo CD        |
| 41  | Q-ARGO-116  | CAPA D2 Argo CD        |
| 42  | Q-ARGO-117  | CAPA D2 Argo CD        |
| 43  | Q-ARGO-045  | CAPA D3 Argo Rollouts  |
| 44  | Q-ARGO-046  | CAPA D3 Argo Rollouts  |
| 45  | Q-ARGO-047  | CAPA D3 Argo Rollouts  |
| 46  | Q-ARGO-048  | CAPA D3 Argo Rollouts  |
| 47  | Q-ARGO-049  | CAPA D3 Argo Rollouts  |
| 48  | Q-ARGO-063  | CAPA D3 Argo Rollouts  |
| 49  | Q-ARGO-118  | CAPA D3 Argo Rollouts  |
| 50  | Q-ARGO-119  | CAPA D3 Argo Rollouts  |
| 51  | Q-ARGO-120  | CAPA D3 Argo Rollouts  |
| 52  | Q-ARGO-121  | CAPA D3 Argo Rollouts  |
| 53  | Q-ARGO-122  | CAPA D3 Argo Rollouts  |
| 54  | Q-ARGO-050  | CAPA D4 Argo Events    |
| 55  | Q-ARGO-051  | CAPA D4 Argo Events    |
| 56  | Q-ARGO-052  | CAPA D4 Argo Events    |
| 57  | Q-ARGO-053  | CAPA D4 Argo Events    |
| 58  | Q-ARGO-123  | CAPA D4 Argo Events    |
| 59  | Q-ARGO-124  | CAPA D4 Argo Events    |
| 60  | Q-ARGO-125  | CAPA D4 Argo Events    |

### Mock Exam 2 Scoring Key

| Question ID | Domain                 | Type     | Difficulty | Correct Answer |
| :---------- | :--------------------- | :------- | :--------- | :------------- |
| Q-ARGO-035  | CAPA D1 Argo Workflows | single   | 1          | A              |
| Q-ARGO-036  | CAPA D1 Argo Workflows | scenario | 2          | B              |
| Q-ARGO-037  | CAPA D1 Argo Workflows | single   | 1          | A              |
| Q-ARGO-038  | CAPA D1 Argo Workflows | multi    | 2          | A,B,C          |
| Q-ARGO-039  | CAPA D1 Argo Workflows | scenario | 2          | B              |
| Q-ARGO-062  | CAPA D1 Argo Workflows | scenario | 2          | B              |
| Q-ARGO-089  | CAPA D1 Argo Workflows | single   | 1          | A              |
| Q-ARGO-090  | CAPA D1 Argo Workflows | scenario | 2          | A              |
| Q-ARGO-091  | CAPA D1 Argo Workflows | scenario | 2          | A              |
| Q-ARGO-092  | CAPA D1 Argo Workflows | multi    | 2          | A,B            |
| Q-ARGO-093  | CAPA D1 Argo Workflows | single   | 1          | A              |
| Q-ARGO-094  | CAPA D1 Argo Workflows | scenario | 2          | B              |
| Q-ARGO-095  | CAPA D1 Argo Workflows | single   | 2          | A              |
| Q-ARGO-096  | CAPA D1 Argo Workflows | scenario | 2          | A              |
| Q-ARGO-097  | CAPA D1 Argo Workflows | single   | 1          | A              |
| Q-ARGO-098  | CAPA D1 Argo Workflows | multi    | 2          | A,B,C          |
| Q-ARGO-099  | CAPA D1 Argo Workflows | scenario | 2          | A              |
| Q-ARGO-100  | CAPA D1 Argo Workflows | multi    | 2          | A,B,D          |
| Q-ARGO-101  | CAPA D1 Argo Workflows | single   | 1          | A              |
| Q-ARGO-102  | CAPA D1 Argo Workflows | scenario | 2          | A              |
| Q-ARGO-103  | CAPA D1 Argo Workflows | multi    | 2          | A,B,C          |
| Q-ARGO-104  | CAPA D1 Argo Workflows | scenario | 3          | A              |
| Q-ARGO-040  | CAPA D2 Argo CD        | single   | 1          | B              |
| Q-ARGO-041  | CAPA D2 Argo CD        | scenario | 2          | B              |
| Q-ARGO-042  | CAPA D2 Argo CD        | single   | 1          | A              |
| Q-ARGO-043  | CAPA D2 Argo CD        | multi    | 2          | A,B,C,D        |
| Q-ARGO-044  | CAPA D2 Argo CD        | scenario | 2          | B              |
| Q-ARGO-060  | CAPA D2 Argo CD        | scenario | 2          | B              |
| Q-ARGO-065  | CAPA D2 Argo CD        | scenario | 2          | B              |
| Q-ARGO-105  | CAPA D2 Argo CD        | single   | 1          | B              |
| Q-ARGO-106  | CAPA D2 Argo CD        | scenario | 2          | A              |
| Q-ARGO-107  | CAPA D2 Argo CD        | multi    | 2          | A,B,C          |
| Q-ARGO-108  | CAPA D2 Argo CD        | scenario | 2          | A              |
| Q-ARGO-109  | CAPA D2 Argo CD        | single   | 2          | A              |
| Q-ARGO-110  | CAPA D2 Argo CD        | scenario | 2          | B              |
| Q-ARGO-111  | CAPA D2 Argo CD        | scenario | 2          | A              |
| Q-ARGO-112  | CAPA D2 Argo CD        | single   | 1          | B              |
| Q-ARGO-113  | CAPA D2 Argo CD        | scenario | 2          | B              |
| Q-ARGO-114  | CAPA D2 Argo CD        | multi    | 2          | A,B,D          |
| Q-ARGO-115  | CAPA D2 Argo CD        | scenario | 2          | A              |
| Q-ARGO-116  | CAPA D2 Argo CD        | scenario | 3          | A              |
| Q-ARGO-117  | CAPA D2 Argo CD        | scenario | 2          | A              |
| Q-ARGO-045  | CAPA D3 Argo Rollouts  | single   | 1          | A              |
| Q-ARGO-046  | CAPA D3 Argo Rollouts  | scenario | 2          | A              |
| Q-ARGO-047  | CAPA D3 Argo Rollouts  | single   | 1          | B              |
| Q-ARGO-048  | CAPA D3 Argo Rollouts  | multi    | 2          | A,B,C          |
| Q-ARGO-049  | CAPA D3 Argo Rollouts  | scenario | 2          | B              |
| Q-ARGO-063  | CAPA D3 Argo Rollouts  | scenario | 2          | B              |
| Q-ARGO-118  | CAPA D3 Argo Rollouts  | single   | 2          | A              |
| Q-ARGO-119  | CAPA D3 Argo Rollouts  | scenario | 2          | B              |
| Q-ARGO-120  | CAPA D3 Argo Rollouts  | multi    | 2          | A,B,C          |
| Q-ARGO-121  | CAPA D3 Argo Rollouts  | scenario | 2          | A              |
| Q-ARGO-122  | CAPA D3 Argo Rollouts  | single   | 2          | A              |
| Q-ARGO-050  | CAPA D4 Argo Events    | single   | 1          | A              |
| Q-ARGO-051  | CAPA D4 Argo Events    | scenario | 2          | B              |
| Q-ARGO-052  | CAPA D4 Argo Events    | single   | 1          | A              |
| Q-ARGO-053  | CAPA D4 Argo Events    | multi    | 2          | A,B,C          |
| Q-ARGO-123  | CAPA D4 Argo Events    | scenario | 2          | A              |
| Q-ARGO-124  | CAPA D4 Argo Events    | multi    | 2          | A,B,C          |
| Q-ARGO-125  | CAPA D4 Argo Events    | scenario | 2          | A              |
