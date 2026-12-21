package dsa

/** Lower bound: first index i in [0, arr.length] with arr(i) >= target. */
def lowerBound(arr: IndexedSeq[Int], target: Int): Int = {
  var left = 0
  var right = arr.length
  while (left < right) {
    val mid = left + (right - left) / 2
    if (arr(mid) < target) left = mid + 1
    else right = mid
  }
  left
}
