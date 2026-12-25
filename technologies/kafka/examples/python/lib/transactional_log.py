from dataclasses import dataclass
from typing import Literal


@dataclass(frozen=True)
class TransactionalEntry:
    kind: Literal["data", "commit", "abort"]
    producer: int | None
    value: str | None = None


@dataclass(frozen=True)
class ReadResult:
    values: list[str]
    # Where the next read starts.
    position: int


class TransactionalLog:
    """One partition that holds plain and transactional records. Producer epochs fence old
    instances.
    """

    def __init__(self) -> None:
        self.entries: list[TransactionalEntry] = []
        self._epochs: dict[int, int] = {}
        # First offset of the open transaction of each producer.
        self._open: dict[int, int] = {}

    def init(self, producer: int) -> int:
        """Starts a producer instance: ends the transaction its predecessor left open and fences it."""
        epoch = self._epochs.get(producer, -1) + 1
        self._epochs[producer] = epoch
        if producer in self._open:
            self.end(producer, epoch, "abort")
        return epoch

    def append(self, value: str) -> None:
        self.entries.append(TransactionalEntry(kind="data", producer=None, value=value))

    def append_in_transaction(self, producer: int, epoch: int, value: str) -> None:
        self._check_epoch(producer, epoch)
        if producer not in self._open:
            self._open[producer] = len(self.entries)
        self.entries.append(TransactionalEntry(kind="data", producer=producer, value=value))

    def end(self, producer: int, epoch: int, result: Literal["commit", "abort"]) -> None:
        """Writes the marker that decides the fate of all records of the open transaction."""
        self._check_epoch(producer, epoch)
        if self._open.pop(producer, None) is None:
            raise ValueError("no open transaction")
        self.entries.append(TransactionalEntry(kind=result, producer=producer))

    @property
    def last_stable_offset(self) -> int:
        """Every transaction with a record below this offset has ended."""
        return min([len(self.entries), *self._open.values()])

    def read_uncommitted(self, from_offset: int) -> ReadResult:
        values = [
            entry.value
            for entry in self.entries[from_offset:]
            if entry.kind == "data" and entry.value is not None
        ]
        return ReadResult(values=values, position=len(self.entries))

    def read_committed(self, from_offset: int) -> ReadResult:
        end = self.last_stable_offset
        values: list[str] = []
        for offset in range(from_offset, end):
            entry = self.entries[offset]
            if entry.kind != "data":
                continue
            if entry.producer is None or self._outcome(entry.producer, offset) == "commit":
                assert entry.value is not None
                values.append(entry.value)
        return ReadResult(values=values, position=max(from_offset, end))

    def _outcome(self, producer: int, offset: int) -> Literal["commit", "abort", "open"]:
        """The next marker of the same producer decides. Kafka keeps an index of aborted transactions."""
        for entry in self.entries[offset + 1 :]:
            if entry.producer == producer and entry.kind != "data":
                return entry.kind
        return "open"

    def _check_epoch(self, producer: int, epoch: int) -> None:
        if self._epochs.get(producer) != epoch:
            raise ValueError(f"producer {producer} is fenced")
