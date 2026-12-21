package distsys

/** Lamport logical clock. */
final class LamportClock:
  private var time = 0

  def tick(): Int =
    time += 1
    time

  def update(receivedTime: Int): Int =
    time = math.max(time, receivedTime) + 1
    time

  def getTime(): Int = time

/** Causal relation between two vector clocks. */
enum CausalRelation:
  case LESS, GREATER, EQUAL, CONCURRENT

/** Vector clock with causal relation comparison. */
final class VectorClock(val nodeId: Int, numNodes: Int):
  val vector: Array[Int] = Array.fill(numNodes)(0)

  def tick(): Unit = vector(nodeId) += 1

  def update(received: IndexedSeq[Int]): Unit =
    var i = 0
    while i < vector.length do
      val incoming = if i < received.length then received(i) else 0
      vector(i) = math.max(vector(i), incoming)
      i += 1
    vector(nodeId) += 1

object VectorClock:
  def compare(v1: IndexedSeq[Int], v2: IndexedSeq[Int]): CausalRelation =
    var hasLess = false
    var hasGreater = false
    var i = 0
    while i < v1.length do
      val a = v1(i)
      val b = if i < v2.length then v2(i) else 0
      if a < b then hasLess = true
      if a > b then hasGreater = true
      i += 1
    if !hasLess && !hasGreater then CausalRelation.EQUAL
    else if hasLess && !hasGreater then CausalRelation.LESS
    else if hasGreater && !hasLess then CausalRelation.GREATER
    else CausalRelation.CONCURRENT

final case class WriteResult(success: Boolean, error: Option[String] = None)

/** Storage-enforced fencing token store. */
final class FencedStorage:
  private var highestToken = 0
  private var data: Option[String] = None

  def write(token: Int, value: String): WriteResult =
    if token < highestToken then
      WriteResult(
        success = false,
        error = Some(
          s"Fencing token $token expired; highest token seen is $highestToken"
        )
      )
    else
      highestToken = token
      data = Some(value)
      WriteResult(success = true)

  def read(): Option[String] = data
