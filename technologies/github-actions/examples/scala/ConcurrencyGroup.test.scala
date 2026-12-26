package githubactions

import org.scalacheck.Prop.forAll

class ConcurrencyGroupTest extends munit.ScalaCheckSuite:

  private def play(queue: Queue, runs: Int): ConcurrencyGroup =
    (1 to runs).foldLeft(ConcurrencyGroup(queue))(_.arrive(_))

  test("the default cancels only the older waiting run") {
    val group = play(Queue.Single(), 3)
    assertEquals(group.running, Some(1))
    assertEquals(group.pending, Vector(3))
    assertEquals(group.cancelled, Vector(2))
  }

  test("queue max cancels only what does not fit") {
    val group = play(Queue.Max(2), 4).leave.leave.leave
    assertEquals(group.finished, Vector(1, 2, 3))
    assertEquals(group.cancelled, Vector(4))
  }

  property("with the default queue, the newest run always gets its turn") {
    forAll { (arrivals: List[Boolean], cancel: Boolean) =>
      val start = (ConcurrencyGroup(Queue.Single(cancel)), 0)
      val (group, newest) = arrivals.foldLeft(start) {
        case ((group, newest), true)  => (group.arrive(newest + 1), newest + 1)
        case ((group, newest), false) => (group.leave, newest)
      }
      assertEquals(group.leave.leave.finished.lastOption.getOrElse(0), newest)
    }
  }
