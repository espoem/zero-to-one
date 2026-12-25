"""Elections, copying of the log, and the point up to which writes are safe."""

from collections.abc import Collection
from dataclasses import dataclass, field


@dataclass
class Member:
    """One server. Its log holds the term of each write; index and term identify a write."""

    term: int = 0
    primary: bool = False
    log: list[int] = field(default_factory=list)

    @property
    def position(self) -> tuple[int, int]:
        """The larger position belongs to the newer log."""
        return (self.log[-1] if self.log else 0, len(self.log))

    def adopt_term(self, term: int) -> None:
        """A higher term ends the time of an old primary."""
        if term > self.term:
            self.term, self.primary = term, False


class ReplicaSet:
    """Several members that agree on one order of writes."""

    def __init__(self, size: int) -> None:
        self.members = [Member() for _ in range(size)]

    def elect(self, candidate: int, reachable: Collection[int]) -> bool:
        """The candidate asks the members that it can reach. It needs more than half of all votes."""
        asking = self.members[candidate]
        term = asking.term + 1
        voters = [
            voter
            for voter in map(self.members.__getitem__, reachable)
            if voter.term < term and voter.position <= asking.position
        ]
        # invariant: a member votes at most once in a term, because it remembers the term
        for member in [asking, *voters]:
            member.adopt_term(term)
        asking.primary = self._is_majority(len(voters) + 1)
        return asking.primary

    def write(self, index: int) -> bool:
        """The primary adds a write to its log. Another member refuses."""
        member = self.members[index]
        if member.primary:
            member.log.append(member.term)
        return member.primary

    def sync(self, index: int, source: int) -> int:
        """Copies the log of a member that is further. Returns the number of undone writes."""
        own, other = self.members[index], self.members[source]
        own.adopt_term(other.term)
        other.adopt_term(own.term)
        if own.primary or other.position <= own.position:
            return 0
        pairs = zip(own.log, other.log, strict=False)
        same = next((i for i, (a, b) in enumerate(pairs) if a != b), None)
        undone = 0 if same is None else len(own.log) - same
        own.log = other.log.copy()
        return undone

    def confirmed(self, index: int) -> int:
        """The number of writes that the primary may confirm: no later election can undo them."""
        primary = self.members[index]
        if not primary.primary:
            return 0
        # A write of an earlier term becomes safe together with the first write of the own term.
        followers = [member for member in self.members if member.term == primary.term]
        for count in range(len(primary.log), 0, -1):
            holders = [m for m in followers if m.log[count - 1 : count] == [primary.term]]
            if self._is_majority(len(holders)):
                return count
        return 0

    def _is_majority(self, count: int) -> bool:
        return count * 2 > len(self.members)
