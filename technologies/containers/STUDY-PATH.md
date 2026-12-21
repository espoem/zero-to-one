# Study Path: Containers and OCI Runtime Curricula

This file is the navigation layer for the Containers track. It defines the ordered core route, the per-module mastery ladder, job-to-be-done routes, ownership boundaries with other tracks, and navigation hygiene. The modules remain the source of truth; this file tells you where to start, what to prove before moving on, and which sections to use when you are debugging or reviewing a production change.

## Ordered Route

Start at Module 01 and follow the directed chain. Every stop builds on the previous isolation or supply-chain layer, and the route ends by combining runtime hardening with image and registry provenance.

```mermaid
flowchart TD
    START["Start here: Module 01"] --> M01["01 What a Container Is"]
    M01 --> M02["02 Linux Namespaces"]
    M02 --> M03["03 cgroups v2"]
    M03 --> M04["04 Filesystems and Storage"]
    M04 --> M05["05 OCI Image Specification"]
    M05 --> M06["06 OCI Runtime Specification"]
    M06 --> M07["07 OCI Distribution and Registries"]
    M07 --> M08["08 Building Images with Dockerfile and BuildKit"]
    M08 --> M09["09 Container Networking"]
    M09 --> M10["10 Docker versus Podman, Buildah, and Skopeo"]
    M10 --> M11["11 Compose in Depth"]
    M11 --> M12["12 Security and Supply Chain"]
    M12 --> END["Checkpoint: full track validation"]
```

Start link: [Module 01: What a Container Is (and Isn't)](modules/01-what-a-container-is.md).

### Checkpoint Proofs and Commands

Run these from the repository root unless a working directory is shown. A module stop is ready when the listed proof passes and you can explain the observable signal in its Study Cases without notes.

1. **Kernel isolation foundation (Modules 01–04).** From `technologies/containers/`, run `mise exec -- node --test --test-name-pattern "isolation|namespace|cgroup|overlayfs" examples/ts/01-what-a-container-is.test.ts examples/ts/02-linux-namespaces.test.ts examples/ts/03-cgroups-v2.test.ts examples/ts/04-filesystems-and-storage.test.ts` or the full `mise exec -- npm test`. Confirm clone, uid map, CFS throttling, and overlay merge tests pass. Checkpoint: explain why a container is a constrained host process rather than a virtual machine and name the four kernel primitives.
2. **Image and runtime contract (Modules 05–07).** Run `node tools/tla-check/run.mjs technologies/containers/examples/ts/tla` and the full hermetic suite. Checkpoint: trace a digest from image index to manifest to layer diff_id and then through a chunked registry upload.
3. **Build and network path (Modules 08–09).** Run the full hermetic suite and `node tools/pseudocode-check/check.mjs technologies/containers`. Checkpoint: explain one cache invalidation cascade and one packet traversal from PREROUTING through DOCKER-USER to the veth pair.
4. **Runtime operations and security close-out (Modules 10–12).** Run `node tools/proof-check/check.mjs technologies/containers`, `node tools/link-check/check.mjs technologies/containers`, and `cd technologies/containers && mise exec -- npm test`. Checkpoint: given a running container profile, name the daemonless, Compose, capability, seccomp, and signature checks you would apply before production.

Shared commands:

```bash
cd technologies/containers
mise install
mise exec -- npm ci
mise exec -- npm test
mise exec -- npm run typecheck
mise exec -- npm run lint
mise exec -- npm run fmt:check
```

From the repository root, the track gates are `node tools/proof-check/check.mjs technologies/containers`, `node tools/pseudocode-check/check.mjs technologies/containers`, `node tools/link-check/check.mjs technologies/containers`, and `node tools/tla-check/run.mjs technologies/containers/examples/ts/tla`.

## Mastery Ladder

Each row names the study-case focus and every Expert and Niche Boundary Case from that module. Read the module first, then use the Study Cases to recognize failure signals and the Expert cases to decide containment under on-call or design-review pressure.

| Module | Fundamental | Advanced | Expert and niche edge (all Expert cases) | Study case focus |
| :-- | :-- | :-- | :-- | :-- |
| [01-what-a-container-is.md](modules/01-what-a-container-is.md) | Namespaces, cgroups, seccomp, overlayfs as orthogonal primitives; container versus VM boundary | OCI execution stack, shim handoff, shared page-cache behavior, non-Linux host virtualization | [Expert and Niche Boundary Cases](modules/01-what-a-container-is.md#expert-and-niche-boundary-cases): Daemon chain single point of failure; Namespace bitmask round-trip drift; Spawn ordering privilege race | [Study Cases](modules/01-what-a-container-is.md#study-cases-common-failure-modes-vs-production-practice): shim survival across daemon restart, shared page-cache noise, cross-OS bind-mount ownership |
| [02-linux-namespaces.md](modules/02-linux-namespaces.md) | Eight namespace types, clone/unshare/setns, PID namespace hierarchy, uid_map and gid_map | PID 1 signal immunity and zombie reaping, shell-form failure, user namespace subuid allocation, time and cgroup namespaces | [Expert and Niche Boundary Cases](modules/02-linux-namespaces.md#expert-and-niche-boundary-cases): keep-id maps one host identity; Unmapped host IDs collapse to overflow; Mapped range round-trip bijection | [Study Cases](modules/02-linux-namespaces.md#study-cases-common-failure-modes-vs-production-practice): nested PID namespace signal boundary, unshare does not move caller, time namespace wall-clock gap |
| [03-cgroups-v2.md](modules/03-cgroups-v2.md) | Unified hierarchy, no-internal-processes rule, memory and CPU controllers, PSI some versus full | CFS quota throttling, OOM distinction, systemd cgroup driver, memory.high fighting, writeback accounting | [Expert and Niche Boundary Cases](modules/03-cgroups-v2.md#expert-and-niche-boundary-cases): No-internal-processes EBUSY boundary; Unlimited and fractional cpu.max parsing; Quota ratio scaling linearity | [Study Cases](modules/03-cgroups-v2.md#study-cases-common-failure-modes-vs-production-practice): memory.high throttling without OOM, protected cgroup reclaim shift, host-wide OOM counter gap |
| [04-filesystems-and-storage.md](modules/04-filesystems-and-storage.md) | OverlayFS lowerdir, upperdir, workdir, merged; copy-up and whiteouts; ephemeral versus persistent storage | containerd snapshotters, SELinux volume labels, idmapped mounts, opaque directories, lazy-pull first-read costs | [Expert and Niche Boundary Cases](modules/04-filesystems-and-storage.md#expert-and-niche-boundary-cases): Upper layer precedence order; Deletion leaves lower bytes recoverable; Copy-up cost is paid once per file | [Study Cases](modules/04-filesystems-and-storage.md#study-cases-common-failure-modes-vs-production-practice): workdir filesystem boundary, opaque directory suppression, lazy-pull first access stall |
| [05-oci-image-spec.md](modules/05-oci-image-spec.md) | Content-addressable descriptors, image index, manifest, config, layer digest versus diff_id | OCI v1.1 subject and referrers, dual digest verification, SOURCE_DATE_EPOCH reproducibility, compression variants | [Expert and Niche Boundary Cases](modules/05-oci-image-spec.md#expert-and-niche-boundary-cases): Missing platform fails closed; Referrers keyed by subject with type filter; Digest determinism over arbitrary payloads | [Study Cases](modules/05-oci-image-spec.md#study-cases-common-failure-modes-vs-production-practice): recompression diff_id stability, platform variant mismatch, partial reproducibility with SOURCE_DATE_EPOCH |
| [06-oci-runtime-spec-and-runtimes.md](modules/06-oci-runtime-spec-and-runtimes.md) | OCI bundle config.json and rootfs, four lifecycle states, hooks, runc versus crun | Hook execution contexts, masked and read-only paths, shim v2 TTRPC, gVisor and Kata isolation trade-offs | [Expert and Niche Boundary Cases](modules/06-oci-runtime-spec-and-runtimes.md#expert-and-niche-boundary-cases): Invalid lifecycle transitions are rejected; Lifecycle order never reverses; crun memory and size advantage boundary | [Study Cases](modules/06-oci-runtime-spec-and-runtimes.md#study-cases-common-failure-modes-vs-production-practice): create hook abort, masked kernel paths, runtime density under churn |
| [07-oci-distribution-and-registries.md](modules/07-oci-distribution-and-registries.md) | Registry API endpoints, pull and push state machines, bearer token challenge, chunked upload | Cross-repo blob mounting, rate limits, referrers discovery, token expiry and pagination, Skopeo and ORAS workflows | [Expert and Niche Boundary Cases](modules/07-oci-distribution-and-registries.md#expert-and-niche-boundary-cases): Chunk offset and digest rejection; Cross-repository mount avoids transfer; Rate-limit boundary returns 429 | [Study Cases](modules/07-oci-distribution-and-registries.md#study-cases-common-failure-modes-vs-production-practice): token expiry during long pull, manifest before blobs, paginated tag listing |
| [08-building-images-dockerfile-and-buildkit.md](modules/08-building-images-dockerfile-and-buildkit.md) | Dockerfile exec versus shell form, COPY versus ADD, LLB DAG, cache keys, multi-stage builds | Cache mounts and secret mounts, remote caches, multi-platform builds, SOURCE_DATE_EPOCH, Buildah daemonless assembly | [Expert and Niche Boundary Cases](modules/08-building-images-dockerfile-and-buildkit.md#expert-and-niche-boundary-cases): Optimal layering preserves dependency cache prefix; Identical inputs produce identical cache keys; mtime exclusion from cache keys | [Study Cases](modules/08-building-images-dockerfile-and-buildkit.md#study-cases-common-failure-modes-vs-production-practice): timestamp stability versus output digests, remote cache trust boundary, pruned stage rot |
| [09-container-networking.md](modules/09-container-networking.md) | Network namespace, veth pairs, Linux bridge, DNAT and SNAT, embedded DNS | DOCKER-USER ordering, nftables backend, pasta versus slirp4netns, Netavark and Aardvark-DNS, network modes | [Expert and Niche Boundary Cases](modules/09-container-networking.md#expert-and-niche-boundary-cases): DOCKER-USER rules precede DNAT delivery; Rootless backend source-IP fidelity; Embedded DNS alias lookup and failover | [Study Cases](modules/09-container-networking.md#study-cases-common-failure-modes-vs-production-practice): default bridge lacks embedded DNS, xtables lock under churn, bridge broadcast flooding |
| [10-docker-vs-podman-buildah-skopeo.md](modules/10-docker-vs-podman-buildah-skopeo.md) | Daemonful versus daemonless execution, conmon supervision, socket compatibility, Podman pods | Quadlet generators, rootless subuid mapping, keep-id, Buildah and Skopeo, API version floor, BoltDB to SQLite migration | [Expert and Niche Boundary Cases](modules/10-docker-vs-podman-buildah-skopeo.md#expert-and-niche-boundary-cases): Daemon crash blast radius; Pod shared and isolated namespaces; Quadlet command and conmon pid-file guard | [Study Cases](modules/10-docker-vs-podman-buildah-skopeo.md#study-cases-common-failure-modes-vs-production-practice): minimum API version rejection, transient generated units, socket-activated cold start |
| [11-compose-in-depth.md](modules/11-compose-in-depth.md) | Compose specification, depends_on conditions, profiles, interpolation precedence, project namespaces | Multi-file deep merge, include directory contexts, Compose Watch, healthcheck start_interval, transition boundary to Kubernetes | [Expert and Niche Boundary Cases](modules/11-compose-in-depth.md#expert-and-niche-boundary-cases): Topological order respects every dependency edge; Cycles are flagged rather than half-ordered; Deep merge replaces command arrays and merges maps | [Study Cases](modules/11-compose-in-depth.md#study-cases-common-failure-modes-vs-production-practice): defaults leak secrets, watch sync versus manifest rebuild, start_interval probe frequency |
| [12-security-and-supply-chain.md](modules/12-security-and-supply-chain.md) | Capabilities, seccomp verdicts, AppArmor and SELinux, rootless execution, no-new-privileges | Capability sets, seccomp-BPF argument constraints, Distroless trade-offs, Cosign keyless verification, Rekor transparency log, SLSA provenance | [Expert and Niche Boundary Cases](modules/12-security-and-supply-chain.md#expert-and-niche-boundary-cases): Hardened baseline clears critical and high findings; Dangerous capability and unconfined seccomp detections; Seccomp argument constraints and all-checks cosign verification | [Study Cases](modules/12-security-and-supply-chain.md#study-cases-common-failure-modes-vs-production-practice): capability-set loss across execve, audit-only seccomp, Distroless kernel surface |

## Job-to-Be-Done Routes

- **Build a kernel-to-runtime foundation:** [01 What a Container Is](modules/01-what-a-container-is.md) → [02 Linux Namespaces](modules/02-linux-namespaces.md) → [03 cgroups v2](modules/03-cgroups-v2.md) → [04 Filesystems and Storage](modules/04-filesystems-and-storage.md). Use this when debugging container startup, OOM kills, or storage amplification.
- **Own the image supply chain:** [05 OCI Image Specification](modules/05-oci-image-spec.md) → [06 OCI Runtime Specification](modules/06-oci-runtime-spec-and-runtimes.md) → [07 OCI Distribution and Registries](modules/07-oci-distribution-and-registries.md) → [08 Building Images with Dockerfile and BuildKit](modules/08-building-images-dockerfile-and-buildkit.md) → [12 Security and Supply Chain](modules/12-security-and-supply-chain.md). Use this when designing builds, registries, signing, or vulnerability gates.
- **Operate containers and local stacks:** [09 Container Networking](modules/09-container-networking.md) → [10 Docker versus Podman, Buildah, and Skopeo](modules/10-docker-vs-podman-buildah-skopeo.md) → [11 Compose in Depth](modules/11-compose-in-depth.md) → [12 Security and Supply Chain](modules/12-security-and-supply-chain.md). Use this for rootless networking, service discovery, daemonless migration, and Compose stack design.
- **Prepare for CKAD and CKS container domains:** [02 Linux Namespaces](modules/02-linux-namespaces.md) → [03 cgroups v2](modules/03-cgroups-v2.md) → [05 OCI Image Specification](modules/05-oci-image-spec.md) → [08 Building Images with Dockerfile and BuildKit](modules/08-building-images-dockerfile-and-buildkit.md) → [11 Compose in Depth](modules/11-compose-in-depth.md) → [12 Security and Supply Chain](modules/12-security-and-supply-chain.md). Use the exam delta callouts inside each module and the question bank in `exams/`.

## Ownership Boundaries

The containers track owns Linux process isolation primitives (namespaces, cgroups v2, overlayfs, capabilities, seccomp), OCI image/runtime/distribution specifications, BuildKit and Buildah mechanics, rootless containers, Docker versus Podman architecture, and shared Compose stack conventions. Other tracks own the cross-cutting theory and application-specific realizations linked from module Continuity sections.

| Concept area | Owner track | Container track delta | Linked owner module |
| :-- | :-- | :-- | :-- |
| Linux processes, signals, namespaces, cgroups v2, overlayfs, seccomp | technologies/containers | Full treatment and executable models | This track |
| OCI image, runtime, and distribution specifications | technologies/containers | Full treatment and referrers models | This track |
| BuildKit, Buildah, rootless containers, Docker versus Podman | technologies/containers | Full treatment and hermetic tests | This track |
| Shared Compose stack conventions | technologies/containers | `examples/_compose` conventions and Compose mechanics | This track |
| Node PID 1, container images for Node, V8 heap limits | technologies/nodejs | Container runtime and kernel primitives underneath | [Node 14 Production Operations](../../technologies/nodejs/modules/14-production-operations.md#3-container-images-for-node) and [Node 10 V8 Memory](../../technologies/nodejs/modules/10-v8-memory-and-gc.md#7-heap-limits-in-containers) |
| Pods, CRI, volumes and CSI, PSS, health probes, graceful termination | technologies/kubernetes | Node-local container, runtime, storage, and network realization | [Kubernetes Module 04](../../technologies/kubernetes/modules/04-pods-and-workloads.md#1-formal-foundations-the-pod-as-the-atomic-unit-of-scheduling) |
| TCP/IP, NAT, DNS, Linux networking and firewalling | architecture/networking | Container bridges, embedded DNS, DOCKER-USER chain, rootless pasta | [Networking Module 14](../../architecture/networking/modules/14-linux-networking-ops.md#4-modern-firewalling-nftables--conntrack-mechanics) |
| Page cache, buffer pools, and storage engine I/O | architecture/data-systems | OverlayFS and cgroup writeback realization | [Data Systems Module 04](../../architecture/data-systems/modules/04-buffer-management-and-operating-system-io.md#1-operating-system-page-cache-versus-dbms-buffer-pool-the-double-buffering-dilemma) |
| PKI, JWT, token security, Sigstore and SLSA theory | architecture/security-identity | Container signature and capability implementation | [Security Identity Module 12](../../architecture/security-identity/modules/12-supply-chain-and-dependency-security.md#4-package-provenance-sigstore--slsa-framework) |
| CI/CD SBOM, Cosign, and SLSA pipelines | technologies/gitlab-ci | Registry referrers and runtime verification boundary | [GitLab CI Module 06](../../technologies/gitlab-ci/modules/06-supply-chain-security-sbom-cosign-slsa.md#4-keyless-sigstore-cosign-v3-architecture--oidc-federation) |

## Navigation Hygiene

- **Choose a route by goal.** Follow the Ordered Route for a complete systems foundation, or pick a Job-to-Be-Done route when you already know the failure domain. Every module links its previous and next neighbor so you can expand a targeted route without losing the ordering.
- **How to use Study Cases.** Read the Study Cases before touching a cluster or pipeline. Each case gives the naive assumption, the mechanism and observable signal, and a production practice with its trade-off. They are diagnostic training pairs, not additional reference material.
- **How to use Expert and Niche Boundary Cases.** Read these for on-call triage and design reviews. Each bullet names a trigger, an observable signal, a blast radius, and a containment rule. When the proof cites an exact test title, the assertion is hermetic and deterministic. When the proof says `non-executable — <reason>`, the boundary is documented from a specification or implementation detail that the hermetic suite does not directly assert; treat the reason and its prose anchor as the evidence, not a failing test.
- **What the validation commands mean.** `npm test` runs the hermetic test suite plus the TLA-ts bounded model checks. The root `proof-check`, `pseudocode-check`, `link-check`, `wrap-check`, `table-check`, `mermaid-check`, and `katex-check` commands validate the mastery contract, algorithm markers, and Markdown rendering rules. A passing TLA-ts check proves no stated invariant was violated inside the listed finite bounds; it is not a proof for all inputs.
- **When a test title appears in prose.** Only cite tests through their exact title pairing in Expert proofs. Run the full suite after reading about a failure mode so that the deterministic assertion, not a remembered result, confirms your understanding.
