# Review: technologies/valkey

State: complete. Opus and Antigravity Neon passed the final gate on 2026-12-24.

## Who produced what

| Part | Author | Checked by |
| --- | --- | --- |
| Modules, TypeScript code, tests, TLA-ts specs, compose files | Opus | hermetic tests, live tests, Neon |
| Python and Scala ports, except module 01 | Gemini Helium | Opus read every file and reran pytest, mypy, ruff and the Scala tests |

Facts come from the source of tag 9.2.2, the official documentation repository and a live server with that version, not from memory. The versions of commands come from the command definitions in the source.

## Neon findings

| Module | Verdict | Resolution |
| ------ | ------- | ---------- |

## Findings of our own checks

- The release notes of 9.2.0 write the ACL rule for roles as `role:<name>`. The server accepts only `role=<name>`, as the command definition says.
- GLIDE stops waiting after 250 ms by default. Module 01 uses this as its example: the server still runs the command.
- A stored hash of five short fields needs 143 bytes, five separate strings need 267 bytes (10,000 users, `used_memory`).

## Additions to the syllabus

The brief was written before the 9.2 documentation was read in full. Added: path hashes (module 02), hot key tracking (04), conditions of `EXEC` (05), `XACKDEL` and `XDELEX` (06), `INCREX` and `DELEX` (07), ACL roles (12). Out of scope: the large-object module, because it is at version 0.x and not part of the bundle; RDMA, because it needs special network hardware; writing modules in C.

## TLA-ts triage

- `01-resp`: `tla: not applicable — a pure function of its input; a property test cuts the input at random places`.
- `02-ranked-tree`, `02-path-tree`: `tla: not applicable — sequential data structures without interleaving; property tests compare them with a sorted array and a full search`.
- `03-sampled-cache`, `03-expiry-cycle`: `tla: not applicable — sequential simulations; property tests compare the pool with sorting and the cycle with a filter`.
- `04-leased-cache`: one spec with one invariant and one mutant. `04-early-refresh`: `tla: not applicable — a pure function`. `04-cache-aside`: the same protocol over the network, tested live.
- `05-transaction-store`: one spec with one invariant and one mutant.
- `06-stream`: one spec with two invariants (no lost entry, no deletion before the other group) and one mutant for each. `06-worker`: network code around it, tested live.
- `07-fenced-lock`: one spec with one invariant and one mutant. `07-rate-limits`: arithmetic on one number, covered by property tests. `07-once`: network code, tested live.
- `08-bloom-filter`: one spec with one invariant and one mutant. `08-rank-fusion`: tla: not applicable — a pure function without state.
- `09-snapshot`: one spec with one invariant and one mutant. `09-append-log`: one spec with one invariant and one mutant.
- `10-replication`: one spec with one invariant and one mutant. `10-sentinel`: network code, tested live; the vote itself belongs to `architecture/distributed-systems`.
- `11-key-slot`: tla: not applicable — a pure function without state. `11-slot-routing`: one spec with one invariant and one mutant.
- `12-access-rules`: tla: not applicable — a pure decision without state that changes.

## Gate

- Opus: `verdict: pass` on 2026-12-24. Hermetic tests 67 TypeScript, 70 Python, all Scala suites; 9 positive and 10 negative model checks; all live tests with 0 skipped; `demo:e2e` twice, and once from a clean clone; root `npm run check` 0. Every version number next to a command was compared with the command definitions in the source of 9.2.2; this corrected `CLUSTERSCAN` from 9.2 to 9.1.
- Antigravity Neon, final round 1 on 2026-12-24: 29 parts, 13 passed, 16 with findings. All findings were checked against the source of 9.2.2. All were corrected except one: `EXEC IFEQ` exists (`parseExecCondition` in `multi.c`, and a live test uses it).
- Antigravity Neon, rounds 2 and 3 on 2026-12-24: the changed parts and the whole question bank were read again. Two last findings were corrected. `verdict: pass` for all 29 parts.

## Claude review

One Claude reader (Sonnet) on 2026-12-24, asked to read as if nobody had checked the track. Sources: server source of tag 9.2.2 and the official documentation repository.

| Part | Finding | Resolution |
| --- | --- | --- |
| 09 | With `appendfsync everysec` a killed process never loses an answered write | Fixed: while the last sync still runs, the server holds the write back for up to two seconds and goes on answering (`flushAppendOnlyFile` in `aof.c`, latency documentation) |
| Bank | Q-VK-029 did not say that more entries arrived than the limit; a reason in Q-VK-041 spoke of the log without the kind of failure | Fixed |
| 07 | `once` freed the claim also when the work had succeeded and only storing the answer failed, so a repetition paid again at once | Fixed: the claim is freed only when the work throws; new hermetic test, which fails with the old code; the text names both remaining gaps |
| 06 | The worker ignored the IDs that `XAUTOCLAIM` reports as deleted, against the boundary case of the module | Fixed: it logs them |
| Glossary | Two reference labels named Valkey for an ITU and an IETF text | Fixed |
| 01 to 12, cheatsheet | Configuration defaults, the versions since of the commands, reply codes of `XACKDEL`, roles and database rules of ACL (`acl.c`), search scoring and `FT.HYBRID`, 45 external links, the Python and Scala mirrors against TypeScript | Rejected: confirmed by the source, the command definitions, the documentation or the comparison |

Not read line by line: the unit tests, the TLA specs and the integration tests. The change in module 09 comes from the source only; no live test forces a slow disk. Two library files changed, `07-once.ts` and `06-worker.ts`, so the live tests of modules 06 and 07 and the demo, which uses the same worker, must run again.

Verdict: `verdict: pass` on 2026-12-24.
