"""Tests for Module 12 algorithm marker: DST_EVENT_LOOP."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.dst import DeterministicNetworkSim, DeterministicRNG
from lib.prng import Prng


def test_dst_identical_seed_reproduces_exact_trace() -> None:
    seed = 0xDEADBEEF

    def run() -> list[str]:
        sim = DeterministicNetworkSim(seed, 0.3)
        for i in range(20):
            sim.send("nodeA", "nodeB", f"msg_{i}")
        sim.run_until_empty()
        return sim.delivered_trace

    trace1 = run()
    trace2 = run()
    assert trace1 == trace2
    assert len(trace1) > 0

    # Exact cross-language regression values from the TypeScript baseline.
    sim = DeterministicNetworkSim(seed, 0.3)
    for i in range(5):
        sim.send("a", "b", f"m{i}")
    sim.run_until_empty()
    assert sim.delivered_trace == ["[43ms] a->b: m3", "[49ms] a->b: m0"]


def test_dst_different_seeds_produce_different_traces() -> None:
    sim_a = DeterministicNetworkSim(12345, 0.4)
    sim_b = DeterministicNetworkSim(67890, 0.4)
    for i in range(15):
        sim_a.send("client", "server", f"packet_{i}")
        sim_b.send("client", "server", f"packet_{i}")
    sim_a.run_until_empty()
    sim_b.run_until_empty()
    assert sim_a.delivered_trace != sim_b.delivered_trace


def test_dst_edges_and_drop_controls() -> None:
    # Empty queue step returns false and leaves trace untouched.
    empty = DeterministicNetworkSim(1, 0.2)
    assert empty.step() is False
    assert empty.delivered_trace == []

    # drop_probability = 1 drops every packet, regardless of seed.
    always_drop = DeterministicNetworkSim(7, 1.0)
    for i in range(10):
        always_drop.send("x", "y", f"p{i}")
    assert always_drop.step() is False
    assert always_drop.delivered_trace == []

    # drop_probability = 0 delivers every packet with delay in [1, 50].
    never_drop = DeterministicNetworkSim(7, 0.0)
    for i in range(10):
        never_drop.send("x", "y", f"p{i}")
    never_drop.run_until_empty()
    assert len(never_drop.delivered_trace) == 10
    seen_payloads = set()
    times: list[int] = []
    for line in never_drop.delivered_trace:
        assert line.startswith("[") and "x->y: p" in line
        time_part = line[1 : line.index("ms]")]
        times.append(int(time_part))
        assert 1 <= int(time_part) <= 50
        seen_payloads.add(line.split(": ")[1])
    assert seen_payloads == {f"p{i}" for i in range(10)}
    assert times == sorted(times)

    # Sending after stepping bases delays on the advanced current time.
    stepped = DeterministicNetworkSim(5, 0.0)
    stepped.send("a", "b", "first")
    assert stepped.step() is True
    first_time = int(stepped.delivered_trace[0][1 : stepped.delivered_trace[0].index("ms]")])
    stepped.send("a", "b", "second")
    assert stepped.step() is True
    second_time = int(stepped.delivered_trace[1][1 : stepped.delivered_trace[1].index("ms]")])
    assert second_time >= first_time + 1


def test_rng_exact_baseline_sequence() -> None:
    rng = DeterministicRNG(42)
    expected = [
        0.2523451747838408,
        0.08812504541128874,
        0.5772811982315034,
        0.22255426598712802,
        0.37566019711084664,
    ]
    assert [rng.next() for _ in range(5)] == expected

    prng = Prng(42)
    expected_prng = [
        0.6011037519201636,
        0.44829055899754167,
        0.8524657934904099,
        0.6697340414393693,
        0.17481389874592423,
    ]
    assert [prng.next() for _ in range(5)] == expected_prng


def test_rng_edges_and_reseeding() -> None:
    rng1 = DeterministicRNG(0)
    rng2 = DeterministicRNG(0)
    assert [rng1.next() for _ in range(10)] == [rng2.next() for _ in range(10)]
    rng = DeterministicRNG(123)
    for _ in range(50):
        value = rng.next()
        assert 0.0 <= value < 1.0
        assert 5 <= rng.next_int(5, 7) <= 7
    assert rng.next_int(3, 3) == 3
    assert rng.next_int(-2, 2) in {-2, -1, 0, 1, 2}


@given(
    seed=st.integers(0, 2**32 - 1),
    drop=st.floats(0.0, 1.0),
    actions=st.lists(
        st.tuples(
            st.booleans(),
            st.text(max_size=4),
            st.text(max_size=4),
            st.text(max_size=5),
        ),
        max_size=25,
    ),
)
@settings(max_examples=80, deadline=None)
def test_dst_property_replayable_and_monotonic(
    seed: int,
    drop: float,
    actions: list[tuple[bool, str, str, str]],
) -> None:
    def run() -> list[str]:
        sim = DeterministicNetworkSim(seed, drop)
        for is_step, first, second, payload in actions:
            if is_step:
                sim.step()
            else:
                sim.send(first, second, payload)
        sim.run_until_empty()
        return sim.delivered_trace

    trace1 = run()
    trace2 = run()
    assert trace1 == trace2
    times = [int(line[1 : line.index("ms]")]) for line in trace1]
    assert times == sorted(times)


@given(seed=st.integers(0, 2**32 - 1))
@settings(max_examples=80, deadline=None)
def test_rng_property_deterministic_lcg(seed: int) -> None:
    rng_a = DeterministicRNG(seed)
    rng_b = DeterministicRNG(seed)
    state = seed & 0xFFFFFFFF
    for _ in range(15):
        state = (1664525 * state + 1013904223) & 0xFFFFFFFF
        expected = state / 4294967296.0
        assert rng_a.next() == expected
        assert rng_b.next() == expected
