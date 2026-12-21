# C2 Cloud verification review — technologies/aws, technologies/azure, technologies/gcp, technologies/cloudflare

Target: commit `eec404d9869fefb11a2f9b0a1b9f7a028c297b62` on `track/mastery-revitalization-2026-12`. Reviewer: independent Ember 1.1 cycle-2 verification. Scope: committed tree only for the four cloud tracks, verified clean (`git status --porcelain` empty, HEAD at the target commit) before inspection. Only this file was written; nothing was committed.

Counts: 6 findings — 0 blocker, 0 major, 6 minor. All seven cycle-1 cloud findings are verified fixed. No other blocker or major violation was verified in this slice.

## Cycle-1 fixes verified resolved

- C1-CLOUD-01 (Cloudflare scoring key): the four complete-key rows now read `B, C`, `A, B`, `A, C`, and `A, B` at `technologies/cloudflare/exams/cloudflare-architectural-interview.md:1412`, `:1429`, `:1443`, and `:1460`, matching the per-question answers; an independent parse of every complete and mock key row in all six banks (AWS 65 rows, AI-200 110, AZ-104 125, AZ-305 115, ACE 130, Cloudflare 95) found 0 answer mismatches against the per-question answer blocks.
- C1-CLOUD-02 (Azure ServiceBus mutant): symbol-level diff of `ServiceBusQueueBug` in `technologies/azure/examples/tla/negative/mutants/06-servicebus-lock-bug.ts` against `ServiceBusQueue` in `technologies/azure/examples/lib/azure-state.ts` now shows only the seeded-bug comment, `deliveryCount >= 1` in place of `deliveryCount >= this.maxDeliveryCount`, and the `Bug` class-name suffix; the array-based `seenMessageIds`, the pipe-joined dedupe key, and `receiveSession` are all present as in the lib.
- C1-CLOUD-03 (Azure TLA coverage and triage): the four named classes are now modeled — `VersionedBlobStore` (`technologies/azure/examples/tla/07-blob-etag-preconditions.tla.ts`), `LogicalPartition` (`technologies/azure/examples/tla/08-logical-partition-quota.tla.ts`), `HierarchicalPartitionCollection` (`technologies/azure/examples/tla/08-hpk-partition-isolation.tla.ts`), and `CosmosThroughputPool` (`technologies/azure/examples/tla/08-cosmos-throughput-cap.tla.ts`) — each with a faithful seeded-bug mutant (class diffs verified to be the single seeded change plus comment and `Bug` rename), moved into the node-builtin-free `azure-state.ts` and re-exported from `azure-models.ts`; `.agents/reviews/azure.md:57` now correctly claims 10 positive + 10 negative specs and the triage sentence at `:59` no longer names the four classes. The moved pure-JS SHA-256 was spot-checked against `node:crypto` (ETags and `locatePartition` agree on sampled one-block and multi-block inputs).
- C1-CLOUD-04 (GCP ACE domain ranges): `technologies/gcp/exams/ace.md:1328-1331` now enumerate the exact per-domain ID lists with counts 13/20/19/13; a parse against the `### Q-ACE-…` header domains confirms each row's IDs belong to exactly the named domain.
- C1-CLOUD-05 (AI-200 mock selection): `technologies/azure/exams/ai-200.md:1320` now enumerates 11 container IDs (`Q-AI200-001` to `Q-AI200-003`, `Q-AI200-005` to `Q-AI200-008`, `Q-AI200-010`, `Q-AI200-011`, `Q-AI200-013`, `Q-AI200-014`), exactly the 11 container items in the mock scoring key at `:1330-1340`; the other three selection rows enumerate 16, 12, and 11 items as claimed (50 total).
- C1-CLOUD-06 (Cloudflare Node pin): `technologies/cloudflare/.mise.toml:4` is now `node = "26.15.1"` and `technologies/cloudflare/mise.lock` records `specifiers = ["26.15.1"]`, matching the claim at `.agents/reviews/cloudflare.md:131`.
- C1-CLOUD-07 (Cloudflare pipeline order): the routed-Worker-before-cache order now reads consistently at `technologies/cloudflare/modules/01-edge-model-and-request-lifecycle.md:19` and `:289`, `technologies/cloudflare/STUDY-PATH.md:37` and `:64`, and `technologies/cloudflare/README.md:11`; no `WAF → Cache → Worker` ordering remains in the track.

## Gates re-run at HEAD (scoped, all pass)

- Root checkers over the four tracks: `proof-check` 46 modules 0 issues; `pseudocode-check` 4 tracks 0 issues; `heading-check` 72 files 0 duplicates; `wrap-check` 0; `link-check` 1656 links 0 broken and 0 to pending tracks; `table-check` 210 tables 0 failing; `mermaid-check` 235 diagrams 0 failing; `katex-check` 242 expressions 0 failing; `svg-check` 1 file passed.
- `check-questions` per bank file: SAA-C03 65, AI-200 60, AZ-104 65, AZ-305 65, ACE 65, Cloudflare 65 questions, 0 schema issues each (sequential IDs, Ref anchors, allowlisted official-doc hosts, mock sections with scoring keys, and per-domain counts of at least 5 all enforced by the strengthened checker).
- `tla-check` per track: AWS 8 positive + 8 negative, Azure 10 + 10, GCP 4 + 8, Cloudflare 8 + 9, all 0 issues (including the strengthened mutant-fidelity, Bounds/Unmodeled, and anchor checks from the crosscut resolution).
- Track suites via each track's pinned `mise exec -- npm test`: AWS 42 tests pass, Azure 62 pass (plus `test:integration` picking up the Azurite suite and skipping cleanly without Azurite), GCP 48 pass, Cloudflare 15 unit + 2 workerd pass, each chaining its `test:tla` green; `typecheck`, `lint`, and `fmt:check` pass in all four tracks.
- Structural recounts: mastery layers present in all 46 modules (Study Cases 42 AWS / 30 Azure / 29 GCP / 36 Cloudflare with no duplicate case titles in any track; Expert bullets 42 / 37 / 30 / 35), pseudocode markers 15 / 10 / 14 / 9 resolving to lib exports, no Beginner/Medior/Senior tier labels, no test-file citations inside Study Cases sections, and no absolute local paths or secrets in tracked cloud files (the documented AWS example key at `technologies/aws/examples/02-s3-presigned-sigv4.test.ts:7` is the standard published example value, not a credential).

## Findings

### C2-CLOUD-01 — minor — AWS review file contains the operator's real email address in tracked content

- Location: `.agents/reviews/aws.md:116`.
- Evidence: line 115 claims a personal-email scan found 0 leaks, and the next line records the commit author identity as a literal name plus email address (address redacted in this review). A `git grep` for email-shaped strings over the four tracks and their review files returns this as the only non-placeholder address; every other hit is an `example.com`, `corp.internal`, or service-account placeholder.
- Contract: `AGENTS.md` Multi-Agent Workflow rule 6 (never commit e-mail addresses) and rule 7 (the operator's e-mail is permitted in local commit metadata only and must never appear in tracked file contents).
- Exact fix: replace the parenthetical at `.agents/reviews/aws.md:116` with the address-free wording `the operator git identity`, keeping the 0-trailers claim, then re-run the scoped email grep expecting only placeholder domains.

### C2-CLOUD-02 — minor — Azure StorageAccountNameRegistry is a stateful invariant-bearing class with no TLA spec and no honest triage

- Location: `technologies/azure/examples/lib/azure-models.ts:1257`; `.agents/reviews/azure.md:59`.
- Evidence: the class holds persistent state (`private taken = new Set<string>()` at `:1258`), enforces a global-uniqueness invariant (`NameAlreadyTaken: storage account DNS is global` at `:1265`), and is exercised by the hermetic test at `technologies/azure/examples/06-storage-sas-and-durability.test.ts:23-28`, yet no spec under `technologies/azure/examples/tla/` imports it (all ten positive specs import only `azure-state.ts` classes), while the triage sentence at `.agents/reviews/azure.md:59` classifies the `azure-models.ts` helpers as pure stateless evaluators or crypto-dependent helpers whose stateful semantics are covered by the listed specs — the registry's semantics are covered by neither.
- Contract: `AGENTS.md` §9 Bounded Model Checking — stateful invariant-bearing data structures get TLA-ts specs importing the exact implementation, and `tla: not applicable` triage is reserved for pure arithmetic estimators, type-level tests, and UI examples with no finite state machine.
- Exact fix: move `validateStorageAccountName` and `StorageAccountNameRegistry` into `azure-state.ts` (re-exported from `azure-models.ts`, following the cycle-1 pattern for the other four classes), add a positive + negative spec pair (valid register succeeds, duplicate returns `NameAlreadyTaken` without mutating the registry, invalid name rejected; mutant allows the duplicate through), and update the counts at `.agents/reviews/azure.md:57`, the modeled list at `:58`, and `technologies/azure/STUDY-PATH.md` from ten specs to eleven.

### C2-CLOUD-03 — minor — Azure logical-partition spec Bounds omit the 20 GB full-limit write

- Location: `technologies/azure/examples/tla/08-logical-partition-quota.tla.ts:1` and `technologies/azure/examples/tla/negative/08-logical-partition-quota-violates-invariant.tla.ts:1`, versus the action at `technologies/azure/examples/tla/08-logical-partition-quota.tla.ts:40-42`.
- Evidence: both Bounds lines enumerate only "writes of 2 GB, 19 GB, and 1 byte", but the reachable `fillToLimit` action writes `LOGICAL_PARTITION_LIMIT_BYTES` (the 20 GB ceiling itself) and `overflowWithOneByte` depends on that state; the 20 GB write size is a finite domain value the Bounds header must list.
- Contract: `AGENTS.md` §9 — every positive spec's `// Bounds:` comment lists each finite domain, and a passing run is evidence only inside the enumerated domains.
- Exact fix: change both Bounds lines to "writes of 2 GB, 19 GB, the 20 GB full limit, and 1 byte", then re-run `node tools/tla-check/run.mjs technologies/azure/examples/tla` expecting 10 positive + 10 negative, 0 issues.

### C2-CLOUD-04 — minor — Azure review modeled-specs list still names only the original six specs

- Location: `.agents/reviews/azure.md:58`, contradicting `:57` in the same file.
- Evidence: `:57` correctly claims 10 positive + 10 negative specs including the four new classes, but `:58` lists only `06-apim-token-limit`, `06-servicebus-lock`, `07-geo-failover`, `08-cosmos-consistency`, `09-keyvault-soft-delete`, and `09-keyvault-throttle`; the four specs added in `eec404d` (`07-blob-etag-preconditions`, `08-logical-partition-quota`, `08-hpk-partition-isolation`, `08-cosmos-throughput-cap`) are missing from the modeled list a reader uses to audit coverage.
- Contract: `AGENTS.md` §9 (triage and modeled-spec records in `.agents/reviews/<track>.md` must describe the actual specs) and the general rule that review records must not carry stale counts.
- Exact fix: append the four missing spec names to the list at `.agents/reviews/azure.md:58`.

### C2-CLOUD-05 — minor — Cloudflare test scripts select suites by numeric and fixed-name globs with no unmatched-file guard

- Location: `technologies/cloudflare/package.json:9-10`.
- Evidence: `test:unit` runs `examples/0[1-5]*.test.ts` and `test:workerd` runs the single fixed file `examples/06-workerd-bindings.test.ts`; every current file is matched (01–05 unit, 06 workerd), but a future hermetic `examples/07-*.test.ts` matches neither glob, so the chained `npm test` at `:8` stays green without ever running it — the same latent mechanism the crosscut resolution removed from Azure by migrating it to `tools/test-glob/run.mjs` with declared globs at `technologies/azure/package.json:8`.
- Contract: `AGENTS.md` Topic Depth rule 3 — hermetic tests belong in `test` and service-dependent tests in `test:integration`, split by test kind robustly rather than by numbering, so a green run actually executed every suite.
- Exact fix: declare name-based unit/workerd globs in `technologies/cloudflare/package.json` (for example unit as all `examples/**/*.test.ts` except the workerd binding suite, workerd as the `*workerd*` suite) and chain the test-glob guard so `npm test` fails when any `examples/**/*.test.ts` file is matched by neither script or by both.

### C2-CLOUD-06 — minor — AWS exam inventory sentence asserts dedicated DVA-C03/SAP-C03 banks that do not exist

- Location: `technologies/aws/exams/README.md:48`; directory listing of `technologies/aws/exams/` shows only `README.md` and `saa-c03.md`.
- Evidence: the bullet correctly states that DVA-C03 and SAP-C03 objectives are covered through the 14 modules and drills, then adds that dedicated question banks for both exams "follow the SAA-C03 question bank schema" — but no `dva-c03.md` or `sap-c03.md` file exists for that sentence to describe, unlike the honest GCP equivalent at `technologies/gcp/exams/README.md:48`, which claims only module and drill coverage for PCA.
- Contract: `AGENTS.md` Certification and Exam Coverage — the inventory must state the actual banks; a learner following the sentence looks for two bank files that are not there.
- Exact fix: delete the final sentence at `technologies/aws/exams/README.md:48`, or reword it to state explicitly that no dedicated DVA-C03 or SAP-C03 banks exist in this directory and coverage is through the modules and drills named in the same bullet.

## Top findings

No blocker or major remains: all seven cycle-1 cloud findings verified fixed and every scoped gate and suite re-runs green at `eec404d`. The six minors are the tracked-content email at `.agents/reviews/aws.md:116`, the unmodeled stateful `StorageAccountNameRegistry` omitted from Azure's TLA triage, the incomplete Bounds line in the new Azure logical-partition specs (positive and negative), the stale six-item modeled-specs list at `.agents/reviews/azure.md:58`, Cloudflare's unguarded numeric test globs at `technologies/cloudflare/package.json:9-10`, and the nonexistent-bank sentence at `technologies/aws/exams/README.md:48`.

## Resolution (integrator, cycle 3)

All cycle-2 findings in this lane were verified fixed in [mastery-fanout-c3-cloud.md](./mastery-fanout-c3-cloud.md); see its cycle-2 disposition for the per-finding evidence and final gate state.
