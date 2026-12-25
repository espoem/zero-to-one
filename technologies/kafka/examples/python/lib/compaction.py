from collections.abc import Sequence
from dataclasses import dataclass, replace


@dataclass(frozen=True)
class KeyedRecord:
    offset: int
    key: str
    value: str | None
    delete_horizon: int | None = None


@dataclass(frozen=True)
class CleaningOptions:
    active_base_offset: int
    now: int
    delete_retention_ms: int


def compact_log(records: Sequence[KeyedRecord], options: CleaningOptions) -> list[KeyedRecord]:
    latest: dict[str, int] = {}
    for record in records:
        if record.offset < options.active_base_offset:
            latest[record.key] = record.offset

    kept: list[KeyedRecord] = []
    for record in records:
        if record.offset >= options.active_base_offset:
            kept.append(record)
        elif latest.get(record.key) != record.offset:
            continue
        elif record.value is not None:
            kept.append(record)
        elif record.delete_horizon is None:
            kept.append(
                replace(
                    record,
                    delete_horizon=options.now + options.delete_retention_ms,
                )
            )
        elif options.now < record.delete_horizon:
            kept.append(record)
    return kept
