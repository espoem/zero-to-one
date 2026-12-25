package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class BucketsSuite extends ScalaCheckSuite:
  private def threeReviews =
    val store = BucketStore[Int](2)
    List(1, 2, 3).foreach(store.append("shoe", _))
    store

  test("a full bucket stays as it is, and the next item opens a new one"):
    assertEquals(
      threeReviews.bucketsOf("shoe").map(_.items),
      Vector(Vector(1, 2), Vector(3))
    )

  test("the newest items can come from two buckets"):
    assertEquals(threeReviews.newest("shoe", 2), List(3, 2))

  property("no item is lost, and no bucket is above the limit"):
    val entries = Gen.listOf(Gen.zip(Gen.oneOf("a", "b"), Gen.chooseNum(0, 99)))
    forAll(Gen.choose(1, 5), entries) { (limit, list) =>
      val store = BucketStore[Int](limit)
      list.foreach((key, item) => store.append(key, item))
      for key <- List("a", "b") do
        val buckets = store.bucketsOf(key)
        assertEquals(
          buckets.flatMap(_.items).toList,
          list.collect { case (`key`, item) => item }
        )
        assert(buckets.forall(b => b.count == b.items.size && b.count <= limit))
        assert(buckets.dropRight(1).forall(_.count == limit))
    }
