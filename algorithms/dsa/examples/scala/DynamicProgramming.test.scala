package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class DynamicProgrammingSuite extends ScalaCheckSuite {
  test("knapsack01 handles canonical, single-item and capacity edge cases") {
    assertEquals(knapsack01(Vector(2, 3, 4), Vector(3, 4, 5), 5), 7)
    assertEquals(knapsack01(Vector(2), Vector(3), 6), 3)
    assertEquals(knapsack01(Vector(2), Vector(3), 1), 0)
    assertEquals(knapsack01(Vector.empty, Vector.empty, 10), 0)
    assertEquals(knapsack01(Vector(5), Vector(10), 0), 0)
    assertEquals(knapsack01(Vector(0), Vector(5), 0), 5)
    intercept[IllegalArgumentException] {
      knapsack01(Vector(1), Vector.empty, 5)
    }
    intercept[IllegalArgumentException] {
      knapsack01(Vector(1), Vector(2), -1)
    }
    intercept[IllegalArgumentException] {
      knapsack01(Vector(-1), Vector(2), 5)
    }
  }

  property("knapsack01 matches exhaustive subset enumeration") {
    val genProblem = for {
      count <- Gen.choose(0, 9)
      weights <- Gen.listOfN(count, Gen.choose(1, 8))
      values <- Gen.listOfN(count, Gen.choose(-5, 25))
      capacity <- Gen.choose(0, 18)
    } yield (weights.toVector, values.toVector, capacity)

    forAll(genProblem) { case (weights, values, capacity) =>
      var best = 0
      val masks = 1 << weights.length
      var mask = 0
      while mask < masks do {
        var weightSum = 0
        var valueSum = 0
        var i = 0
        while i < weights.length do {
          if ((mask & (1 << i)) != 0) {
            weightSum += weights(i)
            valueSum += values(i)
          }
          i += 1
        }
        if weightSum <= capacity then best = math.max(best, valueSum)
        mask += 1
      }
      assertEquals(knapsack01(weights, values, capacity), best)
      true
    }
  }

  test("lengthOfLIS handles canonical, repeating, sorted and empty sequences") {
    assertEquals(lengthOfLIS(Vector(10, 9, 2, 5, 3, 7, 101, 18)), 4)
    assertEquals(lengthOfLIS(Vector(0, 1, 0, 3, 2, 3)), 4)
    assertEquals(lengthOfLIS(Vector(7, 7, 7, 7)), 1)
    assertEquals(lengthOfLIS(Vector(1, 2, 3, 4)), 4)
    assertEquals(lengthOfLIS(Vector(4, 3, 2, 1)), 1)
    assertEquals(lengthOfLIS(Vector.empty), 0)
  }

  property("lengthOfLIS matches the quadratic naive LIS oracle") {
    val genNumbers = for {
      count <- Gen.choose(0, 40)
      values <- Gen.listOfN(count, Gen.choose(-100, 100))
    } yield values.toVector

    forAll(genNumbers) { nums =>
      var expected = 0
      if nums.nonEmpty then {
        val dp = Array.fill[Int](nums.length)(1)
        var i = 0
        while i < nums.length do {
          var j = 0
          while j < i do {
            if nums(j) < nums(i) then dp(i) = math.max(dp(i), dp(j) + 1)
            j += 1
          }
          expected = math.max(expected, dp(i))
          i += 1
        }
      }
      assertEquals(lengthOfLIS(nums), expected)
      true
    }
  }

  test("tspHeldKarp handles canonical, small and invalid matrices") {
    val dist = Vector(
      Vector(0.0, 10.0, 15.0, 20.0),
      Vector(10.0, 0.0, 35.0, 25.0),
      Vector(15.0, 35.0, 0.0, 30.0),
      Vector(20.0, 25.0, 30.0, 0.0)
    )
    assertEquals(tspHeldKarp(dist), 80.0)
    assertEquals(tspHeldKarp(Vector.empty), 0.0)
    assertEquals(tspHeldKarp(Vector(Vector(0.0))), 0.0)
    val triangle = Vector(
      Vector(0.0, 1.0, 2.0),
      Vector(1.0, 0.0, 3.0),
      Vector(2.0, 3.0, 0.0)
    )
    assertEquals(tspHeldKarp(triangle), 6.0)
    intercept[IllegalArgumentException] {
      tspHeldKarp(Vector(Vector(0.0, 1.0), Vector(2.0)))
    }
  }

  property(
    "tspHeldKarp matches exhaustive tour enumeration for small asymmetric instances"
  ) {
    val genMatrix = for {
      n <- Gen.choose(0, 6)
      rows <- Gen.listOfN(n, Gen.listOfN(n, Gen.choose(0, 20)))
    } yield rows.map(_.map(_.toDouble).toVector).toVector

    def perms(xs: Vector[Int]): Vector[Vector[Int]] =
      if xs.length <= 1 then Vector(xs)
      else
        xs.indices.toVector.flatMap { i =>
          perms(xs.patch(i, Nil, 1)).map(p => xs(i) +: p)
        }

    forAll(genMatrix) { dist =>
      val n = dist.length
      val expected =
        if n <= 1 then 0.0
        else
          perms((1 until n).toVector).map { order =>
            var cost = dist(0)(order(0))
            var i = 1
            while i < order.length do {
              cost += dist(order(i - 1))(order(i))
              i += 1
            }
            cost + dist(order.last)(0)
          }.min
      assertEquals(tspHeldKarp(dist), expected)
      true
    }
  }
}
