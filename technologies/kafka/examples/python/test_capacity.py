from dataclasses import replace

from lib.capacity import BrokerSize, CapacityPlan, Workload, plan_capacity

broker = BrokerSize(network_mbps=1000, disk_mbps=500, disk_gb=4000, usable=0.6)


def test_retention_not_traffic_decides_the_size_of_a_normal_cluster() -> None:
    load = Workload(
        peak_mbps=50, average_mbps=20, readers=3, replication_factor=3, retention_hours=168
    )
    plan = plan_capacity(load, broker)
    assert plan == CapacityPlan(
        brokers=17,
        limited_by="disk space",
        local_gb=36_288,
        remote_gb=0,
    )


def test_tiered_storage_moves_the_limit_away_from_the_disk() -> None:
    load = Workload(
        peak_mbps=50,
        average_mbps=20,
        readers=3,
        replication_factor=3,
        retention_hours=168,
        local_retention_hours=6,
    )
    plan = plan_capacity(load, broker)
    assert plan.brokers == 3
    assert plan.limited_by == "replicas"
    assert plan.local_gb == 1296
    assert plan.remote_gb == 12_096, "one copy of the whole week"


def test_many_readers_make_the_network_the_limit() -> None:
    load = Workload(
        peak_mbps=200, average_mbps=100, readers=20, replication_factor=3, retention_hours=1
    )
    assert plan_capacity(load, broker).limited_by == "network out"


def test_incoming_data_disk_writes_and_the_remote_copy_can_each_decide_the_size() -> None:
    load = Workload(
        peak_mbps=1100, average_mbps=100, readers=0, replication_factor=3, retention_hours=1
    )
    fast_disk = replace(broker, disk_mbps=5000)
    inbound = plan_capacity(load, fast_disk)
    assert (inbound.brokers, inbound.limited_by) == (7, "network in")
    writes = plan_capacity(load, replace(broker, disk_mbps=400))
    assert (writes.brokers, writes.limited_by) == (15, "disk writes")
    tiered = replace(load, readers=2, retention_hours=24, local_retention_hours=1)
    remote = plan_capacity(tiered, fast_disk)
    assert (remote.brokers, remote.limited_by) == (11, "network out")
