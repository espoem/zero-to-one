package fastapitrack

import fastapitrack.Quantile.{histogram, quantile}
import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class QuantileSuite extends ScalaCheckSuite:
  private val bounds = Vector(5, 10, 25, 50, 100)
  private val times = Gen.nonEmptyListOf(Gen.choose(1, 150))

  private def bucket(value: Double) = bounds.indexWhere(value <= _)

  property("the estimate is in the same bucket as the exact value"):
    forAll(times, Gen.choose(1, 100)): (values, percent) =>
      if values.nonEmpty && percent >= 1 then
        val exact = values.sorted.apply(
          math.ceil(percent * values.size / 100.0).toInt - 1
        )
        val estimate = quantile(bounds, histogram(bounds, values), percent).get
        if exact > 100 then assertEquals(estimate, 100.0)
        else assertEquals(bucket(estimate), bucket(exact))

  property("the counts of two processes can be added"):
    forAll(times, times): (one, two) =>
      val sum = histogram(bounds, one).zip(histogram(bounds, two)).map(_ + _)
      assertEquals(sum, histogram(bounds, one ++ two))

  test("the average of two percentiles is wrong"):
    def p95(values: List[Int]) =
      quantile(bounds, histogram(bounds, values), 95).getOrElse(0.0)
    val (quick, slow) = (List.fill(990)(4), List.fill(10)(100))
    assert((p95(quick) + p95(slow)) / 2 > 50)
    assert(p95(quick ++ slow) <= 5)
    assertEquals(quantile(bounds, histogram(bounds, Nil), 95), None)
