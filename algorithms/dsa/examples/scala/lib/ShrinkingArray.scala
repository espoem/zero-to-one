package dsa

/** Shrink-on-pop dynamic array recording element copies for a shrink threshold. */
final class ShrinkingArray(val shrinkAt: Double):
  var cap: Int = 1
  var size: Int = 0
  var copies: Int = 0

  def push(): Unit =
    if size == cap then
      copies += size
      cap *= 2
    size += 1

  def pop(): Unit =
    size -= 1
    if cap > 1 && size <= cap * shrinkAt then
      copies += size
      cap = math.max(1, cap / 2)
