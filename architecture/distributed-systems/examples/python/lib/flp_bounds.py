"""Module 01: synchronous FloodSet consensus and Ben-Or randomized consensus.

Port of ``examples/lib/flp-bounds.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from typing import TypeVar

from lib.prng import Prng

T = TypeVar("T")


@dataclass(frozen=True)
class Crash:
    proc: int
    round: int  # 1-based round in which the process crashes
    reaches: int  # bitmask of recipients that still get its round message


def flood_set_agrees(inputs: list[int], rounds: int, crashes: list[Crash]) -> bool:
    """Synchronous FloodSet consensus: decide min(W[p]) for every survivor.

    Returns True iff all surviving processes decide the same value after
    ``rounds`` synchronous rounds under the supplied crash pattern. A crash in
    round ``r`` delivers only to the recipients selected by ``reaches``.
    """
    n = len(inputs)
    w: list[set[int]] = [{v} for v in inputs]
    crash_round: dict[int, Crash] = {c.proc: c for c in crashes}
    for r in range(1, rounds + 1):
        snapshot = [set(s) for s in w]
        for p in range(n):
            c = crash_round.get(p)
            if c is not None and c.round < r:
                continue  # already dead
            for q in range(n):
                if q == p:
                    continue
                qc = crash_round.get(q)
                if qc is not None and qc.round < r:
                    continue
                if c is not None and c.round == r and not ((c.reaches >> q) & 1):
                    continue  # partial send then crash
                w[q].update(snapshot[p])
    decisions: set[int] = set()
    for p in range(n):
        if p not in crash_round:
            decisions.add(min(w[p]))
    return len(decisions) <= 1


def all_crash_patterns(n: int, f: int, rounds: int) -> list[list[Crash]]:
    """All crash patterns involving at most ``f`` processes (ordered by proc)."""
    patterns: list[list[Crash]] = [[]]
    subsets = 1 << n

    def rec(start: int, cur: list[Crash]) -> None:
        if len(cur) == f:
            return
        for p in range(start, n):
            for r in range(1, rounds + 1):
                for m in range(subsets):
                    nxt = [*cur, Crash(proc=p, round=r, reaches=m)]
                    patterns.append(nxt)
                    rec(p + 1, nxt)

    rec(0, [])
    return patterns


@dataclass
class BenOrResult:
    decisions: dict[int, int]
    rounds: int


def _sample(xs: Sequence[T], rng: Prng, size: int) -> list[T]:
    return rng.shuffle(xs)[:size]


def ben_or(
    inputs: list[int],
    f: int,
    crashed: set[int],
    seed: int,
    max_rounds: int = 500,
) -> BenOrResult:
    """Ben-Or randomized binary consensus with crash faults (n > 2f).

    Each alive process samples an adversarial-ish subset of size n - f of
    current reports (Phase R) and proposals (Phase P). Decided values are
    final; individual stale proposals may be overwritten, matching the
    TypeScript baseline.
    """
    n = len(inputs)
    rng = Prng(seed)
    x = list(inputs)
    decided: dict[int, int] = {}
    alive = [p for p in range(n) if p not in crashed]
    sample_size = n - f

    for round_no in range(1, max_rounds + 1):
        proposals: dict[int, int | None] = {}
        for p in alive:
            got = _sample([x[q] for q in alive], rng, sample_size)
            ones = sum(1 for v in got if v == 1)
            zeros = len(got) - ones
            proposals[p] = 1 if ones > n / 2 else 0 if zeros > n / 2 else None
        for p in alive:
            got_props = _sample([proposals[q] for q in alive], rng, sample_size)
            c1 = sum(1 for v in got_props if v == 1)
            c0 = sum(1 for v in got_props if v == 0)
            if c1 >= f + 1:
                if p not in decided:
                    decided[p] = 1
                x[p] = 1
            elif c0 >= f + 1:
                if p not in decided:
                    decided[p] = 0
                x[p] = 0
            elif c1 >= 1:
                x[p] = 1
            elif c0 >= 1:
                x[p] = 0
            else:
                x[p] = 1 if rng.chance(0.5) else 0
        if all(p in decided for p in alive):
            return BenOrResult(decisions=decided, rounds=round_no)
    return BenOrResult(decisions=decided, rounds=max_rounds)
