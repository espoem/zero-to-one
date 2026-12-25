package datasys

import datasys.DimensionHistory.*
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class DimensionHistoryTest extends munit.ScalaCheckSuite:

  private type Change = (String, Int)

  private def record(changes: Seq[Change]): Vector[DimensionVersion] =
    changes.foldLeft(Vector.empty[DimensionVersion]) { case (history, (value, at)) =>
      recordChange(history, value, at)
    }

  private val changes: Gen[List[Change]] =
    Gen
      .listOf(Gen.zip(Gen.oneOf("Brno", "Praha", "Plzen"), Gen.choose(0, 20)))
      .map(_.distinctBy(_._2).take(8))

  test("puts a late change between the versions that surround it") {
    assertEquals(
      record(Seq("Brno" -> 1, "Praha" -> 9, "Plzen" -> 5)),
      Vector(
        DimensionVersion("Brno", 1, Some(5)),
        DimensionVersion("Plzen", 5, Some(9)),
        DimensionVersion("Praha", 9, None)
      )
    )
  }

  test("dropping a change that repeats the value gives a wrong answer after a late change") {
    val facts = Seq("Brno" -> 1, "Brno" -> 5, "Praha" -> 3)
    val dropsRepeats = facts.foldLeft(Vector.empty[DimensionVersion]) {
      case (history, (value, at)) => mergeEqualVersions(recordChange(history, value, at))
    }
    assertEquals(versionAt(record(facts), 6).map(_.value), Some("Brno"))
    assertEquals(versionAt(dropsRepeats, 6).map(_.value), Some("Praha"))
  }

  property("the order of arrival does not change the history") {
    forAll(changes, Gen.long) { (list, seed) =>
      assertEquals(record(new scala.util.Random(seed).shuffle(list)), record(list))
    }
  }

  property("every time gives the value of the last change before it") {
    forAll(changes, Gen.choose(0, 22)) { (list, at) =>
      val expected = list.filter(_._2 <= at).sortBy(_._2).lastOption.map(_._1)
      val history = record(list)
      assertEquals(versionAt(history, at).map(_.value), expected)
      assertEquals(versionAt(mergeEqualVersions(history), at).map(_.value), expected)
    }
  }
