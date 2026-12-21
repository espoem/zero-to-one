package distsys

import scala.collection.mutable

/** Deterministic linear congruential generator (Numerical Recipes parameters).
  */
final class DeterministicRNG(seed: Int):
  private var state: Int = seed
  def next(): Double =
    state = 1664525 * state + 1013904223
    (state.toLong & 0xffffffffL).toDouble / 4294967296.0
  def nextInt(min: Int, max: Int): Int =
    math
      .floor(min.toDouble + next() * (max.toDouble - min.toDouble + 1.0))
      .toInt

final case class SimEvent(
    timeMs: Int,
    from: String,
    to: String,
    payload: String
)

/** Deterministic event-driven network simulation engine. */
final class DeterministicNetworkSim(seed: Int, dropProbability: Double = 0.2):
  private val rng = DeterministicRNG(seed)
  private var currentTime = 0
  private var eventQueue: Vector[SimEvent] = Vector.empty
  private val trace = mutable.ArrayBuffer.empty[String]

  def deliveredTrace: Vector[String] = trace.toVector

  def send(from: String, to: String, payload: String): Unit =
    if rng.next() >= dropProbability then
      val delay = rng.nextInt(1, 50)
      val deliverTime = currentTime + delay
      val evt = SimEvent(deliverTime, from, to, payload)
      eventQueue = (eventQueue :+ evt).sortBy(_.timeMs)

  def step(): Boolean =
    if eventQueue.isEmpty then false
    else
      val evt = eventQueue.head
      eventQueue = eventQueue.tail
      currentTime = evt.timeMs
      trace += s"[${evt.timeMs}ms] ${evt.from}->${evt.to}: ${evt.payload}"
      true

  def runUntilEmpty(): Unit =
    while step() do ()
