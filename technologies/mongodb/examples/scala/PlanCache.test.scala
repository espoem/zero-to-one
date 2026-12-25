package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PlanCacheSuite extends ScalaCheckSuite:
  import How.*

  private val fewOpen = Map("state" -> 100, "customer" -> 20000)
  private val manyDone = Map("state" -> 19900, "customer" -> 20)

  private def after(times: Int, works: Map[String, Int]) =
    val cache = PlanCache()
    for _ <- 1 to times do cache.run("q", works)
    cache

  test(
    "a plan is used from the cache only after a second query has confirmed it"
  ):
    val cache = PlanCache()
    assertEquals(
      List.fill(3)(cache.run("q", fewOpen).how),
      List(Planned, Planned, Cached)
    )

  test("a plan that needs ten times more steps than expected is replaced"):
    val cache = after(2, fewOpen)
    assertEquals(
      cache.run("q", manyDone),
      PlanRun("customer", Replanned, 10 * 100 + 2 * 20)
    )
    assertEquals(cache.run("q", manyDone).how, Cached)

  test(
    "a cached plan may stay although another plan would be nine times faster"
  ):
    val cache = after(2, Map("a" -> 100, "b" -> 500))
    assertEquals(
      cache.run("q", Map("a" -> 900, "b" -> 100)),
      PlanRun("a", Cached, 900)
    )

  test("after one unusually cheap query some more queries are planned again"):
    val cache = after(1, Map("a" -> 10, "b" -> 900))
    val how = List.fill(6)(cache.run("q", Map("a" -> 100, "b" -> 900)).how)
    assertEquals(how, List.fill(5)(Planned) :+ Cached)

  property(
    "no query needs more than the limit of the cached plan and one new race"
  ):
    val steps = Gen.chooseNum(1, 500)
    forAll(Gen.nonEmptyListOf(Gen.zip(steps, steps))) { queries =>
      val cache = PlanCache()
      queries.foreach { (a, b) =>
        val limit = cache.entry("q").filter(_.active).fold(0)(_.works * 10)
        val run = cache.run("q", Map("a" -> a, "b" -> b))
        assert(run.steps <= limit + 2 * a.min(b))
      }
    }
