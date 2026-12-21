package distsys

import scala.collection.mutable

final case class Crash(proc: Int, round: Int, reaches: Int)

final case class BenOrResult(decisions: Map[Int, Int], rounds: Int)

/** Synchronous FloodSet agreement check: returns true iff all surviving processes decide the same
  * value (min of their final value sets) after `rounds` rounds.
  */
def floodSetAgrees(
    inputs: IndexedSeq[Int],
    rounds: Int,
    crashes: Seq[Crash]
): Boolean =
  val n = inputs.length
  val w = Array.fill(n)(mutable.Set.empty[Int])
  for p <- 0 until n do w(p) += inputs(p)
  val crashRound = crashes.map(c => c.proc -> c).toMap
  var r = 1
  while r <= rounds do
    val snapshot = w.map(_.toSet)
    var p = 0
    while p < n do
      val c = crashRound.get(p)
      if !c.exists(_.round < r) then
        var q = 0
        while q < n do
          if q != p then
            val qc = crashRound.get(q)
            val qAlive = !qc.exists(_.round < r)
            val delivered =
              c match
                case Some(crash) if crash.round == r =>
                  ((crash.reaches >> q) & 1) != 0
                case _ => true
            if qAlive && delivered then w(q) ++= snapshot(p)
          q += 1
      p += 1
    r += 1
  val decisions = mutable.Set.empty[Int]
  for p <- 0 until n do if !crashRound.contains(p) then decisions += w(p).min
  decisions.size <= 1

/** Exhaustive crash patterns with up to f crashes on distinct processes. */
def allCrashPatterns(n: Int, f: Int, rounds: Int): Vector[Vector[Crash]] =
  val patterns = mutable.ArrayBuffer[Vector[Crash]](Vector.empty)
  val subsets = 1 << n
  def rec(start: Int, cur: Vector[Crash]): Unit =
    if cur.length < f then
      for p <- start until n do
        for r <- 1 to rounds do
          for m <- 0 until subsets do
            val next = cur :+ Crash(p, r, m)
            patterns += next
            rec(p + 1, next)
  rec(0, Vector.empty)
  patterns.toVector

/** Ben-Or randomized binary consensus. Seeded sampler plays the role of the adversarial scheduler
  * showing each process a random (n - f)-sized sample.
  */
def benOr(
    inputs: IndexedSeq[Int],
    f: Int,
    crashed: Set[Int],
    seed: Int,
    maxRounds: Int = 500
): BenOrResult =
  val n = inputs.length
  val rng = Prng(seed)
  val x = inputs.toArray
  val decided = mutable.Map.empty[Int, Int]
  val alive = (0 until n).filterNot(crashed.contains)
  def sample[T](xs: Seq[T]): Vector[T] = rng.shuffle(xs).take(n - f)
  var round = 1
  var result: Option[BenOrResult] = None
  while round <= maxRounds && result.isEmpty do
    val proposals = mutable.Map.empty[Int, Option[Int]]
    for p <- alive do
      val got = sample(alive.map(q => x(q)))
      val ones = got.count(_ == 1)
      val zeros = got.length - ones
      val proposal =
        if ones > n / 2.0 then Some(1)
        else if zeros > n / 2.0 then Some(0)
        else None
      proposals(p) = proposal
    for p <- alive do
      val got = sample(alive.map(q => proposals(q)))
      val c1 = got.count(_.contains(1))
      val c0 = got.count(_.contains(0))
      if c1 >= f + 1 then
        decided.getOrElseUpdate(p, 1)
        x(p) = 1
      else if c0 >= f + 1 then
        decided.getOrElseUpdate(p, 0)
        x(p) = 0
      else if c1 >= 1 then x(p) = 1
      else if c0 >= 1 then x(p) = 0
      else x(p) = if rng.chance(0.5) then 1 else 0
    if alive.forall(decided.contains) then result = Some(BenOrResult(decided.toMap, round))
    round += 1
  result.getOrElse(BenOrResult(decided.toMap, maxRounds))
