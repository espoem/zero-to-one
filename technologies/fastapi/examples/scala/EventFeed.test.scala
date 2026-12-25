package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class EventFeedSuite extends ScalaCheckSuite:
  property(
    "a client that comes back gets every missed event once, or has to reload"
  ):
    forAll(Gen.choose(1, 5), Gen.choose(0, 12), Gen.choose(0, 15)):
      (size, published, seen) =>
        val feed = (1 to published).foldLeft(EventFeed[String](size)):
          (feed, id) => feed.publish(s"event $id")
        val missed = (seen + 1 to published)
          .map(id => FeedEvent(id, s"event $id"))
          .toVector
        val possible = seen <= published && missed.size <= size
        assertEquals(feed.after(seen), Option.when(possible)(missed))
