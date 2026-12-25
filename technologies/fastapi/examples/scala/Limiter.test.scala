package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class LimiterSuite extends ScalaCheckSuite:
  private val steps = Gen.listOf(Gen.option(Gen.choose(0, 9)))

  property("tasks start in order, and no place stays free while a task waits"):
    forAll(Gen.choose(1, 4), steps): (limit, list) =>
      list.foldLeft((Limiter(limit), 0)): (current, step) =>
        val (state, arrived) = current
        val present = state.active ++ state.waiting
        val next = step match
          case None => (state.enter(arrived + 1), arrived + 1)
          case Some(i) if present.nonEmpty =>
            (state.leave(present(i % present.size)), arrived)
          case _ => current
        assert(next._1.active.size <= limit)
        assert(next._1.waiting.isEmpty || next._1.active.size == limit)
        assert(next._1.waiting.forall(w => next._1.active.forall(_ < w)))
        next
      ()

  test("a task that gives up does not take a place from the next one"):
    val state = List(1, 2, 3).foldLeft(Limiter(1))(_.enter(_)).leave(2)
    assertEquals((state.active, state.waiting), (Vector(1), Vector(3)))
    assertEquals(state.leave(1).active, Vector(3))
