package distsys

/** Replicated node storing (version, value). */
final case class ReplicaCell(var version: Int, var value: Int)

/** ABD register: read-repair on every read guarantees linearizability over quorums.
  */
final class AbdRegister(replicasCount: Int = 3):
  val N: Int = replicasCount
  val R: Int = replicasCount / 2 + 1
  val W: Int = replicasCount / 2 + 1
  val replicas: Array[ReplicaCell] =
    Array.fill(replicasCount)(ReplicaCell(0, 0))

  def write(newVal: Int, quorumIndices: Seq[Int]): Int =
    var maxVer = 0
    for idx <- quorumIndices do
      if replicas(idx).version > maxVer then maxVer = replicas(idx).version
    val nextVer = maxVer + 1
    for idx <- quorumIndices do
      replicas(idx).version = nextVer
      replicas(idx).value = newVal
    nextVer

  def readWithRepair(readQuorum: Seq[Int], repairQuorum: Seq[Int]): Int =
    var maxVer = -1
    var maxVal = 0
    for idx <- readQuorum do
      if replicas(idx).version > maxVer then
        maxVer = replicas(idx).version
        maxVal = replicas(idx).value
    for idx <- repairQuorum do
      if replicas(idx).version < maxVer then
        replicas(idx).version = maxVer
        replicas(idx).value = maxVal
    maxVal

  /** Naive read without repair, vulnerable to the new-then-old anomaly. */
  def readNaive(readQuorum: Seq[Int]): Int =
    var maxVer = -1
    var maxVal = 0
    for idx <- readQuorum do
      if replicas(idx).version > maxVer then
        maxVer = replicas(idx).version
        maxVal = replicas(idx).value
    maxVal

/** Chain replication with writes flowing head-to-tail and reads strictly at the tail.
  */
final class ChainReplication(chainLength: Int = 3):
  private val nodes: Array[Int] = Array.fill(chainLength)(0)

  def write(value: Int): Boolean =
    var i = 0
    while i < nodes.length do
      nodes(i) = value
      i += 1
    true

  def readTail(): Int = nodes(nodes.length - 1)
