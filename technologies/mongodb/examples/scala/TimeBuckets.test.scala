package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TimeBucketsSuite extends ScalaCheckSuite:
  private val hour = 3600
  private val double = Map("value" -> "double")

  test("a bucket holds at most 1000 measurements"):
    val values = (0 until 2500).map(Measurement("a", _, double))
    assertEquals(pack(values, hour).map(_.count), Vector(1000, 1000, 500))

  test(
    "a source that is always different makes one bucket for each measurement"
  ):
    assertEquals(
      pack((0 until 100).map(n => Measurement(s"a$n", n, double)), hour).size,
      100
    )

  test("null closes the bucket, but a missing field does not"):
    def values(other: Map[String, String]) =
      (0 until 100).map(n =>
        Measurement("a", n, if n % 2 == 0 then double else other)
      )
    assertEquals(pack(values(Map("value" -> "null")), hour).size, 100)
    assertEquals(pack(values(Map.empty), hour).size, 1)

  property("every measurement is in one bucket"):
    val types =
      Gen.oneOf(double, Map("value" -> "null"), Map.empty[String, String])
    val measurement =
      Gen
        .zip(Gen.oneOf("a", "b", "c"), Gen.choose(0, 10_000), types)
        .map(Measurement.apply)
    forAll(Gen.listOf(measurement)) { measurements =>
      assertEquals(pack(measurements, hour).map(_.count).sum, measurements.size)
    }
