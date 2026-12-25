package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RefreshSessionSuite extends ScalaCheckSuite:
  private val Grace = 2
  private val steps = Gen.listOf(Gen.zip(Gen.choose(0, 3), Gen.choose(0, 4)))

  property("no token works at two moments further apart than the grace time"):
    forAll(steps): list =>
      list.foldLeft((RefreshSession(0), 0, Map.empty[Int, Int])):
        (state, step) =>
          val (session, before, firstUse) = state
          val (back, wait) = step
          val now = before + wait
          val used = 1.max(session.newest - back)
          session.refresh(used, now, Grace) match
            case (after, None) =>
              assert(after.revoked)
              (after, now, firstUse)
            case (after, Some(_)) =>
              assert(!session.revoked)
              assert(now - firstUse.getOrElse(used, now) <= Grace)
              (after, now, Map(used -> now) ++ firstUse)
      ()

  test(
    "a lost answer can be repeated, but a stolen old token ends the session"
  ):
    val (session, _) = RefreshSession(0).refresh(1, 10, Grace)
    assertEquals(session.refresh(1, 11, Grace)._2, Some(2))
    val (revoked, next) = session.refresh(1, 20, Grace)
    assertEquals(next, None)
    assertEquals(revoked.refresh(2, 21, Grace)._2, None)
