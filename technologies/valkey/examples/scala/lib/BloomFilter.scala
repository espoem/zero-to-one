package valkeytrack

import java.nio.charset.StandardCharsets.UTF_8

/** Remembers which items were added, without storing them. It can say yes by
  * mistake, never no.
  */
final class BloomFilter(val bits: Int, val hashes: Int):
  import BloomFilter.hash

  private val bytes = Array.ofDim[Byte]((bits + 7) / 8)

  def add(item: String): Unit =
    for position <- positions(item) do
      val byte = position >> 3
      bytes(byte) = (bytes(byte) | (1 << (position & 7))).toByte

  def mayContain(item: String): Boolean = positions(item).forall: position =>
    (bytes(position >> 3) & (1 << (position & 7))) != 0

  /** Two hashes are enough: the others are h1 + i * h2. */
  private def positions(item: String): Seq[Int] =
    val first = hash(item, 0x811c9dc5)
    val second = hash(item, 0x01000193) | 1
    Seq.tabulate(hashes): i =>
      Integer.remainderUnsigned(first + i * second, bits)

object BloomFilter:
  /** The smallest filter that keeps the rate of false answers for this number
    * of items.
    */
  def sizedFor(items: Int, errorRate: Double): BloomFilter =
    val ln2 = math.log(2)
    val bits = math.ceil(-items * math.log(errorRate) / (ln2 * ln2)).toInt
    val hashes = math.round(bits.toDouble / items * ln2).toInt
    BloomFilter(bits, math.max(1, hashes))

  /** FNV-1a with a final step that spreads the last characters over all bits.
    */
  private def hash(text: String, seed: Int): Int =
    val h = text
      .getBytes(UTF_8)
      .foldLeft(seed)((h, byte) => (h ^ (byte & 0xff)) * 0x01000193)
    val mixed = (h ^ (h >>> 16)) * 0x85ebca6b
    val spread = (mixed ^ (mixed >>> 13)) * 0xc2b2ae35
    spread ^ (spread >>> 16)
