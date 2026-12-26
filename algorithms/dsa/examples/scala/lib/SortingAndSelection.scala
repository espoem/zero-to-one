package dsa

import scala.collection.mutable.ArrayBuffer

final case class SortStats(comparisons: Int, swaps: Int)
final case class SortResult[T](sorted: Vector[T], stats: SortStats)

def bubbleSortWithStats[T](input: Seq[T], compare: (T, T) => Int): SortResult[T] = {
  val sorted = ArrayBuffer.from(input)
  var comparisons = 0
  var swaps = 0
  var pass = 0
  var running = true
  while (pass < sorted.length - 1 && running) {
    var swapped = false
    var j = 0
    while (j < sorted.length - 1 - pass) {
      comparisons += 1
      if (compare(sorted(j), sorted(j + 1)) > 0) {
        val tmp = sorted(j)
        sorted(j) = sorted(j + 1)
        sorted(j + 1) = tmp
        swaps += 1
        swapped = true
      }
      j += 1
    }
    if (!swapped) running = false
    pass += 1
  }
  SortResult(sorted.toVector, SortStats(comparisons, swaps))
}

def selectionSortWithStats[T](input: Seq[T], compare: (T, T) => Int): SortResult[T] = {
  val sorted = ArrayBuffer.from(input)
  var comparisons = 0
  var swaps = 0
  var i = 0
  while (i < sorted.length - 1) {
    var min = i
    var j = i + 1
    while (j < sorted.length) {
      comparisons += 1
      if (compare(sorted(j), sorted(min)) < 0) min = j
      j += 1
    }
    if (min != i) {
      val tmp = sorted(i)
      sorted(i) = sorted(min)
      sorted(min) = tmp
      swaps += 1
    }
    i += 1
  }
  SortResult(sorted.toVector, SortStats(comparisons, swaps))
}

/** In-place 3-way quicksort with a randomized pivot (Dutch National Flag partition). */
def quickSort3Way(arr: Array[Int], low: Int, high: Int): Unit = {
  if (low >= high) return

  val pivotIdx = low + scala.util.Random.nextInt(high - low + 1)
  val pivot = arr(pivotIdx)
  arr(pivotIdx) = arr(low)
  arr(low) = pivot

  var lt = low
  var i = low + 1
  var gt = high
  while (i <= gt) {
    if (arr(i) < pivot) {
      val tmp = arr(lt)
      arr(lt) = arr(i)
      arr(i) = tmp
      lt += 1
      i += 1
    } else if (arr(i) > pivot) {
      val tmp = arr(i)
      arr(i) = arr(gt)
      arr(gt) = tmp
      gt -= 1
    } else {
      i += 1
    }
  }

  quickSort3Way(arr, low, lt - 1)
  quickSort3Way(arr, gt + 1, high)
}

def quickSort3Way(arr: Array[Int]): Unit = quickSort3Way(arr, 0, arr.length - 1)

/** Index of the first element of the sorted order in a rotated sorted array (0 when empty). */
def rotationStart(arr: IndexedSeq[Int]): Int = {
  var left = 0
  var right = math.max(arr.length - 1, 0)
  while (left < right) {
    val mid = left + (right - left) / 2
    if (arr(mid) > arr(right)) left = mid + 1
    else if (arr(mid) < arr(right)) right = mid
    // Equal values say nothing about the side, so remove only one element.
    else if (arr(right - 1) > arr(right)) left = right
    else right -= 1
  }
  left
}

/** Index of `target` in a rotated sorted array, or -1. */
def searchRotated(arr: IndexedSeq[Int], target: Int): Int = {
  val n = arr.length
  val start = rotationStart(arr)
  var left = 0
  var right = n
  while (left < right) {
    val mid = left + (right - left) / 2
    if (arr((start + mid) % n) < target) left = mid + 1
    else right = mid
  }
  if (left < n && arr((start + left) % n) == target) (start + left) % n else -1
}
