# language-mirror-check

Enforces the mirrored trio layout for the algorithm examples in `algorithms/dsa`, `architecture/distributed-systems`, and `architecture/data-systems`.

```bash
node --test tools/language-mirror-check/check.test.mjs
node tools/language-mirror-check/check.mjs .
```

## Lint rules

- Every `<!-- algorithm: ... lib=../examples/lib/<slug>.ts#... -->` marker must be well formed and points to an existing TypeScript source; malformed markers and missing marker targets fail the check.
- Every library filename is a prefix-free kebab-case unit slug (`<slug>.ts`), Python `snake_case` (`<snake_slug>.py`), or Scala `PascalCase` (`<PascalSlug>.scala`); order prefixes such as `01-`, `01b-`, or `02b-` are rejected.
- All three languages must provide a mirrored source and test pair for every marker and support unit:
  - TypeScript: `examples/lib/<slug>.ts` and `examples/<slug>.test.ts`
  - Python: `examples/python/lib/<snake_slug>.py` and `examples/python/test_<snake_slug>.py`
  - Scala: `examples/scala/lib/<PascalSlug>.scala` and `examples/scala/<PascalSlug>.test.scala`
- Every source file in `examples/lib/`, `examples/python/lib/` (except `__init__.py`), and `examples/scala/lib/` has a mirrored test file; orphan tests in any language are rejected.
- Source files must use their language's casing convention and must not use lane prefixes such as `part1_`, `part2_`, `dist01_`, `data01_`, `Part1`, or `Dist01`/`Data01_`.
- Implementation modules must not import test frameworks (`node:test`, `pytest`/`hypothesis`/`unittest`, `munit`/ScalaCheck); tests live only in the mirror test file.
- Files outside the mirror layout are rejected: `examples/` allows `*.test.ts` plus the `lib`, `python`, `scala`, and `tla` directories; `examples/python/` allows `test_*.py`, `conftest.py`, `pyproject.toml`, `uv.lock`, and `.python-version`; `examples/scala/` allows `*.test.scala`, `.scalafmt.conf`, and `project.scala`.
- Shared helpers that are not marker units are registered in `supportUnits` in `check.mjs`, keyed by unit slug with a non-empty reason, and must provide the same mirrored source/test files in all three languages. Stale entries (no matching TypeScript source) and entries that collide with a marked unit are rejected.

## Mirrored support units

Every helper in the three tracks is mirrored in TypeScript, Python, and Scala; there are no TypeScript-only example exceptions:

- `binary-counter` (`algorithms/dsa`): module 01 amortization harness and TLA-ts spec `01-binary-counter.tla.ts`; all three languages exercise the same `BinaryCounter` and `popcount` contract.
- `shrinking-array` (`algorithms/dsa`): module 01 shrink-policy analysis and TLA-ts spec `01-shrinking-array.tla.ts`; trio mirrors compare copy counts under half and quarter thresholds.
- `linear-structures-and-deque` (`algorithms/dsa`): module 02 ring-buffer deque, sentinel list, and bitwise primitives; trio mirrors share behavior tests and TLA-ts specs.
- `prng` (`architecture/distributed-systems`): deterministic Mulberry32 PRNG used by modules 01/02/12 and tests across all three languages with seed-42 parity.
- `system-models` (`architecture/distributed-systems`): module 01 Two Generals and CAP partition models; trio mirrors implement the same simulation and tests.
- `rpc-and-detectors` (`architecture/distributed-systems`): module 02 idempotency table, jitter backoff, and Phi-Accrual detector; all three implementations share deterministic contract tests.

## Instructions and shift-left protection

1. When adding a marker, choose the prefix-free TS lib slug first, then add the Python and Scala source and mirror test files with the exact slug conversion above.
2. Link the mirrored implementation files from the owning module, and update `README.md`/`STUDY-PATH.md` if a runnable path or command changes.
3. Run `node tools/language-mirror-check/check.mjs .` locally; the root `npm run check` (`lint:mirror`) and the `language-mirror` `hk.pkl` pre-commit hook (which also watches `tools/language-mirror-check/**`) run it automatically before a commit can land.
4. To add a legitimate shared helper, add it to `supportUnits` in `check.mjs` with its slug and reason, document it in this README in the same change, and add all three language mirrors and tests; otherwise the checker rejects it as unregistered misconduct.

## Tests

`check.test.mjs` imports the track list from `check.mjs` and covers valid mirrors including registered support units and allowed config files; missing Python/Scala/TS mirrors; missing marker targets; malformed markers; order-prefixed TypeScript filenames; lane-prefixed Python/Scala files; orphan Python/TypeScript/Scala tests; unregistered modules; stale `supportUnits` entries; unexpected top-level Python/Scala files; `PASCAL_OVERRIDES` for `bplus` and `xfetch`; and test-framework imports inside implementation modules.
