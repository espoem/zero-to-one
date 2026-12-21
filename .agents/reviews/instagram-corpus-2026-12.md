# Instagram Corpus Synthesis — Review Record (56 Sources)

Branch: `track/instagram-corpus-2026-12` · Date: 2026-12-20

## Provenance (who produced what)

- **Primary author/integrator:** OpenCode (DeepSeek V4.1 Flash) — browser capture orchestration, OCR/transcription pipeline, disposition integration, new Python module, AI/System Design/Networking/DSA deltas, executable proof integration, study-path IA pages, final gates.
- **Research swarm (Ember 1.1, `opencode-go/muse-ember-1.1`):** ten read-only/note-writing lanes produced paraphrased extraction and coverage evidence: lane A sources 01-06, B 07-12, C 13-15, D 16, E 17-18, F 19-20, G 21-33, H 34-44, I 45-50, J 51-56. Notes: `.agents/research/ig-lane-a.md` through `ig-lane-j.md`. The primary read the notes and spot-verified dispositions before editing; no lane prose was copied into learner modules.
- **Visual and IA reviewer (Antigravity Helium via `agent-hub-http` `antigravity`):** review completed 2026-12-20 (task identifier kept session-only); reported 5 blockers, 9 majors, 3 minors. Direct OpenRouter attempt was blocked by a per-key limit; the agent-hub Antigravity backend succeeded.
- **Curriculum architecture consultant (Claude via `agent-hub-http` `claude-sub` advisor):** review completed 2026-12-20 (task identifier kept session-only); verdict "fix findings 1-4 before committing; keep the navigation-layer approach and do not move or renumber any module files". Direct OpenRouter attempt was blocked by the same per-key limit; agent-hub succeeded.
- **Interactive visual artifact:** rendered in the operator's session diagram directory as `ai-systems-walkthrough.html` (source beside it), using the visual-explainer kit; render check reported no problems (`2 figures · 1 flow · 174 prose words outside figures`). It is a session deliverable, not a tracked repository file.

## Capture record

- 56 operator-supplied Instagram URLs captured individually via the `browse` relay in a real Edge browser session on 2026-12-20: 56 manifests, 372 slide images OCR'd with LiteParse, 28 videos converted to 16 kHz mono audio and transcribed locally with faster-whisper `small.en` where speech existed. Raw media/OCR/transcripts remain in the untracked session capture directory.
- Anonymous download attempts had failed (`yt-dlp` "No video formats found"; `webfetch` returned only "Instagram"); the browser session required no login or Instagram credentials.
- Source integrity caveats are preserved per row in `.agents/research/instagram-corpus-2026-12.md` and the lane notes; gated PDFs/DM material is not treated as evidence.

## Helium visual/IA findings and resolutions

| # | Severity | Finding | Resolution |
| :-: | :-- | :-- | :-- |
| 1 | Blocker | FastAPI module cross-track links resolved under `languages/`; middleware order inverted; §1 diagram misplaced lifespan and return boundaries | Fixed three links to `../../../architecture/...`; documented reverse registration (last registered is outermost); rewrote lifecycle diagram with process lifespan, validation short-circuit, dependency setup/teardown, and outward response path |
| 2 | Blocker | Literal `;` in a sequence note and misleading background-task lifeline | Replaced with `#59;`; renamed participant to "Same-process background task" and added same-worker-process note |
| 3 | Blocker | AIE §5.2 appeared before §5.1 | Moved Corrective RAG below Text-to-SQL; order is now §5.1 then §5.2 |
| 4 | Blocker | Recommendation-funnel text conflated pre-rank (`1,000` inputs) with heavy ranker (`200` inputs) | Clarified `~23.15M` pre-rank evaluations/s and `~4.63M` multi-task ranker scores/s; updated executable assertions |
| 5 | Blocker | System Design study path claimed 33 modules and crammed 19 modules into one Stop | Corrected to 31 modules; Stop 7 split into a practice shelf with core scaling/patterns, AI/security, vocabulary, and canonical-design picks; Stops 1-6 remain one-sitting chunks |
| 6 | Major | No dependency-lifetime diagram; teardown timing ambiguous | Added sequence diagram separating process-scoped lifespan from request-scoped yield setup/teardown; qualified teardown ordering |
| 7 | Major | Routing diagram mixed two configurations with impossible branch | Split into correct-order and buggy-order subgraphs; buggy case returns 422 with no fall-through |
| 8 | Major | Sync/async diagram blurred cases and omitted blocking anti-pattern; `Loop` alias shadows Mermaid keyword | Rewrote as three labelled cases (async I/O, bounded threadpool, blocking-in-async anti-pattern); renamed participant alias to `EL` |
| 9 | Major | Circuit-breaker diagram lacked entry state, excess-probe policy, and reset labels | Replaced with LR flow from Start with cooldown-on-admit, excess-probe fail-fast, probe-failure restart, and success reset labels |
| 10 | Major | Recommendation funnel diagram lacked latency splits, Serve node, and feature-logging path | Added stage latency/cardinality labels, Serve node, and dashed async feature/impression log branch |
| 11 | Major | Tool-pair compaction claim implied a test that did not exist; memory diagram read-only; ASCII topology narrow | Added real property test in `examples/06-production-patterns-and-invariants.test.ts`; updated reference/counterexample; added write-back/distill edges; kept ASCII as top-level overview paired with the new topology row |
| 12 | Major | Both STUDY-PATH pages leaked `.agents/` research links to learners | Removed corpus/maintenance sections from both learner pages; provenance now lives only in this record and the research dossier |
| 13 | Major | Unlinked module references, non-runnable proof names, and crash-course wording implied tests diagnose the reader | Added runnable commands/directory note, linked module/owner references, replaced "new proof suite examples/06" with full linked filename, changed crash-course self-check to Interview Drills with tests framed as worked proofs |
| 14 | Major | CRAG paragraph packed four regimes and lacked a gate visual; proof scope implied multi-retry | Added gate Mermaid flowchart, extracted four-regime comparison table, split explanation, and stated the test proves the one-fallback-hop case plus gate property |
| 15 | Minor | FastAPI reading path commands were not copy-pasteable; "statistical HTTP semantics" typo; dense §6.3 | Replaced with `-k` commands and run directory, fixed to "canonical", split §6.3 into Uploads/Streaming/WebSockets bullets |
| 16 | Minor | "Polyhierarchical" jargon, tall duplicate Mermaid chains, typo "still-working invariants" | Renamed to "Role-Based Routes", switched both route diagrams to horizontal LR, fixed wording, added note explaining Stop 3 before Stop 4 |
| 17 | Minor | New M08 proof/checklist and M09 drill lacked symmetry rows | Added M08 proof-map row and checklist item; appended M09 Q9 with funnel sizing/scoring answer |

## Opus curriculum-architecture findings and resolutions

| # | Finding | Resolution |
| :-: | :-- | :-- |
| 1 | Broken FastAPI cross-track links failed link-check | Fixed all three to `../../../architecture/...`; root link-check is clean |
| 2 | System Design study path contradicted itself (31 vs 33 modules, one-sitting Stop 7, cryptic Stop 3 phrase and proof list) | Rewrote `STUDY-PATH.md`: 31 modules, Stop 7 practice shelf, corrected wording/proofs, added Stop 3-before-4 explanation |
| 3 | AI study path gave two start orders; Stage 1 proof mismatch; crash course implied passing tests measure knowledge | Added just-in-time prerequisite note for SD M25/M14 §6; Stage 1 uses Module 01 Interview Drill and defers RAG proof to Stage 2; crash course now uses drills as self-checks and tests as worked proofs |
| 4 | Ownership gaps for circuit-breaker state machine and LLM gateway taxonomy | Added `.agents/OWNERSHIP.md` rows for circuit-breaker composition (SD M08 §5.3) and LLM-gateway capability taxonomy vs API gateway (AIE M06 §2), with owner/cross-link boundaries |
| 5 | Maintainer notes inside learner pages; test file named after source; "Information Architecture"/"Polyhierarchical" headings | Removed `.agents/` sections from study paths; renamed proof file to `architecture/system-design/examples/25-circuit-breaker-and-recommendation-funnel.test.ts` and updated references; renamed headings to plain goals |

## Ownership and duplication gate

- New module registered: `languages/python` Module 15 (FastAPI/ASGI/Pydantic service patterns) in `.agents/OWNERSHIP.md`.
- Recommendation-feed funnel composition registered in `.agents/OWNERSHIP.md` under `architecture/system-design` M09; circuit-breaker composition and LLM-gateway taxonomy registered as above.
- Corrective RAG added to the AIE M02-M03 ownership row; no existing concept was duplicated.
- Research-gated items were not authored, including enterprise/CCNP networking, data-engineering pipelines, S3 operational surface, proxy-vs-VPN table, artificial-neuron sigmoid/LIF contrast, defender Linux triage card, AWS Route 53/CloudFront, FDE role, free course/certificates, CI/CD DORA/GitHub Actions deltas, chart-selection thresholds, DSA sweep-line/LCA/tree-DP micro-deltas, Singleton row, and SQL analytics/gaps-and-islands deltas. Each remains in the dossier with required primary sources.

## Verification gates after fixes

- `languages/python`: `mise exec -- uv run pytest` 92 passed; `mypy examples` clean (15 source files); `ruff check .` clean; `ruff format --check .` clean.
- `architecture/ai-engineering`: `mise exec -- npm test` 33 passed (10 suites, including tool-pair compaction and new production-pattern proofs); typecheck, lint, fmt:check exit 0.
- `architecture/system-design`: `mise exec -- npm test` 157 passed (40 suites, including circuit-breaker/funnel proofs); typecheck, lint, fmt:check exit 0.
- `algorithms/dsa`: `mise exec -- npm test` 118 passed (22 suites, including elementary-sort proofs); typecheck, lint, fmt:check exit 0.
- Repo root `npm run check`: exit 0 — fmt:check clean; oxlint clean; wrap 0 wrapped lines in 0 files; tables 2522/0 failing; links 8859/0 broken/0 pending; Mermaid 1264/0 failing; KaTeX 13983 expressions across 673 files/0 failing; headings 0 duplicates; questions 2771 audited/0 schema issues across 39 files; SVG 230 passed.
- Visual explainer render: `✓ Visual check: no problems · smallest label 12.01px at 390, 14.29px at 1280`; 2 figures, 1 flow.

## Limitations and verification notes

- **Think-aloud and diary studies were not run with human participants.** The cognitive review was a heuristic/cognitive walkthrough performed by the Helium and Opus reviewers against the study paths and diagrams; findings 1-5 and majors 6-14 were fixed in the same pass. A human think-aloud or diary study should be scheduled before the next major IA revision rather than inferred from this pass.
- **Unverified social-post quantities are not taught as facts.** Illustrative cost multipliers (`×1`–`×100`), effect sizes (`+90.2%`, `NDCG` deltas), gated course/certificate claims, and OCR/ASR-mangled numbers remain labeled or excluded; proofs use derived formulas and explicit assumptions.
- **Raw media is untracked and publicly accessible only via browser capture.** Re-running capture later requires a live browser session; the tracked research notes preserve URLs and caveats.
- **Some pages were partially captured or gated:** source 01 pagination/Q071-080, source 14 Part 2, source 15 answers, source 19 Days 5/11-12, and video-generation/course PDFs. No missing content was reconstructed from imagination.

---

## Follow-up pass (2026-12-20): fanout review, deferred items, and final gates

### Ember 1.1 fanout review (five read-only reviewers)

Five independent Ember 1.1 reviewers audited the first-pass commit `c5202f7` against module bodies, tests, AGENTS.md, and ownership. Reports: [`ig-followup-fanout-python.md`](ig-followup-fanout-python.md), [`ig-followup-fanout-aie.md`](ig-followup-fanout-aie.md), [`ig-followup-fanout-sd.md`](ig-followup-fanout-sd.md), [`ig-followup-fanout-net-dsa.md`](ig-followup-fanout-net-dsa.md), [`ig-followup-fanout-trace.md`](ig-followup-fanout-trace.md).

| Slice | Findings reported | Resolution |
| :-- | :-- | :-- |
| Python Module 15 | 1 blocker, 6 majors, 5 minors | Added and locked `python-multipart 0.0.37` and `uvicorn 0.58.0`; raised dependency floors to verified pins; qualified `response_model` with the direct-`Response` bypass and added a negative test; corrected the 422 dependency-lifecycle and background-before-teardown ordering (code, prose, diagrams, tests); corrected Starlette `1.11.2` CORS wildcard-credential reflection and added header tests; added upload/streaming/WebSocket/background/CORS/single-fault tests; added five FastAPI exam questions (`Q-PYTHON-076`–`080`) and aligned exam inventory; documented version ranges/history and the security-identity pin delta; aligned drill markup and typing; corrected reading-path commands. |
| AI Engineering | 6 majors, 6 minors | Corrected CRAG to the paper's three-way model (Correct strip refinement, Ambiguous refined-internal + external search, Incorrect discard/fallback; production abstention labelled as adaptation) and expanded tests to all branches, boundaries, multi-retry and citation subset; added bounded evaluator-optimizer loop mechanics/failure modes with executable loop; hardened tool-pair compaction for trailing pending/parallel batches, duplicate/out-of-order rejection, last-1 counterexample and property tests; labelled independent-vs-paired sample sizing, added McNemar paired formula/workings and stochastic variance caveat; renamed the call-count table as illustrative and fixed the blended/escalation cost formulas and validation; clarified gateway taxonomy vs M25/M14 mechanisms; fixed exam inventory/questions (`Q-AIE-071`–`075`) and matrix rows; added drills, README/STUDY-PATH fixes, CRAG glossary/M09 term, and the agent context-growth formula. |
| System Design | 4 majors, 9 minors | Rebuilt the circuit breaker with generation-scoped permits, idempotent `complete`, stale-generation handling, probe deadlines, cross-generation concurrency bound and config validation, with regression/property tests; corrected lazy-HALF-OPEN and consecutive-failure wording; relabelled funnel `190 ms` as stage-budget caps (not p95), added spec validation/shortfall reporting and tests; demoted the cost ladder to a qualified heuristic with correct links; added the SOAP branch/paragraph; fixed STUDY-PATH direct module links and anchor wording; updated README syllabus and ownership boundaries. |
| Networking + DSA | 5 + 7 findings (majors in quicksort row, wrong TimSort reference, proof coverage, drills/exams) | Added `TRACE`/`CONNECT` and status/URI caveats/glosses + drill/exam question (`Q-N10-009-076`); fixed randomized-quicksort worst-case row, TimSort reference, selection pseudocode guard, table column labels; added parameterized exact counts, deterministic edges, inversion property, selection swap bounds; added sweep-line/LCA/Word-Break/tree-DP sections and `examples/05b`; added drills and `Q-DSA-081`/`082`; updated matrices/inventory. |
| Cross-cutting traceability | 6 majors, 10 minors | Added lanes I/J to dossier index; reconciled gated/out-of-scope matrix rows and added omitted gated sub-items; removed learner-facing corpus provenance/jargon and unverified SDK marker; updated dossier, ownership, status counts, and review addendum; sanitized session placeholders and dropped session-only task IDs; fixed lane-B checklist attribution and DSA proof mention. |

### Independent Helium and Claude review passes

- **Antigravity Helium visual/IA review of the deferred content deltas** (completed 2026-12-20; task ID session-only) found 0 blockers, 2 majors, 8 minors: learner-facing source leaks in the Linux triage card, a stale MTTR label and RWR cluster-table column, authoring-rule leaks in CSS/ML/Postgres prose, a duplicate word, an orphaned OAC sentence, an imprecise CONNECT visibility label, a dense encryption paragraph, and a detached GitLab CI subheading. All were fixed before commit.
- **Claude (`claude-sub`) review of learner-facing follow-up changes** (completed 2026-12-20; task ID session-only) found 0 blockers, 3 majors, 8 minors: FastAPI response-path order, CRAG paper fidelity, evaluator-optimizer oscillation wording, plus maintenance-note/heading/glossary/link-label/paragraph issues. All were fixed before commit (CRAG rewrites and executable tests were verified again).
- **Final-gate attempt / staffing note:** Subsequent Claude/Opus advisor final-gate retries after the fixes hit agent-hub `Timeout after 240s` / circuit-open failures, so no separate post-fix Opus sign-off artifact exists beyond the completed Claude review pass and the Helium pass above. This pass therefore records an explicit deviation from the AGENTS.md Opus-primary staffing model: OpenCode primary integrated all findings and re-ran all gates; Ember 1.1 supplied the five fanout reviews; Helium and Claude supplied independent review passes.

### Deferred items processed in this pass

Implemented with primary-source verification: AWS Route 53 routing policies + S3 operational surface (`technologies/aws` M03 §7.1, M06 §10, `examples/11`), proxy-vs-VPN visibility (`architecture/networking` M14 §6), defender Linux triage card (`architecture/security-identity` M13 §8, `examples/16`), sigmoid/LIF/optimizers/regularization/pooling/GRU/ResNet (`algorithms/ml-foundations` M03/M04, `examples/ts/03`), DORA rework rate/contract testing/GitHub Actions abuse cases (`technologies/gitlab-ci` M01/M05/M06 + tests), DSA sweep line/LCA/Word Break/tree DP (`algorithms/dsa` M05/M06/M10 + `examples/05b`), chart selection (`languages/css` M15 §8.1), Singleton row (`architecture/system-design` M29/GLOSSARY), SQL gaps-and-islands/analytics/dialect notes (`technologies/postgres` M04 + `examples/04`), and code execution with MCP (`architecture/ai-engineering` M04 §3.4 + test).

Remaining gated/out-of-scope: FastMCP/Python SDK snippets (version currency), concurrency-primitives/multiplayer candidates, TF/PyTorch/XAI/pruning, vendor course/certificate claims, Jenkins tutorial, Forward Deployed Engineer career material, and candidate new modules for CCNP networking and data-engineering pipelines (deferred by the agreed no-new-modules scope). No unsupported social-post number was imported; chart numeric cutoffs remain excluded.

### Final verification gates after fixes

- `languages/python`: `uv run pytest -q` **101 passed**; `mypy examples` clean; `ruff check .` and `ruff format --check .` clean.
- `architecture/ai-engineering`: `mise exec -- npm test` **46 passed** (12 suites); typecheck, lint, fmt:check exit 0.
- `architecture/system-design`: `mise exec -- npm test` **161 passed** (40 suites); typecheck, lint, fmt:check exit 0.
- `algorithms/dsa`: `mise exec -- npm test` **125 passed** (24 suites); typecheck, lint, fmt:check exit 0.
- `architecture/networking`: **39 passed** (15 suites); typecheck, lint, fmt:check exit 0.
- `architecture/security-identity`: **68 TS + 5 Python passed**; typecheck, lint, fmt:check exit 0.
- `technologies/aws`: **42 passed**; typecheck, lint, fmt:check exit 0.
- `technologies/gitlab-ci`: **56 passed**; typecheck, lint, fmt:check exit 0.
- `algorithms/ml-foundations`: **16 TS + 5 Python passed**; typecheck, lint, fmt:check exit 0.
- `technologies/postgres`: all 13 PGlite suites passed (including `04` gaps/DAU/cohort assertions); typecheck, lint, fmt:check exit 0.
- `languages/css`: **35 tests** ran (12 passed, 23 skipped by suite design); typecheck, lint, fmt:check exit 0.
- Repo root `npm run check`: exit 0 — fmt clean, oxlint clean, wrap 0, tables 2539/0 failing, links 8952/0 broken/0 pending, Mermaid 1265/0 failing, KaTeX 14156/0 failing, 0 duplicate headings, 2784 questions/0 schema issues, 230 SVG passed.

### Remaining limitations

- Human think-aloud and diary studies were still not run; the cognitive review remains heuristic/cross-model review.
- Opus/Claude final-gate retry timed out as noted above; the primary re-ran all deterministic gates after every fix.
- Raw OCR/transcript/media remain in the operator's untracked session capture; tracked evidence is the paraphrased dossier/lane notes and cited primary sources.

---

## Missing-parts pass (2026-12-20): bounded deltas, no-go decisions, and gates

This pass executed the calibrated brief approved after the follow-up commit. It closed the remaining primary-source-verifiable bounded items and recorded explicit go/no-go decisions for the two new-module candidates in [`.agents/research/remaining-corpus-scoping-2026-12.md`](../research/remaining-corpus-scoping-2026-12.md).

### Implemented deltas and evidence

| Area | Change | Evidence / verification |
| :-- | :-- | :-- |
| **System Design M05** | Added §3.2.1 production architecture around Facebook Memcache leases and invalidation: lease throttling, peak DB load `17K/s -> 1.3K/s`, mcsqueal SQL-log invalidation and batching (`18x`), `4%` actual invalidation rate, sampled delete-pipeline reliability, Gutter (`~1%`, `99%` fewer client-visible failures), separate/regional pools, Cold Cluster Warmup with `2 s` hold-off, and cross-region remote markers. | USENIX NSDI 2013 paper PDF checked; deterministic proofs in `architecture/system-design/examples/03-caching-and-hashing.test.ts` (version-ordered packet batching/replay, bounded Gutter TTL and expiry, cold-cluster hold-off and warm re-admission, version- and value-gated remote-marker routing with master-history checks for lagging versions, equal-version conflict rejection, and a structured-value comparator). The slide-only Polaris `6→10` nines claim was not found in the paper and was not imported. |
| **System Design M09** | Added §7.1 feature parity, point-in-time joins with event and availability times (backfill exclusion), temporal leakage, time-based splits, delayed/selective feedback, and exploration logging; added drill Q10. | Property proofs in `examples/25-circuit-breaker-and-recommendation-funnel.test.ts` (future and post-cutoff-backfilled events do not change point-in-time features; temporal split strictly orders train before test). |
| **System Design M01** | Added MoSCoW tiers with contract obligations and ADR reversal triggers; added drill Q9. | DSDM/Agile Business Consortium MoSCoW framing (no social-post numbers imported); module prose cross-linked to TRD/SLO/ADR material already in M01. |
| **DSA M14** | Added §2.4 mutex vs binary/counting semaphore, lost-update race, critical-section/permit invariants, Coffman conditions, and wait-for-graph deadlock detection; cross-linked SD M07 §5.2 and M08 §4.5; added drill Q6. | `examples/14-concurrency-and-interview.test.ts` deterministic interleavings, property tests driving the real bounded semaphore (including a binary signalling pre-wait credit) and an exhaustive two-thread lock-acquisition deadlock search over non-recursive mutexes (including self-deadlock). Ownership row updated M13→M14. |
| **ML Foundations M06** | Added §1.5 pruning (magnitude rank mask with explicit tie-break, unstructured vs structured, Han et al. results) and distillation (temperature softmax, `τ²`-scaled KD loss); §1.6 SHAP (missingness and dummy separated), LIME, Grad-CAM with equations/limitations; drills Q6–Q7. | Primary papers checked (arXiv `1506.02626`, `1503.02531`, `1705.07874`, `1602.04938`, `1610.02391`); executable proofs in `examples/ts/02-nn-and-quantization.test.ts`. TF/PyTorch/Keras framework tutorials remain out of scope. |
| **GitLab CI M09/M01** | Added Jenkins column to the CI architecture comparison and a separate Jenkins legacy-vs-modern practice table in M01 §7.1 (syntax, credentials, shared libraries); README records standalone Jenkins tutorial as out of scope. | Current Jenkins User Handbook (Pipeline, Using a Jenkinsfile, Shared Libraries, Pipeline Syntax) and OIDC Provider plugin page checked 2026-12-20; track stays GitLab-scoped. |
| **AI Engineering M01/M04** | Added dated hosted prompt-cache terms table (Claude API docs 2026-12-20); added §3.5 Python realisations for official SDK `mcp 2.4.0` (`MCPServer` + in-memory `Client`) and standalone FastMCP `4.2.10`; documented host allow-list boundary (enforced before dispatch in both MCP client tests and the loop) and bounded loop/Pydantic retry. | New `architecture/ai-engineering/examples/python/` with `pyproject.toml`, `uv.lock`, and offline tests: 5 offline pytest tests pass; `mcp 2.4.0`, `fastmcp 4.2.10`, `pydantic 2.14.4` pinned. `.mise.toml` pins Python `3.14.10`, `uv 0.13.17`; `package.json` scripts run TS + Python. |
| **Certifications / sources 10 & 12** | AIE README records vendor literacy certificates as an explicit out-of-scope note rather than a professional-certification table. | OpenAI Academy, IBM SkillsBuild, Google Skills, and Anthropic Skilljar all resolve on 2026-12-20 (Skilljar resolution supersedes the earlier stale note) but publish completion certificates, quizzes, badges, or learning durations rather than exam contracts; no format, duration, or pass rule for these products. No module or question bank. |
| **New-module candidates 36 & 40** | Recorded **no-go/deferred** decisions with primary-source scoping for data-engineering pipelines (`architecture/data-systems` M13) and enterprise/CCNP networking (`architecture/networking`). _(Superseded by the 2026-12-20 scope reconciliation pass: both are in-scope candidates awaiting operator approval; the Cisco duration/price figures below are historical and unconfirmed because live Cisco pages returned HTTP 403.)_ | Airflow `3.4.1`, dbt v2 docs, Spark `4.3.0` Structured Streaming docs, and Cisco 350-401 ENCOR official page (120 min, USD 400, Cisco Certified Specialist–Enterprise Core → CCNP Enterprise core) checked 2026-12-20. No new module or CCNP bank was created; full rationale and future checklist in the scoping dossier. |

### Verification gates after missing-parts changes

- `architecture/system-design`: `mise exec -- npm test` **167 passed** (41 suites); `typecheck`, `lint`, `fmt:check` exit 0.
- `algorithms/dsa`: `mise exec -- npm test` **128 passed** (24 suites); `typecheck`, `lint`, `fmt:check` exit 0.
- `algorithms/ml-foundations`: `mise exec -- npm test` **20 TS + 5 Python passed**; `typecheck`, `lint`, `fmt:check` exit 0.
- `architecture/ai-engineering`: `mise exec -- npm test` **46 TS + 5 Python passed** (12 TS suites + Python suite); `typecheck`, `lint`, `fmt:check` exit 0.
- `technologies/gitlab-ci`: `mise exec -- npm test` **56 passed**; `typecheck`, `lint`, `fmt:check` exit 0.
- Repo root `npm run check`: exit 0 — fmt clean, oxlint clean, wrap 0, tables 2545/0 failing, links 8965/0 broken/0 pending, Mermaid 1265/0 failing, KaTeX 14203/0 failing, 0 duplicate headings, 2784 questions/0 schema issues, 230 SVG passed.

### Still open / limitations

- Human think-aloud and diary studies were not run; IA/visual judgments remain heuristic/cross-model review.
- Multiplayer authoritative-server candidate (source 16 D4), TF/PyTorch framework tutorials, vendor literacy-credential specifics, FDE career material, promotional/gated assets, and numeric chart cutoffs remain out of scope or research-gated.
- Raw media/OCR/transcripts remain in the operator's untracked capture; tracked evidence is the paraphrased dossier/lane notes and cited primary sources.

### Independent verifier pass (2026-12-20)

An independent read-only verifier checked the missing-parts diff against the brief and `AGENTS.md` (NSDI 2013 numbers, ML equations, pinned `mcp 2.4.0`/`fastmcp 4.2.10` APIs, tests, ownership/links/tables, leak scan, and honesty of the no-go decisions) and returned **2 majors, 3 minors**, all fixed:

- **Major 1 — DSA M14 semaphore failure cell.** The table wrongly implied a pre-wait signal can be lost. Fixed: the failure is over-posting by unmatched/extra signals, and a pre-wait signal is retained as a permit credit (lost wakeups are a condition-variable pitfall); the permit invariant now derives `permits(t) = P0 - W(t) + S(t)` with bound `S(t) <= W(t) + (M - P0)` (see the fanout follow-up below, which refined the initial version).
- **Major 2 — GitLab CI M01 §7 column labels.** The three Jenkins rows sat under "Modern GitLab 19+ Paradigm". Moved to a separate `### 7.1 Jenkins: Legacy vs. Modern Practice (Comparison Only)` table with `Legacy Jenkins Practice | Modern Jenkins Practice | Rationale` columns; README/ownership/dossier wording updated to `M01 §7.1`.
- **Minor 1 — ML test name.** Renamed the distillation test so it no longer claims "zero loss" for an identical student; it asserts the hard/soft blend and checks the `alpha = 0` soft term separately.
- **Minor 2 — SD M05 heading number.** Numbered the production section `#### 3.2.1` to match the ownership/dossier citations.
- **Minor 3 — STATUS row 56 counts.** Restored the follow-up row's original counts (SD 161, DSA 125, AIE 46 without Python, ML 16) and kept the new counts on row 9; the remaining AIE count was fixed in the fanout cycle below.

Re-ran `algorithms/dsa` (128 tests), `algorithms/ml-foundations` (20 TS + 5 Python), `technologies/gitlab-ci` (56 tests), plus typecheck/lint/fmt, and root `npm run check` after the fixes: 2546 tables, 8966 links, 1265 Mermaid diagrams, 14212 KaTeX expressions, 2784 questions, 230 SVGs, 0 failures.

### Ember 1.1 fanout review cycle (2026-12-20)

Five independent Ember 1.1 read-only reviewers audited the missing-parts pass (`4166fa1..9cbccd9`) on branch `track/instagram-missing-parts-fanout-2026-12`; reports: [`ig-missing-parts-fanout-sd.md`](ig-missing-parts-fanout-sd.md), [`ig-missing-parts-fanout-dsa-ml.md`](ig-missing-parts-fanout-dsa-ml.md), [`ig-missing-parts-fanout-aie-gitlab.md`](ig-missing-parts-fanout-aie-gitlab.md), [`ig-missing-parts-fanout-trace.md`](ig-missing-parts-fanout-trace.md), [`ig-missing-parts-fanout-adversary.md`](ig-missing-parts-fanout-adversary.md).

| Reviewer slice | Report counts | Outcome |
| :-- | :-- | :-- |
| System Design | 0 blockers, 2 majors, 6 minors | Fixed: version-gated remote-marker model and stale-replication regression; point-in-time availability/backfill rule, pseudocode, property and regression; model input validation and commit-seq ordering; exact TTL/hold-off boundary and warm re-admission tests; honest temporal-leakage test naming and non-tautological property; MoSCoW wording; drill summary labels; feature-parity cross-link to `ml-foundations` M01 §2; NSDI sampling wording (`one out of every million deletes`). |
| DSA + ML Foundations | 0 blockers, 3 majors, 8 minors | Fixed: permit property now drives the real `CountingSemaphore`; bounded-pool vs binary-signalling semantics, `P0`/`M` invariant and pre-wait credit test; named-lock ordering simulation with ordered-acquisition property; mutex try-lock wording; distillation hard-term notation at `τ=1`, CE-vs-KL note and asserted blend; pruning rank tie-break and tie test; SHAP `v(S)`/missingness definitions; Grad-CAM cancellation-before-ReLU test; exact TreeSHAP qualification; distillation ownership boundary in `OWNERSHIP.md`. |
| AI Engineering + GitLab CI | 0 blockers, 0 majors, 5 minors | Fixed: removed corpus/reel provenance and unverified credential names from the learner-facing AIE README; qualified `0.025x` cache reads to Fable 5.1/5.2 and Mythos 5.1/5.2 and stated automatic caching shares the four-breakpoint budget; aligned retry prose to fail-closed chained error; expanded Jenkins source citation to Pipeline Syntax and the OIDC Provider plugin page; recorded plugin reliance for agent rows. |
| Cross-cutting traceability | 0 blockers, 1 major, 5 minors | Fixed: restored AIE `46` in STATUS follow-up row (no Python suite existed then); corrected dossier count to 76 networking questions; corrected scoping-dossier pass name; removed Android phrase with no decision row; updated GitLab CI line range to `454–696`; noted pre-existing stale 75-question wording in `architecture/networking/README.md` as outside this pass. |
| Adversarial falsifier | 0 blockers, 6 majors, 10 minors | Fixed: overlap confirmed the DSA, ML, SD and loop-pairing majors above; additional fixes included honest cold-cluster sequential-model comment, `planMcSquealPackets` sequence ordering/validation, AIE loop transcript-pairing assertions plus unknown-tool/unsupported-stop/exhaustion/TreeSHAP/allow-list/annotation wording, chained `ValidationError` diagnostics, prompt-cache and sampling corrections. |

All findings are resolved in the fanout-fix commit on `track/instagram-missing-parts-fanout-2026-12`. Final gates after fixes: `architecture/system-design` **167 passed**; `algorithms/dsa` **128 passed**; `algorithms/ml-foundations` **20 TS + 5 Python passed**; `architecture/ai-engineering` **46 TS + 5 Python passed**; `technologies/gitlab-ci` **56 passed**; typecheck/lint/fmt exit 0 in all five tracks; repo root `npm run check` exit 0 with 2552 tables, 8972 links, 1265 Mermaid diagrams, 14233 KaTeX expressions, 2784 questions and 230 SVGs, 0 failures.

### Ember 1.1 fanout review cycle 2 (2026-12-20)

Three independent Ember 1.1 read-only reviewers verified the cycle 1 fix commit (`9cbccd9..bd55073`): a technical slice (System Design + DSA + ML Foundations), an AI Engineering + GitLab CI + traceability slice, and an adversarial red-team of the full missing-parts pass (`4166fa1..bd55073`). Reports: [`ig-missing-parts-fanout-cycle2-tech.md`](ig-missing-parts-fanout-cycle2-tech.md), [`ig-missing-parts-fanout-cycle2-aie-trace.md`](ig-missing-parts-fanout-cycle2-aie-trace.md), [`ig-missing-parts-fanout-cycle2-adversary.md`](ig-missing-parts-fanout-cycle2-adversary.md).

| Reviewer slice | Report counts | Outcome |
| :-- | :-- | :-- |
| AI Engineering + GitLab CI + traceability | 0 blockers, 0 majors, 0 minors | All 15 in-scope cycle 1 findings (`MIN-01..05`, `F-01..06`, `ADV-13..16`) verified fixed; both track suites and the root gate reproduced, and the Python pairing assertion was mutation-proven. |
| System Design + DSA + ML Foundations | 0 blockers, 0 majors, 2 minors | All cycle 1 findings verified fixed; flagged the equal-version remote-marker overwrite and the C++ semaphore over-release wording, filed below as `C2-01` and `C2-03` under the adversary numbering. |
| Adversarial red-team | 0 blockers, 1 major, 5 minors | All cycle 1 findings verified fixed or partially fixed; consolidated the two technical minors and added `C2-02` (lock-order helper single-schedule and self-acquire misses), `C2-04` (SHAP missingness defined the dummy property), `C2-05` (MCP client paths bypassed the allow-list), and `C2-06` (pruning rank tie-break wording contradiction). |

| Cycle 2 ID | Severity | Resolution |
| :-- | :-- | :-- |
| `C2-01` | major | `RemoteMarkerCache.replicateToReplica` now binds the delivered value to the master value at the current version before clearing the marker, rejects mismatched or conflicting equal-version deliveries without changing stored state, and makes same-value equal-version redelivery idempotent. Regressions assert wrong-value-at-current-version retains the marker and conflicting equal-version redelivery leaves the caught-up value unchanged; M05 §3.2.1 prose and proof sentence updated. |
| `C2-02` | minor | `lockOrderCanDeadlock` replaced with an exhaustive reachable-state search over two-thread interleavings for non-recursive mutexes, treating self-held re-acquisition as self-deadlock; regressions cover a delayed-deadlock schedule (`[1,2]` vs `[3,2,1]`) and a duplicate request (`[1,1]`); DSA M14 proof sentence updated. |
| `C2-03` | minor | DSA M14 now separates Python `BoundedSemaphore` (`ValueError` on over-release), C++ `counting_semaphore::release` (precondition violation with undefined behaviour, caller must enforce matched release), and unbounded Python `threading.Semaphore`. |
| `C2-04` | minor | ML M06 §1.6 restates SHAP missingness as the absent-feature property and names the null-player condition separately as the dummy property. |
| `C2-05` | minor | Both Python MCP client tests and both M04 §3.5 snippets now check `host_allows_tool` before `call_tool`; the authorization-boundary sentence now states that every test path gates dispatch through the host allow-list. |
| `C2-06` | minor | ML M06 §1.5 pruning ranking reworded to descending absolute magnitude with ascending index as the tie-break, matching the proof. |

All cycle 2 findings are resolved on `track/instagram-missing-parts-fanout-2026-12`. Final gates after cycle 2 fixes: `architecture/system-design` **167 passed**; `algorithms/dsa` **128 passed**; `algorithms/ml-foundations` **20 TS + 5 Python passed**; `architecture/ai-engineering` **46 TS + 5 Python passed**; `technologies/gitlab-ci` **56 passed**; typecheck/lint/fmt exit 0 in all five tracks; repo root `npm run check` exit 0 with 2560 tables, 8975 links, 1265 Mermaid diagrams, 14235 KaTeX expressions, 2784 questions and 230 SVGs, 0 failures.

### Ember 1.1 fanout review cycle 3 (2026-12-20)

Two independent Ember 1.1 read-only reviewers re-checked the cycle 2 fix commit (`bd55073..4e1c169`): a focused fix verifier and an adversarial red-team. Reports: [`ig-missing-parts-fanout-cycle3-fix.md`](ig-missing-parts-fanout-cycle3-fix.md), [`ig-missing-parts-fanout-cycle3-adversary.md`](ig-missing-parts-fanout-cycle3-adversary.md). Both confirmed all six cycle 2 findings (`C2-01..C2-06`) genuinely fixed; the lock-order search matched independent interleaving oracles on 2,561 and 17,238 probed pairs with zero mismatches, and the MCP allow-list gates were mutation-proven.

| Cycle 3 finding | Source report | Resolution |
| :-- | :-- | :-- |
| FastMCP fence missing `host_allows_tool` | Fix verifier `C3-01` | Added the two-line helper definition to the standalone FastMCP fence in AIE M04 §3.5 so both snippets execute standalone and mirror the test file. |
| Cycle 2 record overstated finding count | Fix verifier `C3-02` | Corrected the cycle 2 AIE/trace row from "16" to "15" in-scope findings (`MIN-01..05`, `F-01..06`, `ADV-13..16`). |
| Remote-marker version-0 and lagging value-binding scope | Adversary `C3-01` | `RemoteMarkerCache` now records master value history for versions `1..n` and verifies both lagging and current deliveries against the recorded value; pre-update version `0` is documented and tested as initial replica seeding. Regressions cover version-0 seeding, wrong lagging-version rejection, correct historical delivery, and equal-version conflict; M05 prose and proof-scope claims updated. |
| Remote-marker reference-identity comparison for objects | Adversary `C3-02` | `RemoteMarkerCache` accepts a caller-supplied value comparator (default `Object.is`) and an optional clone function, documented on the class and in M05; an object-valued catch-up and equal-version duplicate/conflict regression proves structured copies work when a comparator is supplied, with mutation regressions pinning snapshot isolation when a clone is provided and documented reference-retention by default. |
| SHAP missingness baseline gloss | Adversary `C3-03` | Reworded missingness in ML M06 §1.6 to the simplified-input component-zero property, marginalised under the stated `v(S)` definition rather than fixed at one baseline; the dummy property remains separate. |

All cycle 3 findings are resolved on `track/instagram-missing-parts-fanout-2026-12`. Final gates after cycle 3 fixes: `architecture/system-design` **167 passed**; `algorithms/dsa` **128 passed**; `algorithms/ml-foundations` **20 TS + 5 Python passed**; `architecture/ai-engineering` **46 TS + 5 Python passed**; `technologies/gitlab-ci` **56 passed**; typecheck/lint/fmt exit 0 in all five tracks; repo root `npm run check` exit 0 with 2565 tables, 8977 links, 1265 Mermaid diagrams, 14236 KaTeX expressions, 2784 questions and 230 SVGs, 0 failures.

### Ember 1.1 fanout review cycle 4 (2026-12-20)

One independent Ember 1.1 read-only final verifier re-checked the cycle 3 fix commit (`4e1c169..f66ee13`); report: [`ig-missing-parts-fanout-cycle4-fix.md`](ig-missing-parts-fanout-cycle4-fix.md). All five cycle 3 findings (`FIX-C3-01`, `FIX-C3-02`, `ADV-C3-01..03`) verified fixed: both AIE M04 §3.5 fences execute standalone under pinned Python `3.14.10`, the cycle 2 count is 15, lagging and current remote-marker deliveries are value-checked against recorded master history with version-0 seeding documented and tested, structured values work through the documented comparator, and the SHAP missingness gloss matches Lundberg & Lee Property 2. All five suites and the root gate reproduced the recorded counts, and a 200,000-operation randomized remote-marker probe found zero post-update stale serves for string values.

The verifier filed one new minor (`C4-01`): structured values were retained by reference, so caller mutation after write or delivery could rewrite recorded history or served values on the comparator path.

| Cycle 4 finding | Resolution |
| :-- | :-- |
| `C4-01` — structured-value reference aliasing | `RemoteMarkerCache` now accepts an optional clone function alongside the comparator and clones values on master writes, history entries, replica storage, local caching, and reads when supplied; the constructor documents identity/reference retention as the default; M05 §3.2.1 documents passing a clone function with the comparator for mutable objects. Regressions mutate the caller's object after `updateInMaster` and mutate a returned read object, asserting snapshot isolation when a clone is supplied, and pin the documented default reference-retention semantics. |

All cycle 4 findings are resolved on `track/instagram-missing-parts-fanout-2026-12`. Final gates after cycle 4 fixes: `architecture/system-design` **167 passed**; `algorithms/dsa` **128 passed**; `algorithms/ml-foundations` **20 TS + 5 Python passed**; `architecture/ai-engineering` **46 TS + 5 Python passed**; `technologies/gitlab-ci` **56 passed**; typecheck/lint/fmt exit 0 in all five tracks; repo root `npm run check` exit 0 with 2568 tables, 8978 links, 1265 Mermaid diagrams, 14236 KaTeX expressions, 2784 questions and 230 SVGs, 0 failures.

### Ember 1.1 fanout review cycle 5 (2026-12-20)

One independent Ember 1.1 read-only verifier re-checked the cycle 4 fix commit (`f66ee13..8b02844`); report: [`ig-missing-parts-fanout-cycle5-fix.md`](ig-missing-parts-fanout-cycle5-fix.md). Verdict: **pass — 0 blockers, 0 majors, 0 minors**. `C4-01` is genuinely fixed with a clone supplied across the master, history, replica, local, and read paths, while the no-clone reference-retention default is documented in code and prose and pinned by a regression; comparator, marker routing, and string-valued proofs are unregressed. Gates at `8b02844` plus this report: `architecture/system-design` **167 passed**; repo root `npm run check` exit 0 with 2570 tables, 8979 links, 1265 Mermaid diagrams, 14236 KaTeX expressions, 2784 questions and 230 SVGs, 0 failures. All Ember 1.1 fanout review cycles are complete with no open findings, and the branch is ready to fast-forward merge into `main`.

### Scope reconciliation and inclusion pass (2026-12-20)

Following the calibrated scope brief, two Ember 1.1 read-only reconnaissance agents inventoried all Instagram-corpus deferred/gated items and all track-level Out-of-Scope declarations; two Ember 1.1 local-research agents then verified candidates and exclusions against live primary sources on 2026-12-20. Reports and dossiers: [`out-of-scope-register-2026-12.md`](../research/out-of-scope-register-2026-12.md), [`scope-inclusion-candidates-2026-12.md`](../research/scope-inclusion-candidates-2026-12.md), [`scope-exclusions-verification-2026-12.md`](../research/scope-exclusions-verification-2026-12.md).

- **Bounded inclusion implemented:** source 16 D4 moved from research-gated to an in-scope bounded delta in [`architecture/system-design` M21 §2.3](../../architecture/system-design/modules/21-realtime-gaming-leaderboard.md#23-authoritative-server-netcode-tick-loop-prediction-reconciliation-interpolation-and-lag-compensation) (fixed tick loop, queued sequence-numbered input replication, prediction/reconciliation, snapshot interpolation, lag compensation), with 6 deterministic tests in `examples/26-authoritative-netcode.test.ts` and `examples/lib/authoritative-netcode.ts`, plus module proof-map, interview-drill, README, exam-matrix, and ownership updates. Matchmaking stays excluded (no primary source verified).
- **In-scope candidates awaiting operator approval:** source 36 data-engineering pipelines (vendor-neutral `data-systems` M13 slice; live primary docs Airflow `3.4.1`, dbt v2/v1, Spark `4.3.0`, Iceberg `1.12.0`; fetched Delta `4.3.x` compatibility row lists Spark `4.0.x`/`4.1.x`, so joint Spark `4.3.0` + Delta compatibility is `unknown/unavailable`) and source 40 CCNP/enterprise networking (Cisco ENCOR/ENARSI pages returned HTTP 403 on 2026-12-20, so no weights/format/price asserted; operator must verify live and decide vendor-neutral boundary). New modules/tracks remain product decisions per the brief.
- **Out-of-scope with verified reasons:** TF/PyTorch/Keras tutorials (Keras 3 multi-backend matrix, TensorFlow `2.22.0` constraints, PyTorch `2.16` docs-tree API churn; no framework track), standalone Jenkins (comparison-only remains in GitLab CI; Handbook pages verified), vendor literacy credentials 10/12 (OpenAI Academy, IBM SkillsBuild, Google Skills, and Anthropic Skilljar all resolve but publish completion certificates/badges/quizzes, not exam contracts; Google Skills paths loaded without rendered results, so the specific path remains `unknown/unavailable`; stale Skilljar non-resolution note corrected), FDE career 08, garbled 13, video promo 31, numeric chart cutoffs 52 (FT Visual Vocabulary qualitative and Cleveland & McGill empirical ranking, not thresholds), human studies, and gated/unverified residuals.
- **Repo-wide scope governance fixes:** added explicit Out-of-Scope sections to 7 tracks that lacked them (`cloud-foundations`, `system-design`, `languages/css`, `aws`, `gcp`, `azure`, `cloudflare`); corrected 3 stale owner claims (`distributed-systems` kernel ownership, `sqlite` "planned Cloudflare track", `ai-engineering` KV-compression attribution); added explicit no-owner out-of-scope registry rows in `.agents/OWNERSHIP.md`; narrowed Panda CSS helper-scope wording so only `viewTransition()` is cross-referenced; delegated visual/IA review through the agent-hub `visual` role to `claude-opus-5-5`, whose findings (proof-map header, Mermaid shot trigger, Out-of-Scope heading hierarchy, register wording) are fixed; ran the Helium review via Antigravity (Gemini Helium) with all 13 findings resolved.
- **Gates after pass:** `architecture/system-design` **173 passed** (167 + 6 netcode tests, 41 suites), typecheck/lint/fmt exit 0; affected docs/README edits pass root `npm run check` exit 0 (see the final gate line below), 0 failures. Other track test suites were not modified. Independent Ember 1.1 verifier report: 0 blockers, 1 major (STATUS merge state), 6 minors; all resolved before commit.

### Independent Ember 1.1 verification and resolution

The independent read-only verifier report is [`scope-inclusion-verification-2026-12.md`](scope-inclusion-verification-2026-12.md) (0 blockers, 1 major, 6 minors). Resolutions in this pass:

- SCOPE-01 (major): `.agents/STATUS.md` row 10 was set to `🟨 challenge + verify` until the branch is committed and fast-forward merged; it is updated to `✅ merged` only after the merge.
- SCOPE-02: root-check link count refreshed to the final recount after all edits (see the gates line above).
- SCOPE-03: the historical new-module-candidates row is annotated as superseded by this reconciliation pass, with the unconfirmed Cisco duration/price figures flagged as historical.
- SCOPE-04: M21 §2.3 already hyperlinks the four Gambetta articles, the Gaffer On Games snapshot-interpolation article, and the Unreal networking index after the closing Opus review.
- SCOPE-05: `examples/26-authoritative-netcode.test.ts` now asserts that an out-of-order stale snapshot with a lower acknowledgement leaves the predicted position and pending queue unchanged.
- SCOPE-06: AWS Out-of-Scope wording changed to `beyond the AWS EKS delta`.
- SCOPE-07: CSS Out-of-Scope bullet split into browser-engine source internals (no owner) and JavaScript runtime semantics (owned by `languages/javascript`).

### Independent Antigravity Helium review and resolution

The Helium review ran through the official Antigravity `agy` CLI with Gemini Helium (read-only plan mode), after the earlier OpenRouter attempt hit the per-key limit. Report: [`scope-inclusion-helium-2026-12.md`](scope-inclusion-helium-2026-12.md); verdict `request changes` with 0 blockers, 3 majors, 7 minors, and 3 nits. All 13 findings are resolved in the follow-up fix pass:

- F-01/F-02: Cisco figure wording in `scope-inclusion-candidates-2026-12.md` corrected; register method and §5 updated from stale OpenRouter blocker wording to the completed Antigravity Helium review.
- F-03: `OWNERSHIP.md` concurrency owner corrected from `algorithms/dsa` M13 to M14.
- F-04/F-05: register row citations replaced with explicit source IDs; source 36 Delta compatibility marked `unknown/unavailable` for Spark `4.3.0` + Delta `4.3.x`.
- F-06: Panda CSS README narrowed to exclude `@pandacss/preset-typography`, `positionTry()`, and `firstThatWorks()`; only `viewTransition()` remains cross-referenced; OWNERSHIP and dossier wording aligned.
- F-07/F-08/F-09: `PredictedClient` enforces strictly increasing local `seq`; `AuthoritativeGameServer` has bounded `maxHistory` retention used by tests; M21 §2.3 documents retention bounds; netcode tests expanded from 4 to 6 covering round trip, same-tick duplicate, invalid tick/history config, bounded history, unsorted/duplicate-timestamp interpolation, and lag intermediate/pre-history/out-of-order cases (173 tests total).
- F-10: networking README question count corrected to 76 (supplementary Domain 3.0 question remains appended with sequential ID `Q-N10-009-076`).
- F-11/F-12/F-13: Jenkins wording cross-links candidate §5; Google Skills paths loading caveat recorded; system-design summary adds `examples/26` and M21 diagram label aligns with the hit/miss model; historical MIN-01 row carries an inline supersession note.
