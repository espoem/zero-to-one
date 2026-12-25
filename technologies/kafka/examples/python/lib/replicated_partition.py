from dataclasses import dataclass, field
from typing import Literal


@dataclass(frozen=True)
class LogEntry:
    value: str
    epoch: int


@dataclass
class _Replica:
    log: list[LogEntry] = field(default_factory=list)
    alive: bool = True


class ReplicatedPartition:
    """One partition with in-sync replicas (ISR), eligible leader replicas (ELR) and a high
    watermark. Every broker keeps its log when it crashes.
    """

    def __init__(self, replication_factor: int, min_isr: int) -> None:
        self.replicas: list[_Replica] = [_Replica() for _ in range(replication_factor)]
        self.leader: int | None = 0
        self.epoch: int = 0
        self.high_watermark: int = 0
        self.isr: list[int] = list(range(replication_factor))
        self.elr: list[int] = []
        # How far each follower has fetched from the current leader. Unknown after an election.
        self._fetched: dict[int, int] = {}
        self._min_isr: int = min(min_isr, replication_factor)

    def produce(self, value: str) -> Literal["appended", "not-enough-replicas", "no-leader"]:
        """A write with `acks=all`. It is confirmed once the high watermark has passed it."""
        leader = self.leader
        if leader is None:
            return "no-leader"
        if len(self.isr) < self._min_isr:
            return "not-enough-replicas"
        self.replicas[leader].log.append(LogEntry(value=value, epoch=self.epoch))
        self._advance_high_watermark()
        return "appended"

    def replicate(self, follower: int) -> None:
        """The follower drops records the leader does not have, then copies the next one."""
        replica = self.replicas[follower]
        leader = self.leader
        if leader is None or follower == leader or not replica.alive:
            return
        source = self.replicas[leader].log
        divergent = next(
            (
                index
                for index, entry in enumerate(replica.log)
                if index >= len(source)
                or entry.value != source[index].value
                or entry.epoch != source[index].epoch
            ),
            -1,
        )
        if divergent != -1:
            del replica.log[divergent:]
        if len(replica.log) < len(source):
            replica.log.append(source[len(replica.log)])
        self._fetched[follower] = len(replica.log)
        if len(replica.log) == len(source) and follower not in self.isr:
            self._set_isr([*self.isr, follower])
        self._advance_high_watermark()

    def drop_lagging(self, follower: int) -> None:
        """The leader removes a follower that is too slow."""
        if self.leader is None or follower == self.leader or follower not in self.isr:
            return
        self._set_isr([member for member in self.isr if member != follower])
        self._advance_high_watermark()

    def crash(self, id: int) -> None:
        self.replicas[id].alive = False
        self._set_isr([member for member in self.isr if member != id])
        if self.leader == id:
            self._elect()
        else:
            self._advance_high_watermark()

    def restart(self, id: int) -> None:
        self.replicas[id].alive = True
        if self.leader is None:
            self._elect()

    def _set_isr(self, next_isr: list[int]) -> None:
        removed = [member for member in self.isr if member not in next_isr]
        self.isr = next_isr
        # Below the minimum nothing more is committed, so whoever leaves now still has everything.
        self.elr = (
            []
            if len(next_isr) >= self._min_isr
            else [
                member for member in dict.fromkeys([*self.elr, *removed]) if member not in next_isr
            ]
        )

    def _elect(self) -> None:
        leader = next(
            (member for member in self.isr if self.replicas[member].alive),
            None,
        )
        if leader is None:
            leader = next(
                (member for member in self.elr if self.replicas[member].alive),
                None,
            )
        self.leader = leader
        if leader is None:
            return
        self.epoch += 1
        self._fetched.clear()
        if leader not in self.isr:
            self._set_isr([*self.isr, leader])
        self._advance_high_watermark()

    def _advance_high_watermark(self) -> None:
        leader = self.leader
        if leader is None or len(self.isr) < self._min_isr:
            return
        ends = [
            len(self.replicas[member].log) if member == leader else self._fetched.get(member, 0)
            for member in self.isr
        ]
        self.high_watermark = max(self.high_watermark, min(ends))
