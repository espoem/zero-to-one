package dsa

/** Count set bits in a non-negative integer (mirrors the TS regression oracle). */
def popcount(x: Int): Int =
  var count = 0
  var value = x
  while value > 0 do
    count += value % 2
    value /= 2
  count

/** Bit array whose increment/decrement cost equals the number of flipped bits. */
final class BinaryCounter(val width: Int):
  val bits: Array[Int] = Array.fill(width)(0)

  /** Returns the number of bit flips. */
  def increment(): Int =
    var i = 0
    var flips = 0
    while i < bits.length && bits(i) == 1 do
      bits(i) = 0
      flips += 1
      i += 1
    if i < bits.length then
      bits(i) = 1
      flips += 1
    flips

  def decrement(): Int =
    var i = 0
    var flips = 0
    while i < bits.length && bits(i) == 0 do
      bits(i) = 1
      flips += 1
      i += 1
    if i < bits.length then
      bits(i) = 0
      flips += 1
    flips

  def ones: Int = bits.sum
