# Mastery fan-out review C4-DATA — data/observability slice

Commit reviewed: `5d196dd5643b7126b010cb3e983a5b3132383d2a` on `track/mastery-revitalization-2026-12`. Slice: `technologies/postgres`, `technologies/redis`, `technologies/sqlite`, `technologies/elasticsearch`, `technologies/observability` (62 modules). Reviewer: independent Ember 1.1 cycle-4 verification, committed tree only (status clean at review start; untracked sibling cycle-4 fan-out reports that appeared concurrently are not part of the commit and were ignored). No repo file was modified except this report. Both C3-DATA findings are fixed, and the interim TypeScript 7.1.2 / Python 3.15.3 migration (`5d3d6a4`) plus the cycle-3 TLA negative-spec mirroring (`0d7eee3`) introduced no test, gate, or exit-code regression: every scoped Markdown gate, `check-questions`, `tla-check`, and every track suite re-run green below. The 2 remaining minors are Bounds/prose text drift of the same class the earlier cycles targeted: Postgres module 01 prose still cites the pre-mirroring clock-sweep bounds, and the Elasticsearch aliases Bounds lines (positive spec and both negatives) still list an alias name no action uses.

## Verdict

0 blocker, 0 major, 2 minor.

## C3-DATA fixes verified

- C3-DATA-01 (Elasticsearch HLL merge mutant header): fixed. `technologies/elasticsearch/examples/tla/negative/mutants/07-hll-merge-bug.ts:3` now reads "merge() replaces the exact set with the incoming sketch instead of taking the union", matching the seeded bug at `:48-49` and the faithful `addHash` at `:32-41`. The negative spec still fails with exit 12 under the scoped `tla-check` below, so the modeled behavior is unchanged.
- C3-DATA-02 (observability module 10 Expert ring proof): fixed. The bullet at `technologies/observability/modules/10-distributed-tracing-tempo-and-mimir.md:178` now ends "asserts a repeated lookup of a deterministic key returns one of the two added ingester names; the test does not assert wrap-around or distribution", which matches the test body at `technologies/observability/examples/ts/10-distributed-tracing-tempo-and-mimir.test.ts:14-16` (membership at `:15`, repeated-lookup equality at `:16`) and the Proof Map row at `modules/10-distributed-tracing-tempo-and-mimir.md:228`. `proof-check` passes over all 62 modules.

## Migration and bundled cycle-3 changes verified

- TypeScript 7.1.2: every slice track pins `"npm:typescript" = "7.1.2"` in `.mise.toml` and `"typescript": "7.1.2"` in `package.json`, `tsc --version` reports 7.1.2 from each track's installed `node_modules`, and the README verified/tooling lines that name TypeScript were updated (`technologies/redis/README.md:3`, `technologies/sqlite/README.md:3`, `technologies/elasticsearch/README.md:3`, `technologies/observability/README.md:3`; the postgres README verified line never named TypeScript). A grep of the slice's tracked sources (`*.md`, `*.json`, `*.toml`, `*.ts`, `*.py`, excluding `node_modules`, `package-lock.json`, and `mise.lock`) finds no surviving `7.0.2`, `3.15.2`, or `3.53.1` string.
- Python 3.15.3 / SQLite 3.55.0: `technologies/sqlite/.mise.toml` pins python 3.15.3 with the `mise.lock` checksums updated, all `uv run --frozen --python 3.15.3` script references in `technologies/sqlite/package.json` were updated, and execution under that pin prints Python 3.15.3 and `sqlite3.sqlite_version` 3.55.0, matching `BUNDLED = "3.55.0"` in `technologies/sqlite/examples/python/test_python_sqlite3.py:13` and the updated claims in `technologies/sqlite/README.md:3`, `CHEATSHEET.md:54`, `modules/01-what-sqlite-is-bindings-and-cli.md:150`, `modules/06-wal-mode.md:299`, and `exams/interview.md:81`. The unchanged `uv.lock` is consistent: `requires-python = "==3.15.*"` admits 3.15.3 and the frozen pytest/typecheck/lint runs below pass.
- Bundled TLA negative-spec mirroring in `0d7eee3`: the expanded negatives are byte-identical to their positive specs except the seeded-bug header line, the mutant import aliased to the real class name, and the relative Invariant link depth (verified by diff for the elasticsearch 08/11 specs, the postgres 01/08 specs, and the sqlite 05 spec; the remaining changed specs follow the same pattern). Every changed spec's Bounds step claim matches its `steps >=` guards (audited across all 24 changed spec files), and the redis negatives now import their helpers from the mutants, which are faithful single-hunk copies (05-multi drops only the WATCH-conflict check, 06-stream changes only `xack` to count without deleting, 10-psync drops only the backlog-bounds check, 10-sentinel drops only the reachable-majority requirement, each verified by diff against `examples/ts/lib/`). The postgres module 08 prose at `modules/08-concurrency-mvcc-and-isolation.md:283` correctly matches the mirrored lock-queue bounds. The one prose casualty of the mirroring is C4-DATA-01.

## C4-DATA-01 — minor — Postgres module 01 prose still cites the pre-mirroring clock-sweep bounds (3 frames, 4 steps)

**Where:** `technologies/postgres/modules/01-architecture-process-memory-and-storage.md:225` and `:247` against `technologies/postgres/examples/tla/01-clock-sweep.tla.ts:1`.

**Evidence:** both prose spots state the model was bounded-checked with "3 frames, 3 pages, 4 steps" (`:225` parenthetical, `:247` "across 3 frames and 4 steps"). The positive spec now declares "2 buffer frames (0..1), 3 page IDs (1..3), usage_count capped at 5, at most 5 steps" at `:1`, constructs `ClockSweepPool(2)`, and guards every action at `steps >= 5`; the negative spec was mirrored to the same 2-frame/5-step shape in `0d7eee3`. The spec itself is honest and `tla-check` is green, so only the module prose misstates the checked bounds (and the mirroring silently narrowed the positive model from 3 frames to 2).

**Contract violated:** AGENTS.md Topic Depth 9 (Bounds are reported honestly; a module citing a spec's bounds must cite the bounds the spec actually runs).

**Fix:** update both prose spots to "2 frames, 3 pages, 5 steps", or restore the 3-frame/4-step positive spec and re-mirror the negative to match.

## C4-DATA-02 — minor — Elasticsearch aliases Bounds lines list an alias name no action uses

**Where:** `technologies/elasticsearch/examples/tla/08-aliases.tla.ts:1`, `technologies/elasticsearch/examples/tla/negative/08-aliases-atomicity-violates-invariant.tla.ts:2`, and `technologies/elasticsearch/examples/tla/negative/08-aliases-write-index-violates-invariant.tla.ts:2`.

**Evidence:** all three Bounds lines claim "alias names 'seed' and 'products'", but a grep of `technologies/elasticsearch/examples/tla/` finds `products` only in those three Bounds lines — every action (`seed`, `failedUpdate`, `swapWriteIndex`, `addSecondWrite`) hardcodes the alias `seed`. The claim pre-existed in the positive spec at `dbb7613` (verified by `git show`) and was newly propagated to both negatives when they were mirrored to the positive in `0d7eee3`. The specs themselves are honest in behavior and pass `tla-check` with exit 12; only the stated finite domain overclaims a value that is never exercised.

**Contract violated:** AGENTS.md Topic Depth 9 (every spec's Bounds comment lists each finite domain; a listed domain value that no action can produce misreports the enumerated state space).

**Fix:** drop `'products'` from the Bounds line in all three files (leaving "alias names 'seed'"), or add an action that uses a second alias name.

## Checked and clean (no finding)

C3-DATA-01 and C3-DATA-02 are fixed as detailed above, with no other stale 7.0.2 / 3.15.2 / 3.53.1 strings in the slice. The mirrored negative specs check out: Bounds step claims match guards in every changed spec, the redis mutant helpers imported by the negatives are faithful copies, the postgres WAL-FPI mutant constructor now accepts (and ignores) the real `fullPageWrites` argument so the spec's `new WalFpiTracker(true)` mirrors the real signature, and all 39 negative specs still fail with their expected exit codes under `tla-check`. No new tier labels, test-reference violations, or version-pin incoherence were found in the diff since `dbb7613`.

## Gates re-run by this reviewer (all at `5d196dd`, via `mise exec`)

- Markdown gates scoped to the five tracks: `proof-check` 62 modules 0 issues; `pseudocode-check` 5 tracks 0 issues; `link-check` 2613 links 0 broken; `wrap-check` 0 wrapped lines; `table-check` 509 tables 0 failing; `mermaid-check` 118 diagrams 0 failing; `katex-check` 1567 expressions across 92 files 0 failing; `heading-check` 0 duplicate headings across 92 files; `svg-check` 6 files passed; `check-questions` (repo-wide run) 2888 questions across 39 files, 0 schema issues.
- `tla-check` scoped to the five tracks: 35 positive specs and 39 negative specs, 0 issues (postgres 6+6, redis 20+20, sqlite 3+3, elasticsearch 4+8, observability 2+2).
- Track suites (`npm test`, each exit 0 including its `test:tla` chain): postgres 48 node tests plus TLA; redis 184 tests plus TLA; sqlite 235 TypeScript tests plus 7 pytest tests plus TLA; elasticsearch 253 tests plus TLA; observability 53 tests plus TLA.
- Track `typecheck`, `lint`, and `fmt:check`: exit 0 in all five tracks under TypeScript 7.1.2 (each track's `tsc --version` confirms 7.1.2), including the SQLite mypy and ruff wiring under Python 3.15.3.
- SQLite version execution: `uv run --frozen --python 3.15.3 python -c` in `technologies/sqlite/examples/python` prints Python 3.15.3 and sqlite_version 3.55.0, exit 0.

## Resolution (integrator, 2026-12-21 · cycle 4)

- C4-DATA-01 FIXED — Postgres Module 01 prose now cites the actual 2-frame, 3-page, 5-step clock-sweep bounds in both the Optimizations paragraph and the Expert bullet, matching `01-clock-sweep.tla.ts`.
- C4-DATA-02 FIXED — the three Elasticsearch 08-aliases Bounds lines now list only the exercised alias name `'seed'`.
