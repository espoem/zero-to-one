package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class GreedyAlgorithmsSuite extends ScalaCheckSuite {
  test(
    "maxNonOverlappingIntervals selects an optimal non-overlapping schedule"
  ) {
    val intervals = Vector(
      Interval("i0", 1, 4),
      Interval("i1", 3, 5),
      Interval("i2", 0, 6),
      Interval("i3", 5, 7),
      Interval("i4", 3, 9),
      Interval("i5", 5, 9),
      Interval("i6", 6, 10),
      Interval("i7", 8, 11),
      Interval("i8", 8, 12),
      Interval("i9", 2, 14),
      Interval("i10", 12, 16)
    )
    val selected = maxNonOverlappingIntervals(intervals)
    assertEquals(selected.length, 4)
    var i = 1
    while i < selected.length do {
      assert(selected(i).start >= selected(i - 1).end)
      i += 1
    }
    assertEquals(maxNonOverlappingIntervals(Vector.empty), Vector.empty)
    val touching = Vector(
      Interval("a", 0, 1),
      Interval("b", 1, 2),
      Interval("c", 2, 3)
    )
    assertEquals(
      maxNonOverlappingIntervals(touching).map(_.id),
      Vector("a", "b", "c")
    )
    assertEquals(
      maxNonOverlappingIntervals(Vector(Interval("s", 5, 5))).map(_.id),
      Vector("s")
    )
  }

  property(
    "maxNonOverlappingIntervals cardinality equals exhaustive subset optimum"
  ) {
    val genIntervals = for {
      count <- Gen.choose(0, 8)
      raw <- Gen.listOfN(
        count,
        for {
          start <- Gen.choose(-3, 8)
          length <- Gen.choose(1, 5)
        } yield (start, start + length)
      )
    } yield raw.zipWithIndex.map { case ((start, end), idx) =>
      Interval(s"i$idx", start, end)
    }

    forAll(genIntervals) { intervals =>
      val selected = maxNonOverlappingIntervals(intervals)
      var i = 1
      while i < selected.length do {
        assert(selected(i).start >= selected(i - 1).end)
        i += 1
      }
      val inputIds = intervals.map(_.id).toSet
      assert(selected.forall(iv => inputIds.contains(iv.id)))

      var best = 0
      val masks = 1 << intervals.length
      var mask = 0
      while mask < masks do {
        val subset = intervals.zipWithIndex
          .filter { case (_, idx) => (mask & (1 << idx)) != 0 }
          .map(_._1)
          .sortBy(_.end)
        var feasible = true
        var k = 1
        while k < subset.length && feasible do {
          if subset(k).start < subset(k - 1).end then feasible = false
          k += 1
        }
        if feasible then best = math.max(best, subset.length)
        mask += 1
      }
      assertEquals(selected.length, best)
      true
    }
  }

  test(
    "canCompleteCircuit finds a valid start, reports -1 and rejects malformed input"
  ) {
    assertEquals(
      canCompleteCircuit(Vector(1, 2, 3, 4, 5), Vector(3, 4, 5, 1, 2)),
      3
    )
    assertEquals(canCompleteCircuit(Vector(2, 3, 4), Vector(3, 4, 3)), -1)
    assertEquals(canCompleteCircuit(Vector(5), Vector(5)), 0)
    assertEquals(canCompleteCircuit(Vector(1), Vector(2)), -1)
    assertEquals(canCompleteCircuit(Vector.empty, Vector.empty), 0)
    intercept[IllegalArgumentException] {
      canCompleteCircuit(Vector(1, 2), Vector(1))
    }
  }

  property(
    "canCompleteCircuit returns -1 exactly when total gas is insufficient and otherwise a valid tour"
  ) {
    val genStations = for {
      count <- Gen.choose(0, 8)
      gas <- Gen.listOfN(count, Gen.choose(0, 5))
      cost <- Gen.listOfN(count, Gen.choose(0, 5))
    } yield (gas.toVector, cost.toVector)

    forAll(genStations) { case (gas, cost) =>
      val n = gas.length
      val result = canCompleteCircuit(gas, cost)
      val totalGas = gas.map(_.toLong).sum
      val totalCost = cost.map(_.toLong).sum
      if totalGas < totalCost then assertEquals(result, -1)
      else if n == 0 then assertEquals(result, 0)
      else {
        assert(result >= 0 && result < n)
        var tank = 0L
        var i = 0
        while i < n do {
          val idx = (result + i) % n
          tank += gas(idx).toLong - cost(idx).toLong
          assert(tank >= 0L)
          i += 1
        }
      }
      true
    }
  }
}
