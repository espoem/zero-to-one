package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class QueuesAndMinStackSuite extends ScalaCheckSuite {
  test("HeadIndexQueue compacts at the head >= 32 and half-full threshold") {
    val q = new HeadIndexQueue[Int]()
    (0 until 64).foreach(q.enqueue)
    assertEquals(q.length, 64)

    var i = 0
    while (i < 31) {
      assertEquals(q.dequeue(), Some(i))
      i += 1
    }
    assertEquals(q.moved, 0)
    assertEquals(q.length, 33)
    assertEquals(q.dequeue(), Some(31))
    assertEquals(q.moved, 32)
    assertEquals(q.length, 32)

    assertEquals(q.dequeue(), Some(32))
    assertEquals(q.moved, 32)
    for (value <- 33 until 64) assertEquals(q.dequeue(), Some(value))
    assertEquals(q.dequeue(), None)
    assertEquals(q.length, 0)
  }

  property("HeadIndexQueue matches a FIFO model and moves at most one element per dequeue") {
    val genOps = Gen
      .choose(0, 600)
      .flatMap(n => Gen.listOfN(n, Gen.option(Gen.choose(-50, 50))))
    forAll(genOps) { ops =>
      val q = new HeadIndexQueue[Int]()
      val model = mutable.Queue.empty[Int]
      var dequeues = 0
      for (op <- ops) {
        op match {
          case Some(x) =>
            q.enqueue(x)
            model.enqueue(x)
          case None =>
            dequeues += 1
            val expected = if (model.nonEmpty) Some(model.dequeue()) else None
            assertEquals(q.dequeue(), expected)
        }
        assertEquals(q.length, model.length)
      }
      assert(q.moved <= dequeues, s"moved ${q.moved} > dequeues $dequeues")
      true
    }
  }
}
