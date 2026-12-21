package distsys

import scala.collection.mutable
import scala.util.Random

final case class DedupeRecord[T](
    seqNum: Int,
    status: String,
    response: Option[T] = None
)

final case class RpcExecution[Res](res: Res, replayed: Boolean)

/** Server-side idempotency table deduplicating retried requests by (client, seq). */
final class IdempotentRpcServer[Req, Res](handler: Req => Res):
  private val clientTables: mutable.Map[String, mutable.Map[Int, DedupeRecord[Res]]] =
    mutable.Map.empty
  private var executionCount = 0

  def execute(clientId: String, seqNum: Int, req: Req): RpcExecution[Res] =
    val table = clientTables.getOrElseUpdate(clientId, mutable.Map.empty)
    table.get(seqNum) match
      case Some(record) =>
        if record.status == "COMPLETED" then RpcExecution(record.response.get, true)
        else throw new IllegalStateException(s"RPC $clientId:$seqNum is currently in flight")
      case None =>
        table(seqNum) = DedupeRecord(seqNum, "IN_FLIGHT")
        executionCount += 1
        val res = handler(req)
        table(seqNum) = DedupeRecord(seqNum, "COMPLETED", Some(res))
        RpcExecution(res, false)

  def totalExecutions: Int = executionCount

/** Exponential backoff with Full Jitter. */
def fullJitterBackoff(
    attempt: Int,
    baseMs: Int = 100,
    capMs: Int = 5000,
    randomFn: () => Double = () => Random.nextDouble()
): Int =
  val maxWait = math.min(capMs.toDouble, baseMs.toDouble * math.pow(2.0, attempt.toDouble))
  math.floor(randomFn() * maxWait).toInt

/** Decorrelated jitter backoff. */
def decorrelatedJitterBackoff(
    prevSleepMs: Int,
    baseMs: Int = 100,
    capMs: Int = 5000,
    randomFn: () => Double = () => Random.nextDouble()
): Int =
  val ceiling = math.min(capMs, prevSleepMs * 3)
  val sleep = baseMs + randomFn() * (ceiling - baseMs)
  math.floor(math.min(capMs.toDouble, sleep)).toInt

/** Simplified Phi-Accrual failure detector: phi = -log10(P_later(delta_t)). */
final class PhiAccrualFailureDetector(windowSize: Int = 20):
  private val intervals = mutable.ArrayDeque.empty[Double]
  private var lastHeartbeat: Option[Double] = None

  def heartbeat(timestampMs: Double): Unit =
    lastHeartbeat.foreach { previous =>
      intervals.append(timestampMs - previous)
      if intervals.length > windowSize then intervals.removeHead()
    }
    lastHeartbeat = Some(timestampMs)

  def phi(nowMs: Double): Double =
    if lastHeartbeat.isEmpty || intervals.length < 2 then 0.0
    else
      val delta = nowMs - lastHeartbeat.get
      val mean = intervals.sum / intervals.length
      val variance = intervals.map(d => math.pow(d - mean, 2.0)).sum / intervals.length
      val stdDev = math.max(10.0, math.sqrt(variance))
      val z = (delta - mean) / stdDev
      if z <= 0 then 0.0
      else if z > 8 then
        val log10P =
          -((z * z) / 2.0) * (1.0 / math.log(10.0)) - math.log10(
            z * math.sqrt(2.0 * math.Pi)
          )
        math.min(16.0, -log10P)
      else
        val t = 1.0 / (1.0 + 0.2316419 * z)
        val poly =
          t * (
            0.31938153 + t * (
              -0.356563782 + t * (
                1.781477937 + t * (-1.821255978 + t * 1.330274429)
              )
            )
          )
        val pLater =
          (1.0 / math.sqrt(2.0 * math.Pi)) * math.exp(-0.5 * z * z) * poly
        val value = -math.log10(math.max(1e-16, pLater))
        math.min(16.0, value)
