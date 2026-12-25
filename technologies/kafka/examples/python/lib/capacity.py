import math
from dataclasses import dataclass
from typing import Literal

Limiter = Literal["network in", "network out", "disk writes", "disk space", "replicas"]


@dataclass(frozen=True, slots=True)
class Workload:
    # After compression. Network and disk writes must stand the peak.
    peak_mbps: float
    # The disk fills at the average speed.
    average_mbps: float
    # How many groups read every record.
    readers: int
    replication_factor: int
    retention_hours: float
    # With tiered storage only this part of the retention time stays on local disks.
    local_retention_hours: float | None = None


@dataclass(frozen=True, slots=True)
class BrokerSize:
    network_mbps: float
    disk_mbps: float
    disk_gb: float
    # The share of each resource that the planned load may use, for example 0.6.
    usable: float


@dataclass(frozen=True, slots=True)
class CapacityPlan:
    brokers: int
    limited_by: Limiter
    local_gb: float
    remote_gb: float


def plan_capacity(load: Workload, broker: BrokerSize) -> CapacityPlan:
    """Counts the brokers for a load that is spread evenly. One more broker covers a failure."""
    readers = load.readers
    replication_factor = load.replication_factor
    retention_hours = load.retention_hours
    local_hours = min(
        retention_hours if load.local_retention_hours is None else load.local_retention_hours,
        retention_hours,
    )
    tiered = local_hours < retention_hours

    def gigabytes(hours: float) -> float:
        return (load.average_mbps * 3600 * hours) / 1000

    local_gb = gigabytes(local_hours) * replication_factor
    written = load.peak_mbps * replication_factor
    # The leader sends every record to its followers, to each reader and to remote storage.
    sent = load.peak_mbps * (replication_factor - 1 + readers + (1 if tiered else 0))

    needs: list[tuple[Limiter, float]] = [
        ("network in", written / broker.network_mbps),
        ("network out", sent / broker.network_mbps),
        ("disk writes", written / broker.disk_mbps),
        ("disk space", local_gb / broker.disk_gb),
    ]
    limited_by, largest = max(needs, key=lambda item: item[1])
    for_load = math.ceil(largest / broker.usable) + 1
    return CapacityPlan(
        brokers=max(for_load, replication_factor),
        limited_by="replicas" if for_load < replication_factor else limited_by,
        local_gb=local_gb,
        # Remote storage keeps one copy; its own redundancy is included in its price.
        remote_gb=gigabytes(retention_hours) if tiered else 0,
    )
