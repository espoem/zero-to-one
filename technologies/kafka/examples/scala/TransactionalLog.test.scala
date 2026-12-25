package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class TransactionalLogSuite extends ScalaCheckSuite:
  private val stepsGen: Gen[List[(String, Int)]] =
    val producerId = Gen.oneOf(1, 2)
    val step = Gen.frequency(
      1 -> producerId.map(id => ("append", id)),
      2 -> producerId.map(id => ("send", id)),
      1 -> producerId.map(id => ("commit", id)),
      1 -> producerId.map(id => ("abort", id)),
      1 -> producerId.map(id => ("restart", id)),
      1 -> producerId.map(id => ("read", id))
    )
    Gen.choose(0, 60).flatMap(count => Gen.listOfN(count, step))

  test(
    "a transaction becomes visible as a whole when its commit marker is written"
  ) {
    val log = new TransactionalLog()
    val epoch = log.init(1)
    log.appendInTransaction(1, epoch, "a")
    log.appendInTransaction(1, epoch, "b")
    assertEquals(log.readCommitted(0), ReadResult(Vector.empty, 0))
    log.end(1, epoch, "commit")
    assertEquals(log.readCommitted(0), ReadResult(Vector("a", "b"), 3))
  }

  test("aborted records stay in the log and only read_committed skips them") {
    val log = new TransactionalLog()
    val epoch = log.init(1)
    log.appendInTransaction(1, epoch, "a")
    log.end(1, epoch, "abort")
    log.append("b")
    assertEquals(log.readUncommitted(0).values, Vector("a", "b"))
    assertEquals(log.readCommitted(0), ReadResult(Vector("b"), 3))
  }

  test("an open transaction holds back every later record of the partition") {
    val log = new TransactionalLog()
    val epoch = log.init(1)
    log.append("before")
    log.appendInTransaction(1, epoch, "open")
    log.append("after")
    assertEquals(log.readCommitted(0), ReadResult(Vector("before"), 1))
    log.end(1, epoch, "abort")
    assertEquals(log.readCommitted(1).values, Vector("after"))
  }

  test("a new instance aborts the open transaction and fences the old one") {
    val log = new TransactionalLog()
    val old = log.init(1)
    log.appendInTransaction(1, old, "a")
    val current = log.init(1)
    interceptMessage[IllegalArgumentException]("producer 1 is fenced") {
      log.appendInTransaction(1, old, "b")
    }
    interceptMessage[IllegalArgumentException]("producer 1 is fenced") {
      log.end(1, old, "commit")
    }
    log.appendInTransaction(1, current, "c")
    log.end(1, current, "commit")
    assertEquals(log.readCommitted(0).values, Vector("c"))
  }

  property(
    "a read_committed reader gets each committed record exactly once and in order"
  ) {
    forAll(stepsGen) { steps =>
      val log = new TransactionalLog()
      val epochs =
        scala.collection.mutable.Map(1 -> log.init(1), 2 -> log.init(2))
      val pending = scala.collection.mutable.Map(
        1 -> scala.collection.mutable.ArrayBuffer.empty[Int],
        2 -> scala.collection.mutable.ArrayBuffer.empty[Int]
      )
      val committed = scala.collection.mutable.ArrayBuffer.empty[Int]
      val seen = scala.collection.mutable.ArrayBuffer.empty[String]
      var position = 0
      def read(): Unit =
        val result = log.readCommitted(position)
        seen ++= result.values
        position = result.position
      steps.zipWithIndex.foreach { case ((action, id), index) =>
        val own = pending(id)
        if action == "append" then
          log.append(index.toString)
          committed += index
        else if action == "send" then
          log.appendInTransaction(id, epochs(id), index.toString)
          own += index
        else if action == "read" then read()
        else if action == "restart" then
          epochs(id) = log.init(id)
          own.clear()
        else if own.nonEmpty then
          log.end(id, epochs(id), action)
          if action == "commit" then committed ++= own
          own.clear()
      }
      for id <- Seq(1, 2) do log.init(id)
      read()
      assertEquals(seen.toSeq, committed.toSeq.sorted.map(_.toString))
    }
  }
