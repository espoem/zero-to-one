from collections.abc import Mapping, Sequence

type Assignment = Mapping[str, Sequence[int]]


def range_assign(members: Sequence[str], partitions: int) -> dict[str, list[int]]:
    ordered = sorted(members)
    share, remainder = divmod(partitions, len(ordered))
    next_partition = 0
    result: dict[str, list[int]] = {}
    for index, member in enumerate(ordered):
        count = share + (1 if index < remainder else 0)
        result[member] = list(range(next_partition, next_partition + count))
        next_partition += count
    return result


def sticky_assign(
    previous: Assignment,
    members: Sequence[str],
    partitions: int,
) -> dict[str, list[int]]:
    # Members that already own the most partitions get the larger shares, so fewer partitions move.
    by_owned = sorted(members, key=lambda member: (-len(previous.get(member, ())), member))
    share, remainder = divmod(partitions, len(members))

    def quota(index: int) -> int:
        return share + (1 if index < remainder else 0)

    result: dict[str, list[int]] = {
        member: list(previous.get(member, ())[: quota(index)])
        for index, member in enumerate(by_owned)
    }
    kept = {partition for owned in result.values() for partition in owned}
    free = [partition for partition in range(partitions) if partition not in kept]
    cursor = 0
    for index, member in enumerate(by_owned):
        owned = result[member]
        needed = quota(index) - len(owned)
        owned.extend(free[cursor : cursor + needed])
        cursor += needed
    return result
