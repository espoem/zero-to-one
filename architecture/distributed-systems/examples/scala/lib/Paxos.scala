package distsys

final case class AcceptorState(
    var promisedNum: Int,
    var acceptedNum: Int,
    var acceptedVal: Option[String]
)

final case class PrepareResult(ok: Boolean, maxVal: Option[String], maxNum: Int)

/** Single-decree Paxos acceptor cluster. */
final class PaxosCluster(count: Int = 3):
  val acceptors: Array[AcceptorState] =
    Array.fill(count)(AcceptorState(0, 0, None))

  def prepare(proposalNum: Int, acceptorIndices: Seq[Int]): PrepareResult =
    var promises = 0
    var maxVal: Option[String] = None
    var maxNum = 0
    for idx <- acceptorIndices do
      val a = acceptors(idx)
      if proposalNum > a.promisedNum then
        a.promisedNum = proposalNum
        promises += 1
        if a.acceptedNum > maxNum then
          maxNum = a.acceptedNum
          maxVal = a.acceptedVal
    val quorum = acceptors.length / 2 + 1
    PrepareResult(promises >= quorum, maxVal, maxNum)

  def accept(
      proposalNum: Int,
      value: String,
      acceptorIndices: Seq[Int]
  ): Boolean =
    var accepted = 0
    for idx <- acceptorIndices do
      val a = acceptors(idx)
      if proposalNum >= a.promisedNum then
        a.promisedNum = proposalNum
        a.acceptedNum = proposalNum
        a.acceptedVal = Some(value)
        accepted += 1
    val quorum = acceptors.length / 2 + 1
    accepted >= quorum

/** Flexible Paxos quorum validator: Phase 1 and Phase 2 quorums must intersect.
  */
def validateFlexibleQuorums(q1: Set[Int], q2: Set[Int]): Boolean =
  q1.exists(q2.contains)
