"""The order in which a container creates objects that need each other."""

from collections.abc import Mapping, Sequence


def creation_order(dependencies: Mapping[str, Sequence[str]]) -> list[str]:
    """Return the classes so that each one comes after everything that it needs."""
    created: dict[str, None] = {}
    path: list[str] = []

    def create(name: str) -> None:
        if name in created:
            return
        if name in path:
            raise ValueError("circular: " + " -> ".join([*path[path.index(name) :], name]))
        if name not in dependencies:
            raise ValueError("unknown: " + " -> ".join([*path, name]))
        path.append(name)
        for need in dependencies[name]:
            create(need)
        path.pop()
        created[name] = None

    for name in dependencies:
        create(name)
    return list(created)
