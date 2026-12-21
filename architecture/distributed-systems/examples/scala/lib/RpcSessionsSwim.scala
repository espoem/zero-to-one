package distsys

import scala.collection.mutable

enum DedupeMode:
  case NoDedupe, Dedupe, DedupeGcNaive, DedupeGcWatermark

final case class Req(client: Int, seq: Int, ack: Int)

enum ReplyValue:
  case Counter(value: Long)
  case Stale

final case class Reply(seq: Int, value: ReplyValue)

/** At-most-once RPC counter server with optional dedupe and watermark GC. */
final class CounterServer(val mode: DedupeMode):
  var counter: Long = 0L
  var executions: Long = 0L
  private val done = mutable.Map.empty[(Int, Int), Long]
  private val watermark = mutable.Map.empty[Int, Int]

  def handle(r: Req): Reply =
    mode match
      case DedupeMode.NoDedupe =>
        Reply(r.seq, ReplyValue.Counter(execute()))
      case _ =>
        val key = (r.client, r.seq)
        done.get(key) match
          case Some(cached) =>
            Reply(r.seq, ReplyValue.Counter(cached))
          case None =>
            if mode == DedupeMode.DedupeGcWatermark &&
              r.seq <= watermark.getOrElse(r.client, 0)
            then Reply(r.seq, ReplyValue.Stale)
            else
              val value = execute()
              done(key) = value
              if mode == DedupeMode.DedupeGcNaive || mode == DedupeMode.DedupeGcWatermark
              then
                val from = watermark.getOrElse(r.client, 0) + 1
                if from <= r.ack then for s <- from to r.ack do done.remove((r.client, s))
                watermark(r.client) = math.max(watermark.getOrElse(r.client, 0), r.ack)
              Reply(r.seq, ReplyValue.Counter(value))

  def tableSize(): Int = done.size

  private def execute(): Long =
    executions += 1
    counter += 1
    counter

final case class Net(loss: Double, dup: Double, maxDelay: Int)

final case class RpcRun(server: CounterServer, sent: Int, completed: Int)

private sealed trait RpcScheduled:
  def at: Int

private final case class RpcReqEvent(at: Int, req: Req) extends RpcScheduled

private final case class RpcReplyEvent(at: Int, reply: Reply) extends RpcScheduled

/** Runs one sequential client issuing `ops` increments over a lossy, duplicating network.
  */
def runRpc(mode: DedupeMode, ops: Int, net: Net, seed: Int): RpcRun =
  val rng = Prng(seed)
  val server = CounterServer(mode)
  val queue = mutable.ArrayBuffer.empty[RpcScheduled]
  def send(now: Int)(make: Int => RpcScheduled): Unit =
    val copies = 1 + (if rng.chance(net.dup) then 1 else 0)
    var i = 0
    while i < copies do
      if !rng.chance(net.loss) then queue += make(now + rng.int(1, net.maxDelay))
      i += 1
  var now = 0
  var seq = 1
  var completed = 0
  var sent = 0
  var deadline = 0
  val timeout = net.maxDelay * 2 + 1
  def transmit(): Unit =
    sent += 1
    send(now)(at => RpcReqEvent(at, Req(1, seq, seq - 1)))
    deadline = now + timeout
  transmit()
  var running = true
  while running && now < 1_000_000 do
    now += 1
    val sorted = queue.toVector.sortBy(_.at)
    queue.clear()
    queue ++= sorted
    while queue.nonEmpty && queue.head.at <= now do
      val ev = queue.remove(0)
      ev match
        case RpcReqEvent(_, req) =>
          send(now)(at => RpcReplyEvent(at, server.handle(req)))
        case RpcReplyEvent(_, reply) =>
          if reply.seq == seq && completed < ops then
            completed += 1
            seq += 1
            if completed < ops then transmit()
    if completed < ops && now >= deadline then transmit()
    if completed >= ops && queue.isEmpty then running = false
  RpcRun(server, sent, completed)

/** Retry amplification across `layers`, optionally capped by a per-layer retry budget.
  */
def leafCalls(
    layers: Int,
    requests: Int,
    attempts: Int,
    budget: Option[Double]
): Int =
  var incoming = requests
  for _ <- 0 until layers do
    var out = 0
    var retries = 0
    for _ <- 0 until incoming do
      out += 1
      var a = 1
      var stop = false
      while a < attempts && !stop do
        if budget.exists(b => retries.toDouble >= b * incoming.toDouble) then stop = true
        else
          retries += 1
          out += 1
        a += 1
    incoming = out
  incoming

final case class FdRun(
    falseSuspicionsAfter: Int,
    finalSuspectedWhenCrashed: Boolean,
    timeout: Int
)

final case class HeartbeatOpts(
    seed: Int,
    adaptive: Boolean,
    crashAt: Option[Int],
    gst: Int,
    delta: Int,
    horizon: Int
)

/** Heartbeat failure detector in partial synchrony; adaptive timeout grows on false suspicion.
  */
def heartbeatRun(opts: HeartbeatOpts): FdRun =
  val rng = Prng(opts.seed)
  val period = 10
  var timeout = 15
  var lastArrival = 0
  var suspected = false
  val arrivals = mutable.ArrayBuffer.empty[Int]
  var sendAt = period
  var sending = true
  while sendAt <= opts.horizon && sending do
    if opts.crashAt.exists(sendAt >= _) then sending = false
    else
      val delay =
        if sendAt < opts.gst then rng.int(1, 400) else rng.int(1, opts.delta)
      arrivals += sendAt + delay
      sendAt += period
  arrivals.sortInPlace()
  var ai = 0
  var falseAfter = 0
  var now = 1
  while now <= opts.horizon do
    while ai < arrivals.length && arrivals(ai) <= now do
      lastArrival = arrivals(ai)
      ai += 1
      if suspected then
        suspected = false
        if opts.adaptive then timeout += 10
    val nowSuspect = now - lastArrival > timeout
    val crashed = opts.crashAt.exists(now >= _)
    if nowSuspect && !suspected && !crashed && now > opts.gst + 500 then falseAfter += 1
    suspected = nowSuspect
    now += 1
  FdRun(falseAfter, suspected, timeout)

private val PhiFactor: Double = 1.0 / math.log(10.0)

def phiExponential(sinceLast: Double, meanInterval: Double): Double =
  (PhiFactor * sinceLast) / meanInterval

final case class SwimResult(falseSuspects: Int, maxMessagesPerNodePeriod: Int)

/** SWIM indirect probing over a degraded link between nodes 0 and 1. */
def swimFalsePositives(
    n: Int,
    k: Int,
    periods: Int,
    seed: Int,
    badLinkLoss: Double,
    goodLoss: Double
): SwimResult =
  val rng = Prng(seed)
  def link(a: Int, b: Int): Double =
    if (a == 0 && b == 1) || (a == 1 && b == 0) then badLinkLoss else goodLoss
  def ok(a: Int, b: Int): Boolean = !rng.chance(link(a, b))
  var falseSuspects = 0
  var maxMsgs = 0
  for _ <- 0 until periods do
    var msgs = 1
    var alive = ok(0, 1) && ok(1, 0)
    if !alive then
      val helpers = rng.shuffle((0 until n).filter(_ > 1)).take(k)
      for h <- helpers do
        msgs += 1
        if ok(0, h) && ok(h, 1) && ok(1, h) && ok(h, 0) then alive = true
        msgs += 3
    if !alive then falseSuspects += 1
    maxMsgs = math.max(maxMsgs, msgs)
  SwimResult(falseSuspects, maxMsgs)
