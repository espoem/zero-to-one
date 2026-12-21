"""Module 02: at-most-once RPC sessions and heartbeat failure detection.

Port of the ``CounterServer``/``runRpc`` and ``heartbeatRun`` parts of
``examples/lib/rpc-sessions-swim.ts`` for the distributed-systems track.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from lib.prng import Prng

Mode = Literal["none", "dedupe", "dedupe-gc-naive", "dedupe-gc-watermark"]


@dataclass(frozen=True)
class Req:
    client: int
    seq: int
    ack: int  # client has received replies for every seq <= ack


@dataclass(frozen=True)
class Reply:
    seq: int
    value: int | Literal["STALE"]


class CounterServer:
    """Counter RPC server with optional dedupe table and GC watermark."""

    def __init__(self, mode: Mode) -> None:
        self.counter = 0
        self.executions = 0
        self._done: dict[str, int] = {}
        self._watermark: dict[int, int] = {}
        self._mode = mode

    def handle(self, r: Req) -> Reply:
        if self._mode == "none":
            return Reply(seq=r.seq, value=self._execute())
        key = f"{r.client}:{r.seq}"
        cached = self._done.get(key)
        if cached is not None:
            return Reply(seq=r.seq, value=cached)
        if self._mode == "dedupe-gc-watermark" and r.seq <= self._watermark.get(r.client, 0):
            return Reply(seq=r.seq, value="STALE")  # already acknowledged: never re-execute
        value = self._execute()
        self._done[key] = value
        if self._mode in ("dedupe-gc-naive", "dedupe-gc-watermark"):
            for s in range(self._watermark.get(r.client, 0) + 1, r.ack + 1):
                self._done.pop(f"{r.client}:{s}", None)
            self._watermark[r.client] = max(self._watermark.get(r.client, 0), r.ack)
        return Reply(seq=r.seq, value=value)

    def table_size(self) -> int:
        return len(self._done)

    def _execute(self) -> int:
        self.executions += 1
        self.counter += 1
        return self.counter


@dataclass(frozen=True)
class Net:
    loss: float
    dup: float
    max_delay: int


@dataclass
class RpcRunResult:
    server: CounterServer
    sent: int
    completed: int


@dataclass
class _Event:
    at: int
    kind: Literal["req", "reply"]
    req: Req | None = None
    reply: Reply | None = None


def run_rpc(mode: Mode, ops: int, net: Net, seed: int) -> RpcRunResult:
    """Run one sequential client issuing ``ops`` increments over a lossy net."""
    rng = Prng(seed)
    server = CounterServer(mode)
    queue: list[_Event] = []

    def send(
        now: int, kind: Literal["req", "reply"], req: Req | None = None, reply: Reply | None = None
    ) -> None:
        copies = 1 + (1 if rng.chance(net.dup) else 0)
        for _ in range(copies):
            if rng.chance(net.loss):
                continue
            at = now + rng.int(1, net.max_delay)
            queue.append(_Event(at=at, kind=kind, req=req, reply=reply))

    now = 0
    seq = 1
    completed = 0
    sent = 0
    deadline = 0
    timeout = net.max_delay * 2 + 1

    def transmit() -> None:
        nonlocal sent, deadline
        sent += 1
        send(now, "req", req=Req(client=1, seq=seq, ack=seq - 1))
        deadline = now + timeout

    transmit()
    while now < 1_000_000:
        now += 1
        queue.sort(key=lambda ev: ev.at)
        while queue and queue[0].at <= now:
            ev = queue.pop(0)
            if ev.kind == "req" and ev.req is not None:
                send(now, "reply", reply=server.handle(ev.req))
            elif ev.reply is not None and ev.reply.seq == seq and completed < ops:
                completed += 1
                seq += 1
                if completed < ops:
                    transmit()
        if completed < ops and now >= deadline:
            transmit()
        if completed >= ops and not queue:
            break
    return RpcRunResult(server=server, sent=sent, completed=completed)


@dataclass(frozen=True)
class HeartbeatResult:
    false_suspicions_after: int
    final_suspected_when_crashed: bool
    timeout: int


def heartbeat_run(
    seed: int,
    adaptive: bool,
    crash_at: int | None,
    gst: int,
    delta: int,
    horizon: int,
) -> HeartbeatResult:
    """Heartbeat failure detector over partial synchrony (GST at ``gst``)."""
    rng = Prng(seed)
    period = 10
    timeout = 15
    last_arrival = 0
    suspected = False
    arrivals: list[int] = []
    send_at = period
    while send_at <= horizon:
        if crash_at is not None and send_at >= crash_at:
            break
        delay = rng.int(1, 400) if send_at < gst else rng.int(1, delta)
        arrivals.append(send_at + delay)
        send_at += period
    arrivals.sort()
    ai = 0
    false_after = 0
    for now in range(1, horizon + 1):
        while ai < len(arrivals) and arrivals[ai] <= now:
            last_arrival = arrivals[ai]
            ai += 1
            if suspected:
                suspected = False
                if adaptive:
                    timeout += 10  # false suspicion: be more patient
        now_suspect = now - last_arrival > timeout
        crashed = crash_at is not None and now >= crash_at
        if now_suspect and not suspected and not crashed and now > gst + 500:
            false_after += 1
        suspected = now_suspect
    return HeartbeatResult(
        false_suspicions_after=false_after,
        final_suspected_when_crashed=suspected,
        timeout=timeout,
    )
