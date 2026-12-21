package dsa

final case class InsertionSortResult(
    sorted: Vector[Int],
    comparisons: Int,
    swaps: Int
)

/** Insertion sort that checks the sorted-prefix and permutation invariants at every outer iteration
  * (CLRS 4e section 2.1). Each shift of an element past the key counts as one swap; comparisons are
  * counted when the inner scan tests arr(i) > key.
  */
def insertionSortChecked(input: IndexedSeq[Int]): InsertionSortResult = {
  val a = input.toArray
  val original = input.toArray
  var comparisons = 0
  var swaps = 0
  var j = 1
  while (j < a.length) {
    // Invariant: a[0..j) is a sorted permutation of original[0..j).
    val prefix = a.slice(0, j)
    val prefixSorted = prefix.sorted
    require(prefix.sameElements(prefixSorted), "prefix sorted at loop top")
    val originalSorted = original.slice(0, j).sorted
    require(prefixSorted.sameElements(originalSorted), "prefix is a permutation")

    val key = a(j)
    var i = j - 1
    var scanning = true
    while (i >= 0 && scanning) {
      comparisons += 1
      if (a(i) > key) {
        a(i + 1) = a(i)
        swaps += 1
        i -= 1
      } else {
        scanning = false
      }
    }
    a(i + 1) = key
    j += 1
  }
  InsertionSortResult(a.toVector, comparisons, swaps)
}
