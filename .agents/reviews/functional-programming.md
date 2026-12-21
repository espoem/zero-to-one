# Review: architecture/functional-programming · reviewer challenger & verifier · 2026-11-20 · branch track/scala-fp

## Summary

Verdict: **approved after resolution**. All mechanical, schema, depth, leak, and test gates passed (`38/38` TS + Scala 3 tests, `65/65` exam questions, `0` broken links/tables/Mermaid/KaTeX/headings). Challenger identified 2 P1 findings (`ST.apply` lazy memoization bug and stray trailing `$$` markers in M10/M11), 1 P2 README link update, and 3 P3 polish items, all resolved below.

## Findings

- [x] **P1** `architecture/functional-programming/examples/scala/TrampolineAndST.test.scala:49-51` & `modules/12-effects-io-trampolining-st-and-streaming.md:213-215`: `ST.apply(a: => A)` cached `a` in `lazy val memo = a`, causing reused actions like `val r = ref.read` to return stale snapshots after `ref.write` → evaluate `a` freshly in `def run(s: S) = (a, s)` and add a regression test proving `val r = ref.read` observes subsequent writes.
- [x] **P1** `architecture/functional-programming/modules/10-functors-monads-and-kleisli-composition.md:428` & `modules/11-applicative-and-traversable-functors.md:424`: Stray unclosed trailing `$$` line after final `</details>` → removed in both files.
- [x] **P2** `architecture/functional-programming/README.md:67`: Referenced `languages/scala` as `(planned companion track)` without a relative link → linked directly to `../../languages/scala/README.md`.
- [x] **P3** `architecture/functional-programming/exams/fp-interview.md:856` (`Q-FP-043`), `modules/01:273`, `modules/02:178`: Conversational self-talk (`Wait—...`, `ignoring overflow? Actually...`) → rewritten as direct expository prose.
- [x] **P3** `architecture/functional-programming/examples/typescript/04-parsers-and-monoids.test.ts:323`: Variable `sumAndCount` computed `[sum, product]` → renamed to `sumAndProduct`.

## Agent Provenance

- Orchestration & integration: Antigravity (root)
- Implementation workers (`flash` tier, disjoint lanes validated via `lane-check.ts`): `fp-modules-1` (M01–M06), `fp-modules-2` (M07–M12), `fp-meta-code` (README, GLOSSARY, CHEATSHEET, exams, TS & Scala 3 proofs)
- Independent read-only verification (`flash`): `zto-verifier` (PASS across all gates, working-tree invariant confirmed)
- Adversarial challenge (`flash`, read-only): `zto-challenger`

## Resolution

- [x] P1 `ST.apply` unmemoized in `TrampolineAndST.test.scala` and `modules/12`; added `STRef.read` reuse regression test (`38/38` track tests passing).
- [x] P1 stray trailing `$$` removed from `modules/10` and `modules/11`.
- [x] P2 `README.md` linked directly to `../../languages/scala/README.md`.
- [x] P3 prose self-talk and `sumAndProduct` naming resolved; `npm run check` and track tests re-verified green.

## Mastery revitalization lane (Antigravity Helium) · 2026-12-20

- Lane completed the mastery layers in all 12 modules, `STUDY-PATH.md`, 20 pseudocode markers, 7 extracted TypeScript libraries, 5 positive TLA-ts specs with 10 negative specs/10 faithful mutants, anchored all 65 exam `Ref:` lines, and added a complete 65-row scoring key. Track gates and all 10 scoped root checks passed.
- TLA-ts triage:
  - `examples/tla/04-lazy-memo.tla.ts`, `05-candy-dispenser.tla.ts`, `06-blocking-pool.tla.ts`, `08-parser-commit.tla.ts`, `12-process-bracket.tla.ts`: modeled invariants with seeded-bug negative specs.
  - `examples/lib/01-persistent-and-errors.ts`: tla: not applicable — pure immutable algebraic data structures and total combinators with no mutable state machine or concurrency protocol.
  - `examples/lib/02-laziness-and-state.ts`: tla: not applicable — pure corecursive stream combinators and deterministic 48-bit BigInt LCG transitions (lazyCons and stepMachine are modeled by `04-lazy-memo.tla.ts` and `05-candy-dispenser.tla.ts`).
  - `examples/lib/03-par-deadlock-and-nonblocking.ts`: tla: not applicable — microtask-queue callback scheduler relying on JS Promise resolution rather than multi-thread interleaving (BlockingPool capacity/leak invariants are modeled by `06-blocking-pool.tla.ts`).
  - `examples/lib/04-parsers-and-monoids.ts`: tla: not applicable — pure stateless parser combinators and associative monoid reductions (parser commit transition is modeled by `08-parser-commit.tla.ts`).
  - `examples/lib/05-monad-applicative-traverse-laws.ts`: tla: not applicable — pure type-class law and traversal implementations with no stateful lifecycle; verified via fast-check.
  - `examples/lib/06-trampoline-free-and-streams.ts`: tla: not applicable — pure recursion evaluators and in-memory console AST interpreter (process bracket lifecycle is modeled by `12-process-bracket.tla.ts`).
  - `examples/lib/07-pbt-algorithms.ts`: tla: not applicable — pure arithmetic/loop helpers with no mutable protocol state.
