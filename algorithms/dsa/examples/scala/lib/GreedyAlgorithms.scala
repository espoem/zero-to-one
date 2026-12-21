package dsa

/** Interval Scheduling: Maximum non-overlapping intervals via Earliest Finish Time. Uses the shared
  * Interval model (start, end) from the package and preserves each selected interval's identity/id.
  * Time: O(n log n), Space: O(n).
  */
def maxNonOverlappingIntervals(intervals: Seq[Interval]): Vector[Interval] =
  if intervals.isEmpty then Vector.empty
  else
    val sorted = intervals.toVector.sortBy(_.end)
    val selected = Vector.newBuilder[Interval]
    selected += sorted.head
    var lastEnd = sorted.head.end
    var i = 1
    while i < sorted.length do
      if sorted(i).start >= lastEnd then
        selected += sorted(i)
        lastEnd = sorted(i).end
      i += 1
    selected.result()

/** Gas Station: Complete circular tour index. Time: O(n), Space: O(1).
  */
def canCompleteCircuit(gas: Seq[Int], cost: Seq[Int]): Int =
  require(gas.length == cost.length, "gas and cost must have the same length")
  var totalGas = 0L
  var totalCost = 0L
  var tank = 0L
  var startIdx = 0
  var i = 0
  while i < gas.length do
    totalGas += gas(i).toLong
    totalCost += cost(i).toLong
    tank += gas(i).toLong - cost(i).toLong
    if tank < 0L then
      startIdx = i + 1
      tank = 0L
    i += 1
  if totalGas >= totalCost then startIdx else -1
