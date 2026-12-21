# Instagram Next Lane A — Sources 57–58: Extraction and Coverage Disposition

## Method and scope

- Corpus read in full for the captured sections of Source 57 (`DhBM3LqiV7r`, `@artificialintelligencefacts`, feed post, 1 slide) and Source 58 (`DhKGB7LI1-9`, `@engineeringchronicles`, reel, 1 slide) in the operator's untracked session capture; Source 58's transcript section is empty in the capture, so its caption plus the single poster slide are the whole evidence base.
- Ownership checked against `.agents/OWNERSHIP.md` before any disposition: modern LLM-agent metrics and evaluations are owned by `architecture/ai-engineering` M05, agent-harness mechanics by M04, LLM observability and CI eval gates by M06; relational algebra and transaction theory are owned by `architecture/data-systems` M01/M05, with the PostgreSQL realisation owned by `technologies/postgres`.
- Coverage spot-verified in module bodies, not summaries: heading extraction plus targeted greps and body reads in `architecture/ai-engineering/modules/04-agent-harness-and-orchestration-engineering.md`, `05-agent-metrics-evaluations-and-benchmarking.md`, `06-llmops-serving-observability-and-cicd.md`, their `examples/` and `GLOSSARY.md`; `technologies/postgres/modules/02-relational-modeling-types-and-constraints.md`, `03-sql-querying-filtering-and-joins.md`, `04-advanced-sql-ctes-and-window-functions.md`, `06-indexing-in-depth.md`, `08-concurrency-mvcc-and-isolation.md`, `CHEATSHEET.md`, and `examples/03`/`04`; and `architecture/data-systems/modules/01-data-models-and-query-languages.md` and `05-transactions-acid-and-isolation-levels.md`.
- Disposition vocabulary follows `.agents/research/instagram-corpus-2026-12.md` and the prior lane notes: **covered** (pointer to the existing owner only), **bounded delta** (small addition to a named module/section, no renumbering of existing headings), **out-of-scope**, and **candidate** (would need operator approval and primary-source verification; none recommended here).
- `confirmed` below means stated in the captured caption or legible slide text; `inference` means a reasonable reading the capture does not state; `unknown` means OCR-garbled, absent, or gated. No claim below was network-verified in this lane; every URL in the primary-source lists is for the integrator to verify, and no version is asserted from the capture.
- All source content is paraphrased; no long excerpts, handle lists, or engagement text are reproduced as teaching content. This file is the only file written by this lane.

## Source 57 — `DhBM3LqiV7r` agent evals in 9 concepts

### Confirmed topics (paraphrased from caption and slide)

- Framing anti-pattern: an agent's self-report of completion is not evidence that any state actually changed; the score must come from checking the world, not the reply.
- Concept 01, Task: one concrete task with one input and one pass rule (slide example: refunding an order).
- Concept 02, Known Solution: a checked reference answer or solution exists for the task (slide table pairs this with an answer grader; its stated role is to prove the task can pass).
- Concept 03, Balanced Set: the test set is balanced (slide columns pair "needs it / no need" with the gloss "test when not to act", examples: search, or just reply).
- Concept 04, Trial: a single try proves little, so each task is run several times (slide example: 3 tries per task, labelled try 1 / try 2).
- Concept 05, Clean Start: each try begins fresh (slide example: wipe old files; reset).
- Concept 06, Transcript: the full record of one try is kept (slide sequence: think, call tool, result; examples: tool calls, replies).
- Concept 07, Outcome: grade the real outcome — what actually changed (slide example: is the booking saved) — explicitly not the agent's say-so.
- Concept 08, Unknown Option: the judge may answer "unknown" instead of guessing (slide example: when proof is missing).
- Concept 09, any try vs every try: the pass aggregation distinguishes "at least one try passed" from "every try passed" (slide example: 2 of 3 passed), under the heading `pass@k`.

### Inference (not stated in the capture; integrator must not attribute these to the source)

- A known solution does double duty: as a feasibility oracle (the task is passable at all) and as a grader sanity check (a grader that fails the known solution, or passes a mutated one, is itself broken).
- A balanced set plausibly means positive action-required cases plus negative no-action cases (search-only, reply-only, refuse/escalate), so that degenerate always-act and never-act agents both score badly and false-act/false-abstain rates are measurable per stratum; the capture gives no proportions.
- Clean start plausibly means per-trial isolation of filesystem, database, tool state, memory, and seed/model snapshot, so trials are independent and failures are not correlated or masked by leaked state.
- A transcript plausibly supports trajectory grading (ordered tool calls and arguments) and debugging, but is distinct from outcome grading: a convincing transcript can accompany no real change.
- The unknown option plausibly means a three-valued verdict (pass / fail / unknown-inconclusive) where unknown is reported as its own rate and never silently coerced to pass; the capture does not state denominator handling.
- The any/every pair plausibly maps to `pass@k` (capability: at least one of k independent trials succeeds) versus `pass^k` (reliability: all k succeed), which is how the owning module already defines them.

### Unknown, garbled, or gated

- The slide's middle rows ("must pass", "refund #17 search", stray result/pass/fail/blocked fragments, and a bottom attribution fragment) are OCR-garbled; no topic beyond the nine numbered concepts should be extracted from them.
- Table column alignment in the OCR is scrambled, so the exact example-to-concept pairing in the top table (task vs known solution vs balanced set) is reconstructed from the caption grouping, not read reliably from cells.
- "3 tries per task" is an example ("e.g."), not a normative minimum; the capture gives no formula for `pass@k`/`pass^k`, no dataset size, no grader implementation, no sandbox technology, and no balanced-set ratio.
- Nothing in the capture names an evaluation framework, vendor, threshold, or price; the closing save/share prompts are engagement text and out of scope.

### Owner map and covered evidence

- `.agents/OWNERSHIP.md` assigns AI agent metrics and evaluations (task success, trajectory/outcome evals, LLM-as-a-judge biases, benchmarking) to `architecture/ai-engineering` M05, harness/sandbox mechanics to M04, and CI eval gates to M06; formal search-problem theory in `algorithms/dsa` M15 is registered as a distinct concept from the modern LLM agent, so no DSA delta arises.
- `architecture/ai-engineering/modules/05-agent-metrics-evaluations-and-benchmarking.md` §2 (Evals for Agents: Trajectory vs. Outcome) already teaches the framing anti-pattern: outcome evaluation inspects deterministic side effects in sandboxed state (database rows mutated, PR diff tests passing) rather than surface wording, which is Concept 07, and trajectory evaluation compares the ordered `(tool_name, args)` sequence under exact, subset, and convergence strictness, which is Concept 06.
- M05 §5.3 (Variance-Aware Comparisons) already requires multi-seed repetition (`N >= 3` trials for stochastic tasks) with confidence intervals over `pass@k` vs `pass^k` rather than cherry-picking one lucky pass, which is Concept 04 directionally; M05 Interview Drill Q3 and `architecture/ai-engineering/GLOSSARY.md` ("Pass@k vs. Pass^k") already define any-try vs every-try, so Concept 09 is covered as a definition.
- M05 §4 (LLM-as-a-Judge biases), §4.1 (Cohen's $\kappa$ judge calibration), and §4.2 (detection sensitivity, independent vs paired sample sizing) cover judge governance and trial-count statistics, but §4 never states a three-valued verdict with an explicit unknown/abstain outcome in the module body; `GLOSSARY.md` has "Graceful Abstention" (returning "unknown" instead of confabulating), which is adjacent vocabulary, not eval-verdict handling.
- M05 §5.1 (private time-sliced golden datasets) and §4.1 (stratified calibration sample) touch dataset construction, but neither teaches a balanced positive/negative action set (action-required vs do-not-act), per-stratum false-act/false-abstain reporting, or a known-solution feasibility check run through the grader before agent trials; greps for balanced/clean-start in M05 find no such treatment.
- Clean-start isolation appears only in adjacent forms: M05 §2's "sandboxed state" phrase, M04 §1.1 harness anatomy (sandbox, budgets, checkpointer), M04 §3.4 (sandbox resource limits and host-side authorization), and `GLOSSARY.md` ephemeral-sandbox entries; no eval-protocol statement asserts "reset state and verify the initial fingerprint before every trial" in M05.
- M06 §4.2 (golden eval regression gates, closed-loop dataset curation) is where a completed protocol would be enforced in CI; it is a cross-link target, not a second home for the theory.

### Disposition and bounded deltas

- **Covered** (pointer only): Concept 07 outcome-over-self-report (M05 §2), Concept 06 transcript-as-trajectory (M05 §2, M06 §3.1 trace hierarchy for the production analogue), Concept 09 any-vs-every definitions (M05 §5.3, Q3, glossary), and trial repetition as variance control (M05 §5.3, §4.2); no new module, no DSA or system-design ownership change (`architecture/system-design` M25 is cross-link only per the registry).
- **Delta D57-1 (main)**: add one short eval-protocol subsection at the end of M05 §2 (new subheading, existing numbering untouched) presenting the test/run/score checklist as a table: task tuple (input, pass rule, end-state checker), known-solution oracle check (reference solution passes the grader; a mutated solution fails it), balanced strata (action-required vs no-action/search/reply, reported per stratum so always-act and never-act baselines both fail), per-trial clean start (fresh sandbox snapshot, initial-state fingerprint asserted before the run, seed/model/judge/index versions recorded per M06 §4.2's atomic-bundle rule), full transcript retained per trial, outcome checked against real state, and three-valued verdicts.
- **Delta D57-2**: in M05 §4, add a short paragraph on the unknown verdict: when evidence is missing from transcript or state, the judge returns unknown; unknown is counted and reported as its own rate, excluded from pass denominators only when explicitly stated, and its precision/recall against human labels joins the §4.1 $\kappa$ calibration; a forced-choice judge that must guess is a named failure mode.
- **Delta D57-3**: in M05 §5.3, add the explicit empirical estimators beside the existing prose definitions (unbiased `pass@k` estimator from $n$ trials with $c$ successes; `pass^k` as the all-trials-success probability under independence), worked on the 2-of-3 pattern, with the caveat that correlated trials (no clean start, shared judge) break the independence assumption; integrator must verify both formulas against the primaries below before writing them.
- **Out-of-scope**: the save/share CTA, the garbled middle-row fragments, and any vendor eval-framework recommendation (none is named in the capture); "3 tries" must not be promoted as a sufficient universal trial count — M05 §4.2's power analysis governs how many trials a gate actually needs.

### Deterministic and negative proof ideas (for the integrator, no live model)

- Fake-agent trial harness in the style of `architecture/ai-engineering/examples/02-agent-harness-and-metrics.test.ts`: a scripted agent that always replies "done" but mutates no state passes a prose judge and fails the outcome checker, proving Concept 07 separates self-report from state change.
- Degenerate-baseline counterexample: an always-act agent scores 100% on positives and fails every no-action stratum, and a never-act agent mirrors it, proving a positive-only set cannot detect false-act behaviour (Concept 03).
- Leaked-state counterexample: trial 2 passes only because a file from trial 1 persists; the clean-start fingerprint assertion fails before the run and the pass is voided (Concept 05).
- Oracle-check counterexample: a corrupted task whose known solution fails the end-state checker is flagged invalid before any agent trial, and a mutated known solution (wrong refund target) is rejected by the same checker (Concept 02).
- Unknown-verdict test: a judge given a transcript with missing tool results returns unknown, the unknown rate is asserted nonzero, and forcing a binary verdict is shown to flip the recorded outcome (Concept 08).
- Estimator arithmetic: with $c=2$ successes in $n=3$ trials, assert the any-try value and the every-try value differ exactly as the formulas predict, and that best-of-$k$ cherry-picking overstates the every-try reliability (Concepts 04 and 09); extend `examples/06-production-patterns-and-invariants.test.ts` or `examples/02-agent-harness-and-metrics.test.ts`, integrator's choice.

### Primary sources the integrator must verify (not verified in this lane)

- Chen et al., HumanEval (`pass@k` estimator origin): https://arxiv.org/abs/2107.03374
- Yao et al., $\tau$-bench (`pass^k` consistency origin): https://arxiv.org/abs/2406.12045
- Geifman and El-Yaniv, selective classification (abstention/unknown foundations, already cited in the track glossary): https://arxiv.org/abs/1705.08500
- Jimenez et al., SWE-bench (outcome-on-repository-state evaluation and test-based grading, optional context for clean-state trials): https://arxiv.org/abs/2310.06770

## Source 58 — `DhKGB7LI1-9` 18 SQL queries

### Confirmed topics (paraphrased from the caption; the poster slide is a partial visual duplicate)

- READ: `SELECT` retrieves rows; `SELECT *` is acceptable for exploring, but production code should name columns because it is stated to be faster and not to break when a column is added.
- SHAPE: `WHERE` filters rows before anything else happens.
- SHAPE: `ORDER BY` sorts, and without it the database owes no particular order even if results look sorted today.
- SHAPE: `LIMIT` cuts the result, and should be paired with `ORDER BY` or "the first 10" means any 10.
- SHAPE: `DISTINCT` drops duplicates, but is often hiding a join that matched too many rows.
- AGGREGATE: `GROUP BY` collapses rows into one row per group.
- AGGREGATE: `HAVING` filters groups after grouping, whereas `WHERE` filters rows before grouping.
- AGGREGATE: window functions such as `RANK() OVER (...)` rank every row without collapsing rows.
- COMBINE: `JOIN` keeps only rows that match in both tables.
- COMBINE: `LEFT JOIN` keeps every left row and fills gaps with `NULL`; the caption advises starting there when a row count changes after a join.
- COMBINE: `UNION` stacks two results and removes duplicates, while `UNION ALL` keeps duplicates and is stated to be faster.
- WRITE: `INSERT` adds a row.
- WRITE: `UPDATE` and `DELETE` change rows, and forgetting `WHERE` changes every row; the caption's guardrail is to run the same predicate as a `SELECT` first, every time.
- STRUCTURE: `CREATE TABLE` makes a table and should be given a `PRIMARY KEY`.
- STRUCTURE: `CREATE INDEX` lets the database find rows without reading them all, but slows every write, so not everything should be indexed.
- STRUCTURE: `BEGIN ... COMMIT` wraps changes in a transaction so all of it happens or none of it does (poster slide shows a `BEGIN`/`UPDATE`/`COMMIT` fragment and a `CREATE INDEX` on an email column).

### Inference (not stated in the capture; corrections the owning modules must supply)

- The logical clause pipeline (FROM/JOIN, then WHERE, GROUP BY, HAVING, SELECT/DISTINCT, ORDER BY, LIMIT) is the correct reading of "WHERE before anything else, HAVING after grouping", but logical order is not physical execution order; the planner may reorder, push down, or use indexes.
- `ORDER BY` on a non-unique key still leaves peer order unspecified, so `LIMIT` with ties needs a unique tiebreaker (for example a primary key) before "first 10" is deterministic.
- A `LEFT JOIN` can also multiply row counts (one-to-many matches) and an inner `JOIN` can multiply them too; the caption's row-count diagnostic is incomplete without per-key cardinality/fanout reasoning, and `DISTINCT` masking that fanout silently changes aggregates downstream.
- `UNION` deduplication imposes a distinct/sort/hash cost and requires union-compatible inputs; neither `UNION` nor `UNION ALL` guarantees output order without an outer `ORDER BY`.
- Transaction atomicity ("all or none") is only one ACID property; isolation and durability are separate guarantees already owned by theory, and PostgreSQL-specific error and DDL behaviour must be stated by the PostgreSQL owner, not the reel.
- The "name your columns, it is faster" claim's durable justification is contract stability (added columns, positional consumers, duplicate output names) and avoiding fetching unneeded wide values; an unconditional speed claim is planner- and schema-dependent and must not be taught as universal.

### Unknown, garbled, or gated

- The count "18" does not reconcile cleanly from the caption bullets (counting `UNION`/`UNION ALL` as one topic and `UPDATE`/`DELETE` as two gives 17 topics; counting the union pair separately gives 18), so the distinct-query count is unreconciled and must not be promoted.
- The poster slide OCR is heavily garbled ("SOL cheat sheet", fragmented `users`/email/`age = 31` example lines); only the topics above, which the caption states completely, are confirmed, and no slide query text should be adopted.
- Performance asides (explicit columns faster, `UNION ALL` faster, index slows writes) carry no measurements, dialect declaration, or PostgreSQL version in the capture; they are directional hints, not evidence.
- The "most-asked interview question" framing for `WHERE` vs `HAVING` and the save/send prompts are engagement claims with no verifiable source.

### Owner map and covered evidence

- `.agents/OWNERSHIP.md`: relational algebra and the SQL-vs-NoSQL matrix belong to `architecture/data-systems` M01, transaction/isolation theory to `architecture/data-systems` M05, and every PostgreSQL realisation (dialect, planner, indexes, MVCC behaviour) to `technologies/postgres`, whose README targets PostgreSQL 18 with hermetic PGlite examples.
- `architecture/data-systems/modules/01-data-models-and-query-languages.md` §1 (Codd's six primitive operators, including selection, projection, and set union) is the formal foundation under the whole list; it is a cross-link target, not a place to add PostgreSQL syntax.
- `technologies/postgres/modules/03-sql-querying-filtering-and-joins.md` §2 covers `WHERE` filtering under three-valued logic (only `TRUE` admits a row), §3 covers physical join algorithms (nested loop, hash, merge), §4 covers `LATERAL` top-N-per-group, and §5 covers `ORDER BY ... LIMIT` keyset pagination with a unique `(created_at, id)` ordering; §6 covers `INSERT ... ON CONFLICT` and `MERGE`, and §7 covers `UPDATE ... RETURNING OLD/NEW` auditing.
- `technologies/postgres/modules/04-advanced-sql-ctes-and-window-functions.md` §1 defines recursive CTEs over `UNION`/`UNION ALL`, §4 uses them for hierarchies, §5 covers window frames and the default-frame pitfall, §6 covers `LAG`/`LEAD`/`ROW_NUMBER` analytics, and §7 covers `GROUPING SETS`/`ROLLUP`/`CUBE` and `FILTER`; `technologies/postgres/CHEATSHEET.md` §4 lists `RANK()`/`DENSE_RANK()`/`ROW_NUMBER()` in a window reference.
- `technologies/postgres/modules/02-relational-modeling-types-and-constraints.md` §5 (constraint architecture) and §7 (identity columns vs sequences) cover `PRIMARY KEY` modelling with `CREATE TABLE` examples, and `architecture/data-systems/modules/05-transactions-acid-and-isolation-levels.md` §1 covers atomicity as all-or-nothing fault recovery, with `technologies/postgres/modules/08-concurrency-mvcc-and-isolation.md` §3 covering PostgreSQL snapshot behaviour.
- `technologies/postgres/modules/06-indexing-in-depth.md` §1 and §6 cover index maintenance cost in the invalid-index case (an interrupted `CREATE INDEX CONCURRENTLY` leaves an index still updated on every `INSERT`/`UPDATE`/`DELETE`, causing write amplification), and §5 covers strategic index selection; the general "every index taxes writes" rule is present only through that case.
- Verified absences in module bodies (greps over `technologies/postgres/modules/`): no elementary logical clause pipeline or `WHERE`-vs-`HAVING` treatment (`HAVING` appears only as an exam-bank distractor answer in `technologies/postgres/exams/edb-postgres-associate-professional.md`), no logical inner/left-join cardinality or fanout/`DISTINCT`-masking section (M03 §1 terminology and §3 go straight to physical algorithms; a `LEFT JOIN` appears only inside a `CHEATSHEET.md` §6 `EXPLAIN` example), no standalone `UNION` vs `UNION ALL` semantics table, no explicit-columns production rule, and no missing-`WHERE` mutation guardrail.

### Disposition and bounded deltas

- **Covered** (pointer only): `CREATE TABLE` with `PRIMARY KEY` (postgres M02 §5/§7, `CHEATSHEET.md` §2), `BEGIN ... COMMIT` atomicity (data-systems M05 §1, postgres M08 §3), window ranking mechanics (postgres M04 §5/§6, `CHEATSHEET.md` §4), plain `INSERT` in its upsert forms (postgres M03 §6), and index-selection depth (postgres M06, planner evidence in M07 §5); the relational-algebra foundation needs no edit (data-systems M01 §1).
- **Delta D58-1**: add a one-paragraph logical clause-pipeline note to postgres M03 §2 (after the 3VL material, no renumbering): FROM/JOIN, WHERE (row filter, pre-grouping), GROUP BY, HAVING (group filter, post-aggregation), SELECT/DISTINCT, ORDER BY, LIMIT, explicitly labelled logical rather than physical order, with a cross-link to M04 §7 for grouping sets; this is the single most-asked distinction the source names and the module currently never states it.
- **Delta D58-2**: append a pitfall callout to postgres M03 §5 intro: without `ORDER BY` no output order is promised, `LIMIT` without `ORDER BY` returns an arbitrary subset, and a non-unique `ORDER BY` still leaves peer order open, so deterministic paging needs a unique tiebreaker (the section's `(created_at, id)` keyset example already models this implicitly).
- **Delta D58-3**: add a short logical-join cardinality table at the end of postgres M03 §3 (inner keeps matches only, left keeps all left rows with `NULL` fill, either can multiply rows under one-to-many keys), including the two diagnostics the source names: investigate row-count changes via per-key match cardinality, and treat `DISTINCT` that "fixes" counts as a symptom of fanout, with the fix applied to the join or pre-aggregation rather than the output.
- **Delta D58-4**: add a compact `UNION` vs `UNION ALL` table in postgres M03 (near §3/§4 in reading order, implemented as an appended subsection to avoid renumbering): duplicate elimination and its cost, union-compatibility requirements, no implied output order, and a cross-link to M04 §1/§4 where recursive CTEs rely on the distinction.
- **Delta D58-5**: add a mutation-guardrail callout to postgres M03 §6/§7: `UPDATE`/`DELETE` without `WHERE` affects the whole table, so preflight the identical predicate with `SELECT` (or count), prefer `RETURNING` to audit affected rows (building on §7's `OLD/NEW` mechanics), and scope the explicit-columns rule the same way — name columns in application code for contract stability, while `SELECT *` remains acceptable in exploration and throwaway test queries (several existing module examples use it).
- **Delta D58-6 (small)**: generalise the index write-cost sentence in postgres M06 §1 terminology: every maintained index adds storage and per-write maintenance on inserts and on updates/deletes of indexed columns, so indexes are chosen by predicate selectivity and planner evidence (M07 §5), not blanket coverage; the §6 invalid-index case remains the worked failure example.
- **Optional micro-delta**: one tie-semantics line (`RANK` leaves gaps after ties, `DENSE_RANK` does not, `ROW_NUMBER` breaks ties arbitrarily without a unique `ORDER BY`) in postgres M04 §5 or `CHEATSHEET.md` §4, since the reference lists all three without stating the distinction.
- **Out-of-scope / no new artefact**: no new "18 queries" module or cheatsheet (the track already has M02–M04 and `CHEATSHEET.md`); no beginner-tier labelling (repo policy forbids audience-tier partitioning); the count 18, the "most-asked" claim, and all timing asides stay unpromoted; MySQL-flavoured variants are out of scope for this track except the existing M04 §8.1 dialect notes.

### Deterministic and negative proof ideas (hermetic PGlite, pinned PostgreSQL 18 harness)

- Extend `technologies/postgres/examples/03-sql-querying-and-joins.ts`: run `UPDATE`/`DELETE` without `WHERE` inside `BEGIN ... ROLLBACK`, assert every row was affected and the rollback restores the table, and assert the preflight `SELECT` with the same predicate predicts the `RETURNING` count exactly (D58-5 negative proof, never committed destructively).
- Fanout counterexample in the same file: two parent rows joined one-to-many to duplicated children multiply the count, `DISTINCT` hides the duplicates while a downstream `SUM` stays wrong, and de-duplicating the child side before joining restores both count and sum (D58-3).
- `UNION` vs `UNION ALL` assertion: overlapping inputs yield duplicate-preserving vs duplicate-eliminating row counts, and incompatible column counts/types raise an error (D58-4).
- In `technologies/postgres/examples/04-advanced-sql-ctes-and-window-functions.ts`: a `WHERE` on a base column vs `HAVING` on an aggregate over the same grouping produce different, explicitly asserted result sets, and an aggregate in `WHERE` is rejected while the `HAVING` form succeeds (D58-1); a ties fixture asserts `RANK` gap behaviour against `DENSE_RANK`/`ROW_NUMBER` (optional micro-delta).
- `ORDER BY`/`LIMIT` determinism: with tied sort keys, assert only set membership without a tiebreaker, then assert an exact sequence once a unique tiebreaker is added; do not assert any particular unspecified order (D58-2).
- Performance claims (`SELECT *` speed, `UNION ALL` speed, index write tax) get no timing assertions in hermetic tests; if the integrator wants them stated, they belong to M07 `EXPLAIN` discussion on the pinned version, with plan node types asserted rather than wall-clock.

### Primary sources the integrator must verify (not verified in this lane; pin to the track's PostgreSQL 18 docs, not `current`)

- `SELECT` clause semantics (`WHERE`, `GROUP BY`, `HAVING`, `DISTINCT`, `ORDER BY`, `LIMIT`, set operations): https://www.postgresql.org/docs/18/sql-select.html
- Joins: https://www.postgresql.org/docs/18/tutorial-join.html
- Window functions and ranking: https://www.postgresql.org/docs/18/tutorial-window.html
- Mutations (preflight and `RETURNING` semantics): https://www.postgresql.org/docs/18/sql-insert.html , https://www.postgresql.org/docs/18/sql-update.html , https://www.postgresql.org/docs/18/sql-delete.html
- Structure (primary keys, indexes, transactions): https://www.postgresql.org/docs/18/sql-createtable.html , https://www.postgresql.org/docs/18/ddl-constraints.html , https://www.postgresql.org/docs/18/sql-createindex.html , https://www.postgresql.org/docs/18/sql-begin.html

## Lane recommendations

- **Promote no new module from this lane.** Source 57 maps onto `architecture/ai-engineering` M05/M04/M06 and Source 58 onto `technologies/postgres` M02–M04/M06/M08 with `architecture/data-systems` M01/M05 as theory cross-links; both are owner-complete at the track level.
- **Queue for `architecture/ai-engineering` M05**: the test/run/score eval-protocol subsection (D57-1), the unknown-verdict paragraph in §4 (D57-2), and the explicit `pass@k`/`pass^k` estimators in §5.3 (D57-3), each gated on the arXiv primaries above and proved with fake-agent deterministic tests; keep "3 tries" illustrative and let §4.2 power analysis set real trial counts.
- **Queue for `technologies/postgres`**: the M03 logical-pipeline/`WHERE`-vs-`HAVING` note (D58-1), the §5 order-and-limit pitfall callout (D58-2), the §3 logical-join cardinality/fanout table (D58-3), the `UNION` vs `UNION ALL` table (D58-4), the §6/§7 mutation guardrail with explicit-columns scoping (D58-5), and the M06 §1 generalised index write-cost sentence (D58-6), all as appended subsections/callouts without renumbering, proved hermetically in `examples/03` and `examples/04` on the pinned PostgreSQL 18 harness.
- **Pointers only, no editing**: Source 57 Concepts 06/07/09 definitions (M05 §2, §5.3, Q3, glossary), Source 58 `CREATE TABLE`/`PRIMARY KEY` (M02), `BEGIN ... COMMIT` (data-systems M05 §1, postgres M08 §3), window frames (M04 §5/§6), and index depth (M06/M07).
- **Hold every number**: the 18-query count, "3 tries", all speed/rank-frequency claims, and every garbled slide fragment stay unpromoted; where the caption's one-liners are incomplete (left-join row counts, `SELECT *` speed, transaction "all or none"), the owning modules' fuller semantics win and the delta text must say so.
- **Source-quality note**: Source 57 is caption-reliable but slide-garbled in its middle rows, and Source 58 is caption-complete with an empty transcript and a garbled poster; treat both as topic checklists mapped to existing owners, exactly as the prior lanes treated dense decks, and re-derive every adopted statement from the primaries above.
