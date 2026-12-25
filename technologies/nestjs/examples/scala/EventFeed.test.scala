package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class EventFeedSuite extends ScalaCheckSuite:
  private def feed(run: Int, keep: Int, n: Int) =
    (1 to n).foldLeft(EventFeed[Int](run, keep))(_.publish(_))

  test("after a restart, old IDs mean nothing"):
    assertEquals(feed(run = 2, keep = 10, n = 3).resume(1, 2), None)

  private val sizes = for
    n <- Gen.choose(0, 30)
    seen <- Gen.choose(0, n)
    keep <- Gen.choose(1, 10)
  yield (n, seen, keep)

  property("a client never has a gap without knowing it"):
    forAll(sizes) { (n, seen, keep) =>
      feed(1, keep, n).resume(1, seen) match
        case None         => assert(n - seen > keep)
        case Some(missed) =>
          assertEquals(missed.map(_._2), (seen + 1 to n).toVector)
    }
