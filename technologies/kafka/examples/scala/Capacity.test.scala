package kafkatrack

import munit.FunSuite

class CapacitySuite extends FunSuite:
  private val broker =
    BrokerSize(networkMBps = 1000, diskMBps = 500, diskGB = 4000, usable = 0.6)

  test("retention, not traffic, decides the size of a normal cluster") {
    val load = Workload(
      peakMBps = 50,
      averageMBps = 20,
      readers = 3,
      replicationFactor = 3,
      retentionHours = 168
    )
    val plan = planCapacity(load, broker)
    assertEquals(
      plan,
      CapacityPlan(
        brokers = 17,
        limitedBy = "disk space",
        localGB = 36288.0,
        remoteGB = 0.0
      )
    )
  }

  test("tiered storage moves the limit away from the disk") {
    val load = Workload(
      peakMBps = 50,
      averageMBps = 20,
      readers = 3,
      replicationFactor = 3,
      retentionHours = 168,
      localRetentionHours = Some(6)
    )
    val plan = planCapacity(load, broker)
    assertEquals(plan.brokers, 3)
    assertEquals(plan.limitedBy, "replicas")
    assertEquals(plan.localGB, 1296.0)
    assertEquals(plan.remoteGB, 12096.0, "one copy of the whole week")
  }

  test("many readers make the network the limit") {
    val load = Workload(
      peakMBps = 200,
      averageMBps = 100,
      readers = 20,
      replicationFactor = 3,
      retentionHours = 1
    )
    assertEquals(planCapacity(load, broker).limitedBy, "network out")
  }

  test(
    "incoming data, disk writes and the remote copy can each decide the size"
  ) {
    val load = Workload(
      peakMBps = 1100,
      averageMBps = 100,
      readers = 0,
      replicationFactor = 3,
      retentionHours = 1
    )
    val fastDisk = broker.copy(diskMBps = 5000)
    val inbound = planCapacity(load, fastDisk)
    assertEquals(
      (inbound.brokers, inbound.limitedBy: String),
      (7, "network in")
    )
    val writes = planCapacity(load, broker.copy(diskMBps = 400))
    assertEquals(
      (writes.brokers, writes.limitedBy: String),
      (15, "disk writes")
    )
    val tiered = load.copy(
      readers = 2,
      retentionHours = 24,
      localRetentionHours = Some(1)
    )
    val remote = planCapacity(tiered, fastDisk)
    assertEquals(
      (remote.brokers, remote.limitedBy: String),
      (11, "network out")
    )
  }
