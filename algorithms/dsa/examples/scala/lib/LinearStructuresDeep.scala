package dsa

final class LNode[T](val value: T, var next: Option[LNode[T]] = None)

/** In-place linked-list reversal. `check(prev, curr)` runs at every iteration with `prev` heading
  * the reversed prefix and `curr` heading the untouched suffix.
  */
def reverseList[T](
    head: Option[LNode[T]],
    check: (Option[LNode[T]], Option[LNode[T]]) => Unit =
      (_: Option[LNode[T]], _: Option[LNode[T]]) => ()
): Option[LNode[T]] = {
  var prev: Option[LNode[T]] = None
  var curr = head
  while (curr.isDefined) {
    check(prev, curr)
    val next = curr.get.next
    curr.get.next = prev
    prev = curr
    curr = next
  }
  prev
}

/** SWAR population count of the 32 bits of `x`, treating `x` as unsigned. */
def popcountSwar(x: Int): Int = {
  var v = x
  v = v - ((v >>> 1) & 0x55555555)
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333)
  v = (v + (v >>> 4)) & 0x0f0f0f0f
  (v * 0x01010101) >>> 24
}
