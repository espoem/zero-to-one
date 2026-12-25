"""The rules of the shelf. This file does not import FastAPI."""

from dataclasses import dataclass, field


class ShelfIsFull(Exception):
    pass


@dataclass
class Shelf:
    limit: int
    titles: list[str] = field(default_factory=list)

    def add(self, title: str) -> int:
        if len(self.titles) >= self.limit:
            raise ShelfIsFull
        self.titles.append(title)
        return len(self.titles)
