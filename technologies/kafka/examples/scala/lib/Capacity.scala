package kafkatrack

final case class Workload(
    /** After compression. Network and disk writes must stand the peak. */
    peakMBps: Double,
    /** The disk fills at the average speed. */
    averageMBps: Double,
    /** How many groups read every record. */
    readers: Int,
    replicationFactor: Int,
    retentionHours: Double,
    /** With tiered storage only this part of the retention time stays on local
      * disks.
      */
    localRetentionHours: Option[Double] = None
)

final case class BrokerSize(
    networkMBps: Double,
    diskMBps: Double,
    diskGB: Double,
    /** The share of each resource that the planned load may use, for example
      * 0.6.
      */
    usable: Double
)

type Limit =
  "network in" | "network out" | "disk writes" | "disk space" | "replicas"

final case class CapacityPlan(
    brokers: Int,
    limitedBy: Limit,
    localGB: Double,
    remoteGB: Double
)

/** Counts the brokers for a load that is spread evenly. One more broker covers
  * a failure.
  */
def planCapacity(load: Workload, broker: BrokerSize): CapacityPlan =
  val localHours = math.min(
    load.localRetentionHours.getOrElse(load.retentionHours),
    load.retentionHours
  )
  val tiered = localHours < load.retentionHours
  def gigabytes(hours: Double): Double =
    (load.averageMBps * 3600 * hours) / 1000
  val localGB = gigabytes(localHours) * load.replicationFactor
  val written = load.peakMBps * load.replicationFactor
  val remoteCopies = if tiered then 1 else 0
  // The leader sends every record to its followers, to each reader and to remote storage.
  val sent =
    load.peakMBps * (load.replicationFactor - 1 + load.readers + remoteCopies)
  val needs = Seq[(Limit, Double)](
    ("network in", written / broker.networkMBps),
    ("network out", sent / broker.networkMBps),
    ("disk writes", written / broker.diskMBps),
    ("disk space", localGB / broker.diskGB)
  )
  val (limitedBy, largest) = needs.maxBy((_, need) => need)
  val forLoad = math.ceil(largest / broker.usable).toInt + 1
  CapacityPlan(
    brokers = math.max(forLoad, load.replicationFactor),
    limitedBy =
      if forLoad < load.replicationFactor then "replicas" else limitedBy,
    localGB = localGB,
    // Remote storage keeps one copy; its own redundancy is included in its price.
    remoteGB = if tiered then gigabytes(load.retentionHours) else 0.0
  )
