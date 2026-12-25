"""Batches of a rolling update (ROLLING_BATCHES, ROLLING_UPDATE)."""

from collections.abc import Collection, Sequence


def rolling_batches(hosts: Sequence[str], sizes: Sequence[int | str]) -> list[list[str]]:
    """Split hosts the way `serial` does: the last size repeats, and a share is rounded down."""
    batches: list[list[str]] = []
    start = 0
    while start < len(hosts):
        serial = sizes[min(len(batches), len(sizes) - 1)] if sizes else len(hosts)
        if isinstance(serial, str):
            serial = int(serial.removesuffix("%")) * len(hosts) // 100 or 1
        end = start + serial if serial > 0 else len(hosts)
        batches.append(list(hosts[start:end]))
        start = end
    return batches


def batch_stops(failed: int, size: int, max_fail_percentage: int) -> bool:
    """Tell whether more than the allowed share failed, or all of the batch."""
    return failed == size or failed * 100 > max_fail_percentage * size


def rolling_update(
    batches: Sequence[Sequence[str]], max_fail_percentage: int, bad: Collection[str]
) -> list[str]:
    """Return the hosts that were changed before the update ended or stopped."""
    updated: list[str] = []
    for batch in batches:
        updated.extend(batch)
        failed = sum(host in bad for host in batch)
        if batch_stops(failed, len(batch), max_fail_percentage):
            break
    return updated
