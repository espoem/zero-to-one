# Mastery fan-out review C2-DATA — data/observability slice

Commit reviewed: `eec404d9869fefb11a2f9b0a1b9f7a028c297b62` on `track/mastery-revitalization-2026-12`. Slice: `technologies/postgres`, `technologies/redis`, `technologies/sqlite`, `technologies/elasticsearch`, `technologies/observability` (62 modules). Reviewer: independent Ember 1.1 cycle-2 verification, committed tree only (status clean at review start; untracked sibling fan-out reports that appeared concurrently are not part of the commit and were ignored). No repo file was modified except this report.

## Verdict

0 blocker, 0 major, 7 minor. Every cycle-1 major in this slice is genuinely fixed in the committed tree and re-verified by execution below: the PromQL reset formula, the observability Proof Maps, the literal observability tests, the implementation-in-test-files layout, the redis `src/`-to-`lib/` move, the postgres faithful mutants and normalized negative specs, the ECE renumbering, the SQLite Python lint/typecheck wiring with new Q-SQLITE-070, the observability hands-on retype, and the Node 26 pin. All scoped gates and track suites re-run green. The 7 minors are residue the cycle-1 fixes left behind: overclaiming test titles, one stale `non-executable` Expert disclosure, incoherent integration probe paths, three postgres TLA Bounds mismatches, SQLite D11 target-cell arithmetic, redis `src/` link labels, and two review records the fixes made stale.

## Cycle-1 fixes verified

- C1-DATA-01 (PromQL reset): fixed. The lib reset branch is now the post-reset value only at `technologies/observability/examples/ts/lib/observability-model.ts:89`, the fixture asserts the exact rate `120/90` within 1e-12 at `technologies/observability/examples/ts/06-promql-mastery-and-recording-rules.test.ts:23`, and the module teaches the corrected formula at `technologies/observability/modules/06-promql-mastery-and-recording-rules.md:16`, in pseudocode at `:58`, in the Expert bullet at `:156`, and in the drill answer at `:195`; edge extrapolation is now disclosed as intentionally omitted at `:16` and `:65` instead of claimed.
- C1-DATA-02 (Proof Maps): fixed. All 13 modules now carry 52 Proof Map rows (4 per module, for example `01-…md:269-276` through `13-…md:199-206`) quoting exact active `test('NN - …')` titles with descriptions that match the test bodies; the stale-row inventory in the C1 appendix no longer reproduces. Residual title facets are C2-DATA-01.
- C1-DATA-03 (literal tests): fixed. All 13 observability test files import `lib/observability-model.ts` and the suite passes 53/53; representative replacements are the lib-backed boundary assertions at `07-…test.ts:19-25` (PENDING at 299, FIRING at 300), `05-…test.ts:53-59` (out-of-order rejection), `08-…test.ts:21-24` (SLI ratio), and the falsifiable oracle property at `01-…test.ts:33-45` (empty value arrays now allowed, product recomputed independently). The stdlib-only AsyncLocalStorage test at `03-…test.ts:6-15` remains the one legitimate non-lib demonstration, as C1 accepted.
- C1-DATA-04 (implementation in tests): fixed. Relabeling, vector matching, pending/firing evaluation, and inhibition now live in `observability-model.ts` (`applyRelabelRules`, `PromQLEngine.matchBinary` at `:96`, `RuleEvaluator`, `AlertmanagerRouter.inhibits`); a sweep of the observability test files finds no function or class implementations, only test callbacks.
- C1-DATA-05 (integration tautology): fixed in substance. `technologies/observability/examples/ts/integration/01-live-stack.test.ts:4-13` now skips only when `OBSERVABILITY_LIVE_URL` is unset and otherwise performs real `fetch` probes asserting `response.ok`. Residual probe-path incoherence is C2-DATA-03.
- C1-DATA-06 (redis `src/` shims): fixed. `technologies/redis/examples/ts/src/` no longer exists; all 20 implementations are real files under `examples/ts/lib/` (for example `lib/cache.ts` is 161 lines of implementation, not a re-export), hermetic tests import `./lib/…`, TLA specs import `../lib/…` under matching Implementation headers, and all 29 pseudocode markers point at `lib/`. Residual link labels are C2-DATA-06.
- C1-DATA-07 (redis TLA triage): fixed in structure. `.agents/reviews/redis.md:180-181` now separates modeled implementations from the unmodeled `swr.ts`, `resp.ts`, `listpack.ts`, `persistence.ts`, `query.ts`, `lua.ts`, `interleave.ts`, and `miniredis.ts` set with a reason. Residual modeled-list error is C2-DATA-07.
- C1-DATA-08 (elasticsearch count): fixed. `.agents/reviews/elasticsearch.md:333` now reads 26 Study Cases, matching the direct recount (ten modules with 2 cases, modules 04 and 11 with 3).
- C1-DATA-09 (malformed Refs): fixed. The five hands-on-turned-scenario Ref lines in `technologies/observability/exams/pca-and-otca.md` are now single module-anchor plus official-URL lines (Q-OBS-061 at `:1218` area verified well-formed, no doubled paren, no duplicated URL, no trailing test path).
- XCUT-04 postgres part (faithful mutants, normalized negatives): fixed. Line-level diffs of all six mutants against their `examples/lib/` classes show exactly one seeded hunk each (pin guard removed in `01-clock-sweep-bug.ts`, conflict check inverted in `08-lock-queue-bug.ts`, stop-limit halt omitted in `09-xid-wraparound-bug.ts`, full-page-writes forced off in `12-wal-fpi-bug.ts`, fencing on expiry removed in `13-patroni-lease-bug.ts`, slot invalidation replaced by disk exhaustion in `13-slot-wal-guard-bug.ts`), and every postgres negative spec now carries a `// Bounds:` header at line 1, a `(): boolean` invariant, and a `// Invariant:` module anchor directly above it. Residual Bounds domain mismatches are C2-DATA-04.
- XCUT-07 (ECE numbering): fixed. `technologies/elasticsearch/exams/elastic-certified-engineer.md:7` states bank `Q-ECE-001` to `Q-ECE-070` plus mock `Q-ECE-071` to `Q-ECE-082`, the mock tasks run sequentially at `:1930` to `:2273`, the scoring rows at `:2378` onward and the mock key at `:2391` onward use the new numbers, `examples/integration/exam-mock.itest.ts:63-554` titles were renumbered to match, and no `Q-ECE-1xx` identifier remains in tracked slice content (surviving mentions are dated historical run logs in `.agents/reviews/elasticsearch.md`, accurate when written).
- XCUT-09 plus the SQLite domain gap (Python wiring, Q-SQLITE-070): fixed. `technologies/sqlite/package.json:8` chains mypy into `typecheck`, `:14` chains ruff check into `lint`, and `:15-16` chain ruff format into `fmt` and `fmt:check`, with `mypy==2.4.0` and `ruff==0.17.0` pinned in `examples/python/pyproject.toml`; all three gates re-run green below. Q-SQLITE-070 was inserted at `technologies/sqlite/exams/interview.md:1440` (Litestream point-in-time restore, correct answer A with sound distractors, Ref anchor to module 11 section 3.2 at `modules/11-edge-and-distributed-sqlite.md:146`), the bank was renumbered to 076, the scoring key at `interview.md:1656` covers it, and mock references were updated at `:1702-1703`. Residual D11 cell arithmetic is C2-DATA-05.
- XCUT-14 observability part (hands-on retype): fixed. The bank now contains zero `hands-on` items; Q-OBS-061 to Q-OBS-065 are typed `scenario` in their headers, and the mock description at `pca-and-otca.md:1312` correctly lists the types in use. Residual intro wording is C2-DATA-01.
- XCUT-16 (Node pin): fixed. `technologies/observability/.mise.toml:2` pins `node = "26.13.0"`, `package.json:23` requires `>=26.13.0`, and the README Verified-against line at `README.md:3` records Node 26.13.0; every slice track now pins a Node 26 toolchain.

## C2-DATA-01 — minor — observability test titles and one exam intro line still claim facets no test or bank item exercises

**Where:** `technologies/observability/examples/ts/04-opentelemetry-collector-and-alloy.test.ts:28`, `06-promql-mastery-and-recording-rules.test.ts:26`, `09-logs-at-scale-grafana-loki-and-logql.test.ts:19`, `10-distributed-tracing-tempo-and-mimir.test.ts:10`, and `technologies/observability/exams/pca-and-otca.md:1303`.

**Evidence:** the module 04 test titled "OTTL syntax rules and span filtering" exercises only `CollectorPipelineSimulator.dropByAttribute` (`observability-model.ts:305`), an exact-match attribute filter with no OTTL parsing. The module 06 test titled "Vector matching algebra (on, ignoring, group_left)" never passes an `ignoring` option; its body at `:32-36` uses only `on` plus `groupLeft`. The module 09 test titled "LogQL parser and line filter expression" exercises only `LokiLogQL.evaluateLineFilter` (`observability-model.ts:219-220`), which accepts three line-filter operators and throws on everything else; no label selector, pipeline stage, or LogQL parser is involved. The module 10 test titled "Grafana Tempo TraceQL and Mimir consistent hash ring" asserts only ring lookups (lines 11-17); TraceQL is covered separately by the next-but-one test. Proof Map claim cells are correctly hedged ("OTTL-style", "on/group_left", "LogQL line filter evaluation", "Consistent hash ring routing"), so the overclaim lives in the quoted titles themselves. The exam intro at `pca-and-otca.md:1303` likewise still describes the bank as containing "hands-on questions" after XCUT-14 retyped all five to `scenario`.

**Contract violated:** AGENTS.md Topic Depth 3 (examples must prove the stated concepts) and the track hygiene rule in `technologies/observability/STUDY-PATH.md` (the cited assertion must match the claim); Certification section 4 (question-type labels must mirror the real format).

**Fix:** retitle the four tests to state what is asserted (for example "OTTL-style attribute filtering", "Vector matching algebra (on, group_left)", "LogQL line filter evaluation", "Mimir consistent hash ring routing") and update the four Proof Map quotes, or add the missing facet assertions (an `ignoring` join and a duplicate-right-series throw are cheap now that `matchBinary` implements both); delete the stale "and hands-on" from `pca-and-otca.md:1303`.

## C2-DATA-02 — minor — module 06 `on()` Expert bullet still declares itself non-executable although the hermetic suite now proves the absence signal

**Where:** `technologies/observability/modules/06-promql-mastery-and-recording-rules.md:157` and `:218`.

**Evidence:** the Expert bullet "An `on()` join silently drops series with no partner" ends with "Proof: non-executable — PromQL engine execution and absence semantics are not exercised by the hermetic examples, which only simulate label mapping locally." That reason is false after the C1 fix: `PromQLEngine.matchBinary` is lib code and the test at `06-promql-mastery-and-recording-rules.test.ts:26-41` exercises an `on(service)` join whose unmatched left series (search) is dropped, asserted at `:37` (result length 1). The Proof Map itself states this at module `:215` ("while unmatched rows drop"), two lines above the contradictory note at `:218` ("`on()` join absence are not executed by the hermetic model").

**Contract violated:** AGENTS.md Topic Depth 8 (an Expert Proof is either an exact test title with the assertion it proves, or `non-executable` with a specific reason; here a specific executable proof exists and the stated reason is incorrect).

**Fix:** replace the `non-executable` tail at `:157` with a Proof citation of "06 - Vector matching algebra (on, ignoring, group_left)" (or its C2-DATA-01 retitle) describing the unmatched-drop assertion, and delete the `on()` clause (and the "are" grammar) from the note at `:218`, keeping the extrapolation non-executable disclosure which remains true.

## C2-DATA-03 — minor — live-stack integration probes mix two components' paths against one base URL, so no single-component stack can pass

**Where:** `technologies/observability/examples/ts/integration/01-live-stack.test.ts:5-13`.

**Evidence:** the test reads one `OBSERVABILITY_LIVE_URL` and fetches both `/-/healthy` and `/ready` from it. The first path is the Prometheus health endpoint, whose readiness sibling is `/-/ready`; `/ready` is the Tempo/Loki-style readiness path. A Prometheus base therefore 404s on the second probe, and a Tempo or Loki base 404s on the first, so the integration test fails precisely in the "service available" case it was fixed to check (it still skips cleanly hermetically, which is why no gate catches this).

**Contract violated:** AGENTS.md Topic Depth 3 (integration tests must skip cleanly when the service is unavailable, implying a real and passable check when it is available).

**Fix:** probe one documented component per base URL (for a Prometheus base use `/-/healthy` and `/-/ready`), or accept separate env vars per component, and name the expected component in the skip message and the module 13 continuity text.

## C2-DATA-04 — minor — three postgres TLA Bounds comments misreport the enumerated step/owner/mode domains

**Where:** `technologies/postgres/examples/tla/01-clock-sweep.tla.ts:1` against guards at `:9`, `:15`, `:21`; `technologies/postgres/examples/tla/negative/08-lock-queue-violates-invariant.tla.ts:1` against the action at `:8-9`; `technologies/postgres/examples/tla/negative/13-slot-wal-guard-violates-invariant.tla.ts:1` against guards at `:9` and `:15`.

**Evidence:** the positive clock-sweep spec claims "at most 3 steps" while all three guards allow 4 increments. The lock-queue negative claims 3 owners, 3 lock modes, and at most 3 steps, but its only action accepts 2 owners (`'r1' | 'd1'`) and 2 modes (`ACCESS_SHARE`, `ACCESS_EXCLUSIVE`) with a `steps >= 2` guard, so the checked domain is strictly smaller than the copied-from-positive Bounds text (the positive spec at `08-lock-queue.tla.ts:1` does match its own 3-owner, 3-mode, 3-step actions). The slot-wal-guard negative claims "at most 4 steps" while both guards cap at 3. All specs still exit with their seeded codes (`tla-check` green per track below), so no invariant conclusion changes; the Bounds text itself is inaccurate in both directions (one conservative underclaim, two overclaims).

**Contract violated:** AGENTS.md Topic Depth 9 (every positive spec starts with a Bounds comment listing each finite domain, and a passing run "means no stated invariant was violated inside the enumerated domains" — report bounds honestly; normalized negatives inherit the same header discipline).

**Fix:** align the three Bounds lines with the guards (clock-sweep positive to "at most 4 steps", or tighten guards to 3; lock-queue negative to 2 owners, 2 modes, at most 2 steps; slot-wal negative to at most 3 steps), keeping the paired positive and negative headers consistent with each other.

## C2-DATA-05 — minor — SQLite D11 target cells still sum to 75 against stated 76 totals in both exam files

**Where:** `technologies/sqlite/exams/interview.md:25` against `:27`, and `technologies/sqlite/exams/README.md:31` against `:33`.

**Evidence:** inserting Q-SQLITE-070 raised D11 from 5 to 6 questions (the D11 section now runs Q-SQLITE-066 at `interview.md:1367` through Q-SQLITE-071), and both total rows were updated to 76, but the D11 cells were left at 5 in the interview Domains table and in the coverage-matrix Target Qs column. Both columns therefore sum to 75, contradicting their own total rows, the matrix prose at `exams/README.md:17` ("totalling 76 questions"), and the counts bullet at `:42` ("Target Qs column above (76 total…)"). `tools/check-questions.ts` still passes because it counts scoring-key rows (76, verified) rather than these printed cells.

**Contract violated:** AGENTS.md Certification section 2 (the coverage matrix states each domain's weight, count, and coverage status; the printed counts must reconcile with the bank they map).

**Fix:** change the D11 cell from 5 to 6 in both files (`interview.md:25` Questions column and `exams/README.md:31` Target Qs column); no other counts change.

## C2-DATA-06 — minor — redis module link labels still name the deleted `src/` tree in 20 places

**Where:** representative lines `technologies/redis/modules/01-model-architecture-and-protocol.md:194`, `04-caching-patterns.md:5`, `04-caching-patterns.md:66`, `12-operations-security-observability-and-valkey.md:5`; 20 label lines in total across the 12 modules.

**Evidence:** the C1-DATA-06 fix retargeted every link destination from `../examples/ts/src/…` to `../examples/ts/lib/…` (link-check passes), but the visible link text was left as `` `src/<name>.ts` `` in 20 module prose/example-header links, directing readers to a path that no longer exists (only upstream Redis C sources such as `src/listpack.c` legitimately keep that prefix). The pseudocode markers themselves were updated correctly.

**Contract violated:** AGENTS.md Topic Depth 9 (canonical implementations live in `examples/ts/lib/`; stated paths must match the layout the markers and TLA headers now use).

**Fix:** mechanical rename of the 20 labels from `` `src/<name>.ts` `` to `` `lib/<name>.ts` `` (or the full `examples/ts/lib/…` form already used in the Executable proofs headers); no destination changes.

## C2-DATA-07 — minor — two review records now misdescribe the tree after the cycle-1 fixes

**Where:** `.agents/reviews/observability.md:41` and `.agents/reviews/redis.md:180`.

**Evidence:** the observability lane residual at `:41` still states that Proof Map tables "cite titles that do not match active tests" and "some placeholder tests are vacuous"; both clauses are false at `eec404d` (52 exact-title Proof Map rows and 53 lib-backed tests verified above), although the attached inline-sketch clause for modules 08-13 may still hold. The redis triage line at `:180` lists `cache.ts` among "TLA-ts modeled implementations", but no positive spec imports `lib/cache.ts` (the 20 spec imports cover 11 lib files: encoding, zset, keyspace, cachepatterns, nearcache, multi, streams, coordination, replication, cluster, ops), and the sentence ends with a dangling closing parenthesis after "specs". `cache.ts` (`CacheAside`, `getWithLock`) is exercised by hermetic tests only, so the modeled list overstates coverage by one file.

**Contract violated:** AGENTS.md Multi-Agent Workflow (the reviews file records what was used and what remains; the record must not contradict the committed tree it gates).

**Fix:** append a dated correction line to `.agents/reviews/observability.md` superseding the Proof Map/vacuous-test clause, and remove `cache.ts` from the modeled list at `.agents/reviews/redis.md:180` (adding it to the unmodeled line with its reason, async cache-aside orchestration covered by node:test) plus delete the stray parenthesis.

## Checked and clean (no finding)

Canonical mastery layers in all 62 modules (Study Case recount: postgres 26, redis 24, sqlite 36, elasticsearch 26, observability 39, every module at or above the 2-case floor with the three-bullet form; Expert bullets within the 4-bullet cap; Continuity prev/next and track-prefixed ownership anchors), and no Study Case section in the slice cites a test file at all, satisfying the bare-test-reference ban. Pseudocode markers resolve in all five tracks (13 postgres, 29 redis, 15 sqlite, 12 elasticsearch, 14 observability) with `tools/pseudocode-check` at 0 issues. Exam banks are sequential with complete scoring keys and mocks present (postgres 65, redis 65, sqlite 76, elasticsearch 70 plus 12 mock tasks scoring-keyed separately, observability 65 with the 60-question timed mock), Ref anchors and official-URL hosts validate under the strengthened `tools/check-questions.ts` (2843 questions repo-wide, 0 schema issues). Hands-on items in redis (5), sqlite (9), and elasticsearch (45) carry Verification references into `examples/`; postgres and observability correctly carry none for knowledge-format exams. No Beginner/Medior/Senior tier label occurs anywhere in the slice (case-insensitive grep count 0). No tracked-file leaks: `.venv` and `node_modules` trees are ignored and untracked, and the only email-shaped strings are synthetic placeholders (for example `user@domain.com` in a cardinality example). Toolchain pins are coherent (every slice `.mise.toml` pins Node 26; TypeScript 7.0.2). The remaining observability `non-executable` Expert reasons besides C2-DATA-02 were individually re-read and are honest runtime/server-side boundaries; the elasticsearch historical `Q-ECE-1xx` mentions are dated run logs, not current references.

## Gates re-run by this reviewer (all at `eec404d`, via `mise exec`)

- Markdown gates scoped to the five tracks: `proof-check` 62 modules 0 issues; `pseudocode-check` 5 tracks 0 issues; `link-check` 2612 links 0 broken; `wrap-check` 0 wrapped lines; `table-check` 509 tables 0 failing; `mermaid-check` 118 diagrams 0 failing; `katex-check` 1567 expressions 0 failing; `heading-check` 0 duplicate headings; `svg-check` 6 files passed; `check-questions` (repo-wide) 2843 questions across 39 files, 0 schema issues.
- `tla-check` per track: postgres 6 positive + 6 negative 0 issues; redis 20 + 20 0 issues; sqlite 3 + 3 0 issues; elasticsearch 4 + 8 0 issues; observability 2 + 2 0 issues.
- Track suites (`npm test`): postgres 13 example scripts plus 48 node tests plus TLA, exit 0; redis 184 tests plus TLA, exit 0; sqlite 235 TypeScript tests plus 7 pytest tests plus TLA, exit 0; elasticsearch 253 tests plus TLA, exit 0; observability 53 tests plus TLA, exit 0.
- Track `typecheck`, `lint`, and `fmt:check`: exit 0 in all five tracks, including the new SQLite ruff/mypy wiring (ruff check clean, mypy clean on 1 file, ruff format clean on 1 file).

## Resolution (integrator, cycle 3)

All cycle-2 findings in this lane were verified fixed in [mastery-fanout-c3-data.md](./mastery-fanout-c3-data.md); see its cycle-2 disposition for the per-finding evidence and final gate state.
