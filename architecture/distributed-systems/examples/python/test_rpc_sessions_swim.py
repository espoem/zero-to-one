"""Tests for Module 02 algorithm markers: AT_MOST_ONCE_WATERMARK and HEARTBEAT_DETECTOR."""

from __future__ import annotations

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.rpc_sessions_swim import (
    CounterServer,
    HeartbeatResult,
    Net,
    Req,
    heartbeat_run,
    run_rpc,
)


def test_counter_server_modes_direct_behavior() -> None:
    none_server = CounterServer("none")
    assert none_server.handle(Req(1, 1, 0)).value == 1
    assert none_server.handle(Req(1, 1, 0)).value == 2
    assert none_server.executions == 2

    dedupe = CounterServer("dedupe")
    assert dedupe.handle(Req(1, 1, 0)).value == 1
    assert dedupe.handle(Req(1, 1, 1)).value == 1
    assert dedupe.executions == 1
    assert dedupe.table_size() == 1

    # Naive GC deletes the cached entry; a delayed duplicate re-executes.
    naive = CounterServer("dedupe-gc-naive")
    assert naive.handle(Req(1, 1, 0)).value == 1
    assert naive.handle(Req(1, 2, 1)).value == 2
    assert naive.handle(Req(1, 1, 1)).value == 3
    assert naive.executions == 3

    # Watermark GC rejects that same delayed duplicate as STALE.
    watermark = CounterServer("dedupe-gc-watermark")
    assert watermark.handle(Req(1, 1, 0)).value == 1
    assert watermark.handle(Req(1, 2, 1)).value == 2
    assert watermark.handle(Req(1, 1, 1)).value == "STALE"
    assert watermark.executions == 2
    assert watermark.table_size() == 1


def test_counter_server_watermark_edge_cases() -> None:
    # A request whose own seq is already acknowledged by ack is GC'd immediately,
    # then its retry turns STALE.
    s = CounterServer("dedupe-gc-watermark")
    assert s.handle(Req(1, 5, 10)).value == 1
    assert s.table_size() == 0
    assert s.handle(Req(1, 5, 10)).value == "STALE"
    assert s.executions == 1

    # Watermarks are per client.
    assert s.handle(Req(2, 1, 0)).value == 2
    assert s.handle(Req(4, 6, 5)).value == 3
    assert s.handle(Req(2, 1, 0)).value == 2
    assert s.handle(Req(1, 5, 10)).value == "STALE"
    assert s.executions == 3

    # Cached lookup wins before the STALE branch when entry still exists.
    s2 = CounterServer("dedupe-gc-watermark")
    assert s2.handle(Req(3, 4, 0)).value == 1
    assert s2.handle(Req(3, 4, 0)).value == 1
    assert s2.table_size() == 1


def test_run_rpc_watermark_exact_once_under_loss_and_duplication() -> None:
    net = Net(loss=0.2, dup=0.5, max_delay=30)
    for seed in range(1, 31):
        r = run_rpc("dedupe-gc-watermark", 20, net, seed)
        assert r.completed == 20, f"seed {seed}"
        assert r.server.executions == 20, f"seed {seed}"
        assert r.server.counter == 20
        assert r.server.table_size() <= 2


def test_run_rpc_negative_naive_gc_can_double_execute() -> None:
    net = Net(loss=0.2, dup=0.5, max_delay=30)
    violations = 0
    for seed in range(1, 61):
        r = run_rpc("dedupe-gc-naive", 20, net, seed)
        if r.server.executions > 20:
            violations += 1
    assert violations > 0


@given(
    requests=st.lists(
        st.tuples(st.integers(1, 3), st.integers(1, 12), st.integers(0, 15)),
        max_size=30,
    )
)
@settings(max_examples=100, deadline=None)
def test_counter_server_watermark_property_matches_model(
    requests: list[tuple[int, int, int]],
) -> None:
    server = CounterServer("dedupe-gc-watermark")
    done: dict[tuple[int, int], int] = {}
    watermark: dict[int, int] = {}
    counter = 0
    for client, seq, ack in requests:
        key = (client, seq)
        if key in done:
            expected: int | str = done[key]
        elif seq <= watermark.get(client, 0):
            expected = "STALE"
        else:
            counter += 1
            expected = counter
            done[key] = counter
            for s in range(watermark.get(client, 0) + 1, ack + 1):
                done.pop((client, s), None)
            watermark[client] = max(watermark.get(client, 0), ack)
        reply = server.handle(Req(client=client, seq=seq, ack=ack))
        assert reply.seq == seq
        assert reply.value == expected
    assert server.counter == counter
    assert server.executions == counter
    assert server.table_size() == len(done)
    for client, seq in done:
        assert seq > watermark.get(client, 0)


@given(
    seed=st.integers(1, 10_000),
    ops=st.integers(1, 12),
    loss=st.floats(0.0, 0.4),
    dup=st.floats(0.0, 0.5),
    max_delay=st.integers(1, 6),
)
@settings(max_examples=30, deadline=None)
def test_run_rpc_watermark_property(
    seed: int, ops: int, loss: float, dup: float, max_delay: int
) -> None:
    r = run_rpc("dedupe-gc-watermark", ops, Net(loss, dup, max_delay), seed)
    assert r.completed == ops
    assert r.server.executions == ops
    assert r.server.counter == ops
    assert r.server.table_size() <= 2


def test_heartbeat_adaptive_zero_false_suspicions_and_fixed_flaps() -> None:
    for seed in range(1, 101):
        r = heartbeat_run(
            seed=seed,
            adaptive=True,
            crash_at=None,
            gst=2000,
            delta=20,
            horizon=6000,
        )
        assert r.false_suspicions_after == 0, f"seed {seed}"
        assert r.timeout >= 15
    flapping = 0
    for seed in range(1, 101):
        r = heartbeat_run(
            seed=seed,
            adaptive=False,
            crash_at=None,
            gst=2000,
            delta=20,
            horizon=6000,
        )
        if r.false_suspicions_after > 0:
            flapping += 1
    assert flapping > 90


def test_heartbeat_strong_completeness_for_crashed_sender() -> None:
    for seed in range(1, 51):
        r = heartbeat_run(
            seed=seed,
            adaptive=True,
            crash_at=3000,
            gst=2000,
            delta=20,
            horizon=6000,
        )
        assert r.final_suspected_when_crashed is True
        assert r.false_suspicions_after == 0


def test_heartbeat_edges() -> None:
    r = heartbeat_run(seed=1, adaptive=True, crash_at=None, gst=0, delta=1, horizon=0)
    assert isinstance(r, HeartbeatResult)
    assert r.false_suspicions_after == 0
    assert r.timeout == 15
    assert r.final_suspected_when_crashed is False

    crashed_at_zero = heartbeat_run(seed=1, adaptive=True, crash_at=0, gst=0, delta=1, horizon=100)
    assert crashed_at_zero.final_suspected_when_crashed is True


@given(
    seed=st.integers(1, 10_000),
    gst=st.integers(1000, 2500),
    delta=st.integers(2, 20),
)
@settings(max_examples=50, deadline=None)
def test_heartbeat_adaptive_property_eventual_accuracy(seed: int, gst: int, delta: int) -> None:
    horizon = gst + 4000
    r = heartbeat_run(
        seed=seed,
        adaptive=True,
        crash_at=None,
        gst=gst,
        delta=delta,
        horizon=horizon,
    )
    assert r.false_suspicions_after == 0
    assert r.timeout >= 15


@given(
    seed=st.integers(1, 10_000),
    gst=st.integers(500, 2500),
    delta=st.integers(2, 20),
)
@settings(max_examples=40, deadline=None)
def test_heartbeat_adaptive_property_completeness(seed: int, gst: int, delta: int) -> None:
    crash_at = gst + 500
    r = heartbeat_run(
        seed=seed,
        adaptive=True,
        crash_at=crash_at,
        gst=gst,
        delta=delta,
        horizon=gst + 4000,
    )
    assert r.final_suspected_when_crashed is True
    assert r.false_suspicions_after == 0
