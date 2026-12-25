# Instagram queue: Tools, Cloud, Security and Languages (sources 67–115)

## Method and scope

- Capture method and limits are as in [`ig-q-ai.md`](ig-q-ai.md#method-and-scope). All sources of this lane were captured. Sources 94, 107 and 115 joined this lane after their topics were known.
- Comparison: module bodies of the owning tracks were searched by term and synonym. Long decks (103, 107, 109, 111, 113, 115) were compared by their headings, not line by line. Primary sources below are still to be verified.

## Sources

| No. | Format | Captured | Topics | Disposition |
| :-: | :-- | :-: | :-- | :-- |
| 67 `Dg_woWxiEmP` | carousel, 4 | yes | Fifteen DevOps tools from Git to AWS | Covered: containers M08, gitlab-ci M02, kubernetes M12, argocd M02, terraform M01, observability M02, M05, M11, aws. Ansible and Backstage are not taught; see out of scope |
| 74 `DgXMcpEv4M8` | 1 image | yes | Fifteen Kubernetes objects and ideas | Covered: kubernetes M01–M11 |
| 75 `DhU1cvdsdJA` | reel | caption and poster | Sign-in checks ordered by cost: password, lockout, CAPTCHA, codes, app, push, passkey, hardware key, backup key | Factors covered: security M03, M09; gaps G1, G2 |
| 81 `DhR3P3sPGl1` | reel | caption and poster | Nine mobile interface patterns | Web UI vocabulary covers some (css M15, system-design M30); gap G8 |
| 84 `DhQKd-rCNpC` | carousel, 13 | yes | AWS services for beginners, shared responsibility, practices, learning path | Covered: aws M03–M09, cloud-foundations M01 |
| 89 `DhQvqUfMMUk` | reel | caption and poster | 24 attacks: web, network, people, malware, passwords | Web and supply attacks covered: security M11, M12, M15; password spraying only in `exams/sy0-701.md`; gap G6 |
| 91 `DhLCfb0yRKS` | reel | caption and poster | Terraform keywords, workflow, commands, layout | Covered: terraform M01–M07 |
| 94 `DhUZKZjIUvU` | carousel, 16 | yes | FastAPI notes: routing, Pydantic, dependencies, auth, CORS, database, errors, async, uploads, WebSockets, tests, deployment | Covered: fastapi M01–M13 |
| 103 `DhKzK75H7EV` | carousel, 18 | yes | DevOps scenarios: pipeline, bad merge, container, CrashLoopBackOff, EC2, drift, disk full, CPU, rollback, leaked keys, load balancer, deployment strategy | Mostly covered: gitlab-ci M02 and M07, kubernetes M13, containers M09, terraform M09, argocd M09, observability M10; gaps G5, G7. Jenkins is comparison only |
| 105 `DhNbZrtElug` | carousel, 5 | yes | Four Kubernetes production problems and commands | Covered: kubernetes M05, M13 |
| 107 `DhM8B2BksPj` | carousel, 16 | yes | React code snippets: JSX, props, state, effects, hooks, router, context, reducer, performance | Core covered: react M01–M05, M08, M10, M12; router is out of scope by the register |
| 109 `DhKgyFImvwz` | carousel, 20 | yes | 50 production scenarios: React, Node.js, database, caching, sign-in, security, deployment | Read in full. Covered: react M10, nodejs M02, M08 and M13, postgres M08–M11, system-design M05, M08 and M10, observability; no new gap |
| 111 `DhPafBCmdmF` | carousel, 9 | yes | DevOps problems step by step: Jenkins, pods, images, disk, certificates, network, secrets, rollback | Same as 103; gap G5 |
| 112 `DhPMv7IiD1s` | carousel, 2 | yes | Twelve Python features from `match` to `TaskGroup`, `batched`, `override` | `except*` and `TaskGroup` covered; gaps G3, G4 |
| 113 `DhNSFWDEhvJ` | carousel, 18 | yes | Docker architecture, images, builds, lifecycle, storage, networking, Compose, security, cleanup | Covered: containers M01–M12 |
| 115 `DhQNUD2khti` | carousel, 16 | yes | Networking notes: models, addressing, subnets, Ethernet, TCP and UDP, application protocols, routing, devices, security, wireless, troubleshooting | Covered: networking M01–M14 |

## Ranked gaps

| Rank | Gap | Owner and place | Suggestion | Primary source to check |
| :-: | :-- | :-- | :-- | :-- |
| G1 | Account recovery is not taught: reset tokens, recovery codes, backup authenticators, and recovery as the weakest sign-in path | security-identity M09 (or M03) | Add the reset-token rules, loss of the only passkey, and a negative test for token reuse and user enumeration. | NIST SP 800-63B-4; OWASP Forgot Password Cheat Sheet |
| G2 | Online guessing controls are only mentioned: throttling, lockout trade-off, CAPTCHA limits, email codes and magic links | security-identity M03 | Add one comparison of controls with the denial-of-service risk of hard lockout. Do not use the cost numbers of the source. | NIST SP 800-63B-4 (rate limiting); OWASP Authentication Cheat Sheet |
| G3 | Structural pattern matching is never taught; it appears only in the version history | languages/python (M02 or M03) | Add `match` with class and mapping patterns, guards, and the capture-name trap. | PEP 634 and PEP 636; Python 3.15 language reference |
| G4 | `itertools.batched` and `pairwise`, `typing.override`, and the `lstrip` character-set trap are absent | languages/python (M04, M06) | Add short examples with one failing and one correct `removeprefix` case. | Python 3.15 documentation: itertools, typing, str |
| G5 | No triage path for a full disk: space against inodes, deleted files still open, log and image growth | containers M04 (or networking M14 operations) | Add one short command sequence with the signal each command gives. | Linux man pages: df, du, lsof; Docker `system df` documentation |
| G6 | Pretexting, baiting and rogue access points (evil twin) are absent, although the security-identity track prepares for Security+; password spraying is only in the exam bank | security-identity M15 and `exams/sy0-701.md` | First check the exam objectives, then add short entries and one question. Tailgating is physical security and stays out. | CompTIA SY0-701 exam objectives |
| G7 | Undoing a merged bad change (`git revert -m` and the later re-merge problem) is not taught | gitlab-ci M07 rollback section | Add a short note. A Git module would need operator approval. | git-revert documentation |
| G8 | Mobile pattern names (bottom sheet, pull to refresh, tab bar, speed dial) are missing from the UI vocabulary | css M15 | Optional. Add only the terms with a web realisation. | Material Design and Apple Human Interface Guidelines |

## Earlier decisions

Standalone Jenkins and routers are already recorded as out of scope in [`out-of-scope-register-2026-12.md`](out-of-scope-register-2026-12.md). The register holds no decision against G1–G8.

## Out of scope

- Ansible, Backstage and a Jenkins track: no owning track; a new module needs operator approval.
- Routers and third-party React libraries (source 107), physical security (tailgating).
- Gated PDFs, comment offers, engagement text and cost or price figures without a primary source.
