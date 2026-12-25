"""A new version for a replica set, one member after the other."""

from dataclasses import dataclass


@dataclass
class Server:
    """A member of the set."""

    version: int
    running: bool = True

    def supports(self, data_format: int) -> bool:
        """A version understands its own data format and the one before it."""
        return data_format in (self.version, self.version - 1)


class RollingUpgrade:
    """`format` is the data format of the whole set (featureCompatibilityVersion)."""

    def __init__(self, size: int, version: int) -> None:
        self.members = [Server(version) for _ in range(size)]
        self.format = version

    def stop(self, id_: int) -> bool:
        """Refuses if fewer than half of the members would remain."""
        others = sum(server.running for n, server in enumerate(self.members) if n != id_)
        possible = others * 2 > len(self.members)
        if possible:
            self.members[id_].running = False
        return possible

    def start(self, id_: int, version: int) -> bool:
        """Starts a stopped member with a version that understands the data format."""
        possible = not self.members[id_].running and Server(version).supports(self.format)
        if possible:
            self.members[id_] = Server(version)
        return possible

    def set_format(self, data_format: int) -> bool:
        """Every member must understand the new format, also one that is stopped now."""
        possible = all(server.supports(data_format) for server in self.members)
        if possible:
            self.format = data_format
        return possible
