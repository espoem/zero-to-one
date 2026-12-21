package distsys

import scala.collection.mutable

/** Seeded PRNG (mulberry32) ported bit-for-bit from the TypeScript baseline. Deterministic across
  * platforms: every simulator draws randomness from here so a failing seed is a complete bug
  * report.
  */
final class Prng(seed: Int):
  private var state: Int = seed

  /** Uniform float in [0, 1). */
  def next(): Double =
    state = state + 0x6d2b79f5
    var t = state
    t = (t ^ (t >>> 15)) * (t | 1)
    t = t ^ (t + ((t ^ (t >>> 7)) * (t | 61)))
    ((t ^ (t >>> 14)).toLong & 0xffffffffL).toDouble / 4294967296.0

  /** Uniform integer in [lo, hi] inclusive. */
  def int(lo: Int, hi: Int): Int =
    lo + math.floor(next() * (hi.toDouble - lo.toDouble + 1.0)).toInt

  def chance(p: Double): Boolean = next() < p

  def pick[T](xs: IndexedSeq[T]): T =
    if xs.isEmpty then throw new IllegalArgumentException("pick from empty array")
    xs(int(0, xs.length - 1))

  /** Fisher-Yates shuffle returning a new collection. */
  def shuffle[T](xs: Seq[T]): Vector[T] =
    val out = mutable.ArrayBuffer.empty[T]
    out ++= xs
    var i = out.length - 1
    while i > 0 do
      val j = int(0, i)
      val tmp = out(i)
      out(i) = out(j)
      out(j) = tmp
      i -= 1
    out.toVector
