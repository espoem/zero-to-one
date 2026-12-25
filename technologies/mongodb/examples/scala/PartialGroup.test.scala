package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PartialGroupSuite extends ScalaCheckSuite:
  import PartialGroup.{merge, part}

  test("the average of averages is wrong, the merged sum and count are right"):
    val parts = List(part(List.fill(3)("Brno" -> 10)), part(List("Brno" -> 50)))
    assertEquals(parts.map(_("Brno").average).sum / 2, 30.0)
    assertEquals(merge(parts)("Brno").average, 20.0)

  test("a group that exists on one shard only is kept"):
    val merged = merge(List(part(List("Brno" -> 1)), part(List("Praha" -> 2))))
    assertEquals(merged.keySet, Set("Brno", "Praha"))

  property("any split into shards gives the result of one server"):
    val row = Gen.zip(Gen.oneOf("a", "b", "c"), Gen.chooseNum(-100, 100))
    forAll(Gen.listOf(Gen.listOf(row))) { shards =>
      assertEquals(merge(shards.map(part)), part(shards.flatten))
    }
