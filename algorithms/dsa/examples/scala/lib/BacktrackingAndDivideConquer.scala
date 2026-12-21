package dsa

// N-Queens solver with O(1) bitmask pruning.
def totalNQueens(n: Int): Int =
  require(n >= 0, "n must be non-negative")
  var count = 0L
  val done = (1L << n) - 1L // Mask of n bits set to 1

  def backtrack(cols: Long, diag1: Long, diag2: Long): Unit =
    if cols == done then count += 1L
    else
      // Available positions are 0-bits in (cols | diag1 | diag2) within n bits.
      var available = done & ~(cols | diag1 | diag2)
      while available != 0L do
        val bit = available & -available // Extract lowest set bit
        available -= bit
        backtrack(cols | bit, (diag1 | bit) << 1, (diag2 | bit) >> 1)

  backtrack(0L, 0L, 0L)
  count.toInt

// Closest Pair of Points (divide-and-conquer with a 7-point strip packing bound).
def closestPairDistance(points: Seq[(Double, Double)]): Double =
  if points.length < 2 then Double.PositiveInfinity
  else
    // Point uses reference identity so duplicate coordinates keep distinct
    // identities across the left/right partition, matching the TS Set-of-tuples behaviour.
    final class Point(val x: Double, val y: Double)

    val pointsByX = points.toVector
      .map { case (x, y) => new Point(x, y) }
      .sortWith((a, b) => a.x < b.x || (a.x == b.x && a.y < b.y))
    val pointsByY =
      pointsByX.sortWith((a, b) => a.y < b.y || (a.y == b.y && a.x < b.x))

    def dist(a: Point, b: Point): Double =
      math.hypot(a.x - b.x, a.y - b.y)

    def solve(px: Vector[Point], py: Vector[Point]): Double =
      val n = px.length
      if n <= 3 then
        var best = Double.PositiveInfinity
        var i = 0
        while i < n do
          var j = i + 1
          while j < n do
            val d = dist(px(i), px(j))
            if d < best then best = d
            j += 1
          i += 1
        best
      else
        val mid = n / 2
        val midX = px(mid).x
        val leftPx = px.take(mid)
        val rightPx = px.drop(mid)
        val leftSet = leftPx.toSet
        val leftPyBuf = Vector.newBuilder[Point]
        val rightPyBuf = Vector.newBuilder[Point]
        for p <- py do if leftSet.contains(p) then leftPyBuf += p else rightPyBuf += p
        val leftPy = leftPyBuf.result()
        val rightPy = rightPyBuf.result()
        var delta = math.min(solve(leftPx, leftPy), solve(rightPx, rightPy))
        // py is already y-sorted, so filtering it preserves the strip's y order.
        val strip = py.filter(p => math.abs(p.x - midX) < delta)
        var i = 0
        while i < strip.length do
          val limit = math.min(strip.length, i + 8)
          var j = i + 1
          var stop = false
          while j < limit && !stop do
            if strip(j).y - strip(i).y >= delta then stop = true
            else
              delta = math.min(delta, dist(strip(i), strip(j)))
              j += 1
          i += 1
        delta

    solve(pointsByX, pointsByY)

// Karatsuba Integer Multiplication (BigInt strings).
def karatsubaMultiply(x: BigInt, y: BigInt): BigInt =
  if x < BigInt(10) || y < BigInt(10) then x * y
  else
    val strX = x.toString
    val strY = y.toString
    val n = math.max(strX.length, strY.length)
    val m = n / 2
    val base = BigInt(10).pow(m)

    val x1 = x / base
    val x0 = x % base
    val y1 = y / base
    val y0 = y % base

    val z2 = karatsubaMultiply(x1, y1)
    val z0 = karatsubaMultiply(x0, y0)
    val z1 = karatsubaMultiply(x1 + x0, y1 + y0) - z2 - z0

    z2 * BigInt(10).pow(2 * m) + z1 * base + z0
