package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class BacktrackingAndDivideConquerSuite extends ScalaCheckSuite {
  test(
    "totalNQueens counts base cases and canonical boards and rejects negative n"
  ) {
    assertEquals(totalNQueens(0), 1)
    assertEquals(totalNQueens(1), 1)
    assertEquals(totalNQueens(2), 0)
    assertEquals(totalNQueens(3), 0)
    assertEquals(totalNQueens(4), 2)
    assertEquals(totalNQueens(8), 92)
    intercept[IllegalArgumentException] {
      totalNQueens(-1)
    }
  }

  test(
    "karatsubaMultiply handles zero, small values, powers of ten and negative signs"
  ) {
    assertEquals(karatsubaMultiply(BigInt(0), BigInt(0)), BigInt(0))
    assertEquals(karatsubaMultiply(BigInt(123), BigInt(0)), BigInt(0))
    assertEquals(karatsubaMultiply(BigInt(7), BigInt(-9)), BigInt(-63))
    assertEquals(karatsubaMultiply(BigInt(-12), BigInt(34)), BigInt(-408))
    assertEquals(karatsubaMultiply(BigInt(10), BigInt(10)), BigInt(100))
    assertEquals(karatsubaMultiply(BigInt(100), BigInt(10)), BigInt(1000))
    assertEquals(
      karatsubaMultiply(BigInt(999999999), BigInt(999999999)),
      BigInt("999999998000000001")
    )
    val a = BigInt("12345678901234567890")
    val b = BigInt("98765432109876543210")
    assertEquals(karatsubaMultiply(a, b), a * b)
    val c = BigInt("1234567890123456789012345678901234567890")
    val d = BigInt("9876543210987654321098765432109876543210")
    assertEquals(karatsubaMultiply(c, d), c * d)
  }

  property(
    "karatsubaMultiply equals native BigInt multiplication for signed arbitrary-size values"
  ) {
    val genBig = for {
      digits <- Gen.choose(1, 35)
      first <- Gen.choose(1, 9)
      rest <- Gen.listOfN(digits - 1, Gen.choose(0, 9))
    } yield BigInt((first :: rest).mkString)
    val genSmall = Gen.choose(-20, 20).map(BigInt(_))
    val genSigned = Gen.oneOf(genSmall, genBig, genBig.map(-_))
    forAll(genSigned, genSigned) { (x, y) =>
      assertEquals(karatsubaMultiply(x, y), x * y)
      true
    }
  }

  test(
    "closestPairDistance handles fewer than two points, duplicates and known geometry"
  ) {
    assert(closestPairDistance(Vector.empty).isInfinite)
    assert(closestPairDistance(Vector((1.0, 2.0))).isInfinite)
    assertEquals(closestPairDistance(Vector((1.0, 2.0), (1.0, 2.0))), 0.0)
    val points =
      Vector((0.0, 0.0), (5.0, 1.0), (2.0, 2.0), (2.1, 2.1), (9.0, 9.0))
    assert(math.abs(closestPairDistance(points) - math.hypot(0.1, 0.1)) < 1e-12)
    val collinear = Vector((-3.0, -4.0), (-3.0, 5.0), (0.0, 0.0), (3.0, 4.0))
    assert(math.abs(closestPairDistance(collinear) - 5.0) < 1e-12)
  }

  property("closestPairDistance matches the quadratic brute-force oracle") {
    val genPoint = for {
      x <- Gen.choose(-50, 50)
      y <- Gen.choose(-50, 50)
    } yield (x.toDouble, y.toDouble)
    val genPoints = for {
      count <- Gen.choose(0, 24)
      points <- Gen.listOfN(count, genPoint)
    } yield points.toVector

    forAll(genPoints) { points =>
      val actual = closestPairDistance(points)
      if points.length < 2 then assert(actual.isInfinite)
      else {
        var brute = Double.PositiveInfinity
        var i = 0
        while i < points.length do {
          var j = i + 1
          while j < points.length do {
            val dx = points(i)._1 - points(j)._1
            val dy = points(i)._2 - points(j)._2
            brute = math.min(brute, math.hypot(dx, dy))
            j += 1
          }
          i += 1
        }
        assert(math.abs(actual - brute) < 1e-9)
      }
      true
    }
  }
}
