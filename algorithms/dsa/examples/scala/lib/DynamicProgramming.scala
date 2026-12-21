package dsa

/** 0/1 Knapsack with 1-D space optimization (reverse loop). Time: O(n * W), Space: O(W).
  */
def knapsack01(weights: Seq[Int], values: Seq[Int], capacity: Int): Int =
  require(
    weights.length == values.length,
    "weights and values must have the same length"
  )
  require(capacity >= 0, "capacity must be non-negative")
  require(weights.forall(_ >= 0), "weights must be non-negative")
  val dp = Array.fill[Int](capacity + 1)(0)
  var i = 0
  while i < weights.length do
    val w = weights(i)
    val v = values(i)
    var cap = capacity
    while cap >= w do
      dp(cap) = math.max(dp(cap), dp(cap - w) + v)
      cap -= 1
    i += 1
  dp(capacity)

/** Longest Increasing Subsequence via Patience Sorting. Invariant: tails[i] stores the minimal tail
  * of an increasing subsequence of length i + 1. Time: O(n log n), Space: O(n).
  */
def lengthOfLIS(nums: Seq[Int]): Int =
  if nums.isEmpty then 0
  else
    val tails = Array.fill[Int](nums.length)(0)
    var size = 0
    val it = nums.iterator
    while it.hasNext do
      val x = it.next()
      var lo = 0
      var hi = size
      while lo < hi do
        val mid = lo + ((hi - lo) >>> 1)
        if tails(mid) >= x then hi = mid
        else lo = mid + 1
      if lo == size then
        tails(size) = x
        size += 1
      else tails(lo) = x
    size

/** Held-Karp Bitmask DP for Traveling Salesperson Problem (TSP). Returns min tour cost starting at
  * vertex 0, visiting all n nodes, and returning to 0. Time: O(n^2 * 2^n), Space: O(n * 2^n).
  */
def tspHeldKarp(dist: IndexedSeq[IndexedSeq[Double]]): Double =
  val n = dist.length
  require(dist.forall(_.length == n), "distance matrix must be square")
  if n <= 1 then 0.0
  else
    val numStates = 1 << n
    val inf = 1e9
    // Flat memo indexed by mask * n + u to avoid nested-array GC churn.
    val memo = Array.fill[Double](numStates * n)(-1.0)

    def solve(mask: Int, u: Int): Double =
      // If all vertices visited, return to start (0).
      if mask == numStates - 1 then dist(u)(0)
      else
        val idx = mask * n + u
        if memo(idx) != -1.0 then memo(idx)
        else
          var minCost = inf
          var v = 0
          while v < n do
            if (mask & (1 << v)) == 0 then
              val cost = dist(u)(v) + solve(mask | (1 << v), v)
              if cost < minCost then minCost = cost
            v += 1
          memo(idx) = minCost
          minCost

    solve(1, 0) // Start at node 0 with mask 1 (bit 0 set).
