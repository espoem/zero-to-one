from dataclasses import dataclass, field
from typing import Literal

_MAX_SEQUENCE = 0x7FFFFFFF
_SEQUENCE_MODULUS = _MAX_SEQUENCE + 1


@dataclass(frozen=True)
class ProduceBatch:
    producer_id: int
    epoch: int
    base_sequence: int
    count: int


@dataclass(frozen=True)
class AppendResult:
    kind: Literal[
        "appended",
        "duplicate",
        "out-of-order-sequence",
        "invalid-producer-epoch",
    ]
    base_offset: int | None = None


@dataclass(frozen=True)
class AppendedRecord:
    producer_id: int
    epoch: int
    sequence: int


@dataclass(frozen=True)
class _BatchMetadata:
    first_sequence: int
    last_sequence: int
    base_offset: int


@dataclass
class _ProducerState:
    epoch: int
    batches: list[_BatchMetadata] = field(default_factory=list)


class IdempotentPartition:
    def __init__(self, retained_batches: int = 5) -> None:
        self.log: list[AppendedRecord] = []
        self._producers: dict[int, _ProducerState] = {}
        self._retained_batches = retained_batches

    def append(self, batch: ProduceBatch) -> AppendResult:
        state = self._producers.get(batch.producer_id)
        last_sequence = (batch.base_sequence + batch.count - 1) % _SEQUENCE_MODULUS

        if state is not None:
            if batch.epoch < state.epoch:
                return AppendResult(kind="invalid-producer-epoch")
            if batch.epoch > state.epoch:
                if batch.base_sequence != 0:
                    return AppendResult(kind="out-of-order-sequence")
            else:
                duplicate = next(
                    (
                        retained
                        for retained in state.batches
                        if retained.first_sequence == batch.base_sequence
                        and retained.last_sequence == last_sequence
                    ),
                    None,
                )
                if duplicate is not None:
                    return AppendResult(kind="duplicate", base_offset=duplicate.base_offset)
                previous = state.batches[-1].last_sequence
                expected = 0 if previous == _MAX_SEQUENCE else previous + 1
                if batch.base_sequence != expected:
                    return AppendResult(kind="out-of-order-sequence")

        base_offset = len(self.log)
        for index in range(batch.count):
            self.log.append(
                AppendedRecord(
                    producer_id=batch.producer_id,
                    epoch=batch.epoch,
                    sequence=(batch.base_sequence + index) % _SEQUENCE_MODULUS,
                )
            )
        retained = state.batches if state is not None and state.epoch == batch.epoch else []
        batches = [
            *retained,
            _BatchMetadata(
                first_sequence=batch.base_sequence,
                last_sequence=last_sequence,
                base_offset=base_offset,
            ),
        ]
        if len(batches) > self._retained_batches:
            del batches[: len(batches) - self._retained_batches]
        self._producers[batch.producer_id] = _ProducerState(epoch=batch.epoch, batches=batches)
        return AppendResult(kind="appended", base_offset=base_offset)
