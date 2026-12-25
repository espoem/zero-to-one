package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PointInTimeSuite extends ScalaCheckSuite:
  test("a restore stops just before the mistake"):
    val log =
      List(
        OplogEntry(1, "a", Some(10)),
        OplogEntry(2, "b", Some(20)),
        OplogEntry(3, "a", None)
      )
    val backup = Backup(Map("a" -> 10), started = 1, ended = 1)
    assertEquals(backup.restore(log, 2), Some(Map("a" -> 10, "b" -> 20)))
    assertEquals(backup.restore(log, 3), Some(Map("b" -> 20)))

  test("a backup that ended after the mistake cannot go back before it"):
    assertEquals(
      Backup(Map.empty, started = 3, ended = 5).restore(Nil, 4),
      None
    )

  property("a copy that took some time becomes correct with the oplog"):
    val change = Gen.zip(Gen.oneOf("a", "b", "c"), Gen.option(Gen.choose(0, 9)))
    val moments = Gen.listOfN(5, Gen.choose(0, 12)).map(_.sorted)
    forAll(Gen.listOf(change), moments) { (changes, moments) =>
      val log = changes.zipWithIndex.map { case ((key, value), n) =>
        OplogEntry(n + 1, key, value)
      }
      def stateAt(time: Int) = Backup(Map.empty, 0, 0).restore(log, time).get
      val reads = moments.slice(1, 4)
      // Each key is read at another moment, as in a real copy of a server in use.
      val documents = List("a", "b", "c").zip(reads).flatMap { (key, time) =>
        stateAt(time).get(key).map(key -> _)
      }
      val backup = Backup(documents.toMap, moments.head, reads.last)
      assertEquals(
        backup.restore(log, moments.last),
        Some(stateAt(moments.last))
      )
    }
