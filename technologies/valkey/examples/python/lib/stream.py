from dataclasses import dataclass, field


@dataclass(frozen=True, slots=True)
class Delivery:
    id: int
    value: str
    attempt: int
    """1 for the first delivery. A high number points to an entry that nobody can handle."""


@dataclass(frozen=True, slots=True)
class _Pending:
    consumer: str
    delivered_at: int
    attempt: int


@dataclass(slots=True)
class _Group:
    """Entries after `last` have not been delivered to the group."""

    last: int = 0
    pending: dict[int, _Pending] = field(default_factory=dict)

    def needs(self, entry: int) -> bool:
        return entry > self.last or entry in self.pending


class Stream:
    """A log with consumer groups. Each group handles every entry on its own."""

    def __init__(self) -> None:
        self._entries: dict[int, str] = {}
        self._groups: dict[str, _Group] = {}
        self._last_id = 0

    def __contains__(self, entry: int) -> bool:
        return entry in self._entries

    def add(self, value: str) -> int:
        self._last_id += 1
        self._entries[self._last_id] = value
        return self._last_id

    def create_group(self, name: str) -> None:
        self._groups[name] = _Group()

    def read_new(self, name: str, consumer: str, now: int, count: int) -> list[Delivery]:
        """Delivers entries that no consumer of the group has seen, and notes who has them."""
        group = self._groups[name]
        found = [entry for entry in self._entries if entry > group.last][:count]
        if found:
            group.last = found[-1]
        return [self._deliver(group, entry, _Pending(consumer, now, 1)) for entry in found]

    def claim(
        self, name: str, consumer: str, now: int, min_idle: int, count: int
    ) -> list[Delivery]:
        """Takes over entries that their consumer has held for too long."""
        group = self._groups[name]
        claimed: list[Delivery] = []
        for entry, pending in list(group.pending.items()):
            if len(claimed) == count:
                break
            if now - pending.delivered_at < min_idle:
                continue
            if entry not in self._entries:
                # The entry was trimmed away. Nobody can handle it any more.
                del group.pending[entry]
                continue
            following = _Pending(consumer, now, pending.attempt + 1)
            claimed.append(self._deliver(group, entry, following))
        return claimed

    def acknowledge(self, name: str, entry: int) -> bool:
        """Returns False if the entry was not pending, for example after a second confirmation."""
        return self._groups[name].pending.pop(entry, None) is not None

    def acknowledge_and_delete(self, name: str, entry: int) -> bool:
        """Confirms, and deletes the entry as soon as no group needs it."""
        if not self.acknowledge(name, entry) or self.is_needed(entry):
            return False
        return self._entries.pop(entry, None) is not None

    def trim(self, length: int) -> None:
        """Keeps only the newest entries, also if somebody still works on the others."""
        surplus = max(0, len(self._entries) - length)
        for entry in list(self._entries)[:surplus]:
            del self._entries[entry]

    def is_needed(self, entry: int) -> bool:
        """True if some group has not seen the entry or has not confirmed it."""
        return any(group.needs(entry) for group in self._groups.values())

    def is_needed_by(self, name: str, entry: int) -> bool:
        return self._groups[name].needs(entry)

    def _deliver(self, group: _Group, entry: int, pending: _Pending) -> Delivery:
        group.pending[entry] = pending
        return Delivery(entry, self._entries[entry], pending.attempt)
