from dataclasses import dataclass, field


@dataclass(slots=True)
class _Migration:
    to: int
    copy: list[str]
    changes: list[str] = field(default_factory=list)


class SlotServers:
    """The servers of a cluster.

    Each slot belongs to one of them, and only this one accepts writes.
    """

    def __init__(self) -> None:
        self._owners: dict[int, int] = {}
        # The writes that a server has, by server and slot.
        self._stored: dict[tuple[int, int], list[str]] = {}
        self._migrations: dict[int, _Migration] = {}

    def assign(self, slot: int, server: int) -> None:
        self._owners[slot] = server

    def owner_of(self, slot: int) -> int:
        return self._owners[slot]

    def data_of(self, slot: int) -> list[str]:
        return self._stored.setdefault((self._owners[slot], slot), [])

    def write(self, server: int, slot: int, value: str) -> int | None:
        """Returns None if the write is done, otherwise the server that has the slot."""
        owner = self._owners[slot]
        if server != owner:
            return owner
        self.data_of(slot).append(value)
        if migration := self._migrations.get(slot):
            migration.changes.append(value)
        return None

    def start_migration(self, slot: int, to: int) -> None:
        """Copies the slot in the background. The old owner goes on serving it."""
        if to != self._owners[slot]:
            self._migrations[slot] = _Migration(to, self.data_of(slot).copy())

    def finish_migration(self, slot: int) -> None:
        """Sends the changes since the copy and hands the slot over in one step."""
        migration = self._migrations.pop(slot, None)
        if migration is None:
            return
        del self._stored[self._owners[slot], slot]
        self._stored[migration.to, slot] = migration.copy + migration.changes
        self._owners[slot] = migration.to

    def cancel_migration(self, slot: int) -> None:
        """The old owner still has everything, so nothing has to be repaired."""
        self._migrations.pop(slot, None)


class ClusterClient:
    """Remembers which server has which slot, and learns from the answer MOVED."""

    def __init__(self, servers: SlotServers, first_server: int) -> None:
        self.redirections = 0
        self._servers = servers
        self._first_server = first_server
        self._known: dict[int, int] = {}

    def write(self, slot: int, value: str) -> None:
        server = self._known.get(slot, self._first_server)
        while (owner := self._servers.write(server, slot, value)) is not None:
            self.redirections += 1
            self._known[slot] = server = owner
