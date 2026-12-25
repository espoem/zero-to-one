"""Who works and who waits when only some tasks may run at once."""

from dataclasses import dataclass, replace


@dataclass(frozen=True)
class Limiter:
    """Both lists are in the order of arrival."""

    limit: int
    active: tuple[int, ...] = ()
    waiting: tuple[int, ...] = ()

    def enter(self, task: int) -> Limiter:
        """A task asks for a place. It starts at once or goes to the end of the queue."""
        if len(self.active) < self.limit:
            return replace(self, active=(*self.active, task))
        return replace(self, waiting=(*self.waiting, task))

    def leave(self, task: int) -> Limiter:
        """A task is finished or gives up. A free place goes to the first in the queue."""
        active = tuple(other for other in self.active if other != task)
        waiting = tuple(other for other in self.waiting if other != task)
        free = self.limit - len(active)
        return replace(self, active=active + waiting[:free], waiting=waiting[free:])
