# Hello Interview Synthesis — Review Record (Module 31)

Track: `architecture/system-design` · Branch: `track/system-design-hello-interview` · Date: 2026-12-15

## Provenance (who produced what)

- **Author/orchestrator:** Ember 1.1 (`opencode-go/muse-ember-1.1-free`) — research matrix consolidation, Module 31, examples/lib models + tests, glossary §17, cheatsheet §10, exam Domain 12, README/OWNERSHIP/STATUS updates, and all finding fixes.
- **Research workers (Ember 1.1 subagents, disjoint files):** fetched the 44 Hello Interview pages in four batches and wrote paraphrased working notes: `.agents/research/hi-batch-a-core.md`, `hi-batch-b-problems1.md`, `hi-batch-c-problems2.md`, `hi-batch-d-wild.md`. Main author read all four files in full before integrating; no batch prose was copied into published text (see n-gram gate below).
- **Reviewers (round 1, read-only):** three Ember 1.1 subagents (facts/quantitative, ownership/duplication, exams/format) and one DeepSeek Flash 4.1 verifier (`opencode-go/deepseek-v4.1-flash`, diff-vs-spec + gates). Findings and resolutions below.

## Findings and resolutions

### Ember facts/quantitative reviewer

- **B1 Post-search over-fetch:** fixed — Module 31 §5.1 and Drill Q5 now teach boundary-bucket-complete expansion (pool Θ(bucket size), unbounded on hot keywords), matching the model; model gained an `indexWriteCount()` milestone counter proving $O(\log \text{likes})$ writes (17 likes → 5 writes).
- **B2 Pair co-location overstated:** fixed — §2.1 and Drill Q2 now state co-location is necessary but not sufficient; the conditional single-partition write (LWT/CAS or atomic script, with retry) is the operative mechanism.
- **B3 "every invariant backed by proofs" overclaim:** fixed — intro scopes proofs to modelled §§1–8; §§9–11 labelled cited engineering reports; test titles retitled to what they prove (sequential disjointness, harness scoring, sampling arithmetic identity).
- **M1 Tinder 1000× fabricated:** fixed — deleted; storage stated as 200–400 GB/day range.
- **M2 Derived expiry too strong in drill:** fixed — Drill Q8 carries the inference label and the predicate-enforcement condition.
- **M3 Slack ack understated / avg-peak conflation:** fixed — §9 now states ~16k/s average vs ~33k/s peak, leader-only ack widened by unclean election, safe only for loss-tolerant jobs.
- **M4 Literal NUL bytes in models:** fixed — replaced with `\u0000` escapes (4 bytes).
- **Minors:** live-window unit corrected (~4 ms total turnover); judge-cores sensitivity added (100k ⇒ ~16,667 cores); 100k-second envelope labelled a rounding envelope (§1, §5); RAP Bloom false positives acknowledged; fractional-position sentinels (0/1) stated consistently; self-swipe guard added to the model; `pagesPerOrder` renamed `pagesPerSession`; Top-K tie-break caveat; ZGateway compatible-read-requirements condition added.

### Ember ownership/duplication reviewer

- **Blocker Discord misattribution (Module 16 → Module 13 §1 + Module 06):** fixed — §11 rewritten as Module 13 §1 colour keeping only the novel ops sequence; research matrix row 40 corrected.
- **Majors:** §5 now links data-systems Module 03 inverted-index theory and Module 09 at point of use; §6 links data-systems Modules 02/12 for Parquet/dictionary mechanics; OWNERSHIP row and Module 31 banner extended (data-systems caching/coalescing/isolation, security-identity, cloudflare, technology tracks); README case index now carries Module 31 §§6/7/9 qualifiers for Spotify/Google Docs/Slack; research row 41 cites the prior Module 28 §9 delta.
- **Minors:** watermark pointer to Module 09 §4.2 / Module 13 §4; cursor-pagination pointer to Module 04; Shopify lock-ordering cited to Module 19 canonical ordering with isolation theory to data-systems; implicit-expiry sentence reworded (derived here, swept in Module 14 §1); JWT cross-ref repointed from §2 to Module 26/security-identity; point-of-use links for Cassandra LWT (banner), CDC (data-systems), Durable Objects (cloudflare); glossary §17 coined labels (Sorted-Pair Partition Key, Language-Neutral Serialized Test Case, Velocity-Adaptive Sampling) marked as module-defined composition labels with primaries added where established; Simplified CRDT definition now says "server-ordered variant of a CRDT" contrasting centre-less CRDTs; README matrix wording corrected (no-delta row, §§6–10 + §11 pointer split).

### Ember exams/format reviewer

- **Blocker B1 stale `exams/README.md`:** fixed — 148→158 in both places; competency row 7 target modules +31, runnable proofs +`examples/24`, Domain 12 topics appended.
- **M1 "twelve domains defined in exams/README.md":** fixed — header now reads "seven competency domains defined in `exams/README.md`, organised here into twelve bank domains".
- **M2 ~2N teaching inconsistency:** fixed (same edit as facts B1, both locations).
- **Minors:** Q-SD-154 option C / Why-not B / Why-not D rewritten; Q-SD-156 Why-not C rewritten; Q-SD-151 stem no longer promises "within seconds"; Q-SD-150 volume stated as ~2–4B across inconsistent source figures; Q-SD-157 Why-not A rewritten; Domain 12 refs now carry § anchors to Module 31 (link-checked).

### DeepSeek Flash 4.1 verifier (round 1)

- **FAIL 1 — verbatim n-grams vs batch notes:** fixed — all ≥12-word and ≥10-word shared sequences rewritten in original phrasing; independent recount: 0 shared 10-grams and 0 shared 12-grams between Module 31 and `hi-batch-*.md` (25 shared 8-grams remain, all short technical phrases/numbers).
- **FAIL 2 — stale `exams/README.md`:** fixed (same edits as exams B1/M1).

### DeepSeek Flash 4.1 re-verification (round 2)

- **PASS on all four re-checked criteria:** independent n-gram recount found 0 shared 10-grams and 0 shared 12-grams between Module 31 and the batch notes; `exams/README.md` counts and Module 31/`examples/24` references are consistent; Discord attribution in Module 31 §11 and research matrix row 40 matches Module 13 §1 plus Module 06; track tests pass 152/152 with exit code 0.

## Gates after fixes

- `architecture/system-design`: `mise exec -- npm test` 152/152 pass; `typecheck`, `lint`, `fmt:check` exit 0.
- Repo root: `mise exec -- npm run check` exit 0 (fmt, lint, wrap 0, tables 2483/0, links 8708/0 broken, mermaid 1254/0, katex 0 failing, headings 0 dup, questions 2771 audited 0 issues, svg 230 pass).
- YouTube: no AI Studio transcription performed — walkthrough videos duplicate page text; the sole broader video (Figma collab landscape) is owned by Module 14 §4.5. Decision recorded in `.agents/research/hello-interview-system-design.md`.
