package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CallsSuite extends ScalaCheckSuite:
  test("an answer after the timeout is ignored"):
    val (calls, id) = Calls().begin
    val (ended, known) = calls.finish(id)
    assert(known)
    assert(!ended.finish(id)._2)

  test("an old answer does not end a new call"):
    val (calls, old) = Calls().begin
    val (empty, lost) = calls.disconnect
    assertEquals(lost, Set(old))
    assert(!empty.begin._1.finish(old)._2)

  // 0 is a new call, -1 a lost connection, and the rest are answers.
  property("each call ends exactly once"):
    forAll(Gen.listOf(Gen.choose(-1, 20))) { actions =>
      val (calls, ends) = (actions :+ -1).foldLeft((Calls(), List.empty[Int])) {
        case ((calls, ends), 0)  => (calls.begin._1, ends)
        case ((calls, ends), -1) =>
          val (next, lost) = calls.disconnect
          (next, ends ++ lost)
        case ((calls, ends), id) =>
          val (next, known) = calls.finish(id)
          (next, if known then id :: ends else ends)
      }
      assertEquals(ends.sorted, (1 to calls.lastId).toList)
    }
