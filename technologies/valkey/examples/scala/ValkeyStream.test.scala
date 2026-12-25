package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class ValkeyStreamSuite extends ScalaCheckSuite:
  private def streamWith(count: Int, groups: String*): ValkeyStream =
    val stream = ValkeyStream()
    groups.foreach(stream.createGroup)
    (1 to count).foreach(i => stream.add(s"job-$i"))
    stream

  test(
    "consumers of one group share the entries, and each group gets all of them"
  ):
    val stream = streamWith(3, "mail", "stats")
    assertEquals(stream.readNew("mail", "a", 0, 2).map(_.id), List(1, 2))
    assertEquals(stream.readNew("mail", "b", 0, 2).map(_.id), List(3))
    assertEquals(stream.readNew("stats", "c", 0, 9).map(_.id), List(1, 2, 3))

  test(
    "an entry of a dead consumer goes to another one after the idle time"
  ):
    val stream = streamWith(1, "mail")
    stream.readNew("mail", "a", 0, 1)
    assertEquals(stream.claim("mail", "b", 999, 1000, 1), Nil)
    assertEquals(
      stream.claim("mail", "b", 1000, 1000, 1),
      List(Delivery(1, "job-1", 2))
    )

  test("a slow consumer and its successor both handle the entry"):
    val stream = streamWith(1, "mail")
    val handled = stream.readNew("mail", "slow", 0, 1) ++
      stream.claim("mail", "fast", 60, 60, 1)
    assertEquals(handled.length, 2)
    assert(stream.acknowledge("mail", 1))
    assert(
      !stream.acknowledge("mail", 1),
      "the second confirmation has no effect"
    )

  test("an entry is deleted when the last group has confirmed it"):
    val stream = streamWith(1, "mail", "stats")
    stream.readNew("mail", "a", 0, 1)
    assert(!stream.acknowledgeAndDelete("mail", 1), "stats has not read it")
    stream.readNew("stats", "b", 0, 1)
    assert(stream.acknowledgeAndDelete("stats", 1))
    assert(!stream.contains(1))

  test("trimming removes entries that somebody still has to handle"):
    val stream = streamWith(3, "mail")
    stream.readNew("mail", "a", 0, 1)
    stream.trim(1)
    assertEquals(stream.claim("mail", "b", 10, 0, 9), Nil, "entry 1 is lost")
    assertEquals(
      stream.readNew("mail", "b", 10, 9).map(_.id),
      List(3),
      "entry 2 was never delivered"
    )

  private val step = Gen.zip(
    Gen.oneOf("read", "claim", "finish", "crash"),
    Gen.oneOf("a", "b")
  )

  property("without trimming no entry is lost, whatever consumers do"):
    forAll(Gen.listOf(step)): steps =>
      val stream = streamWith(5, "mail")
      val held = mutable.HashMap("a" -> List.empty[Int], "b" -> Nil)
      val handled = mutable.HashSet.empty[Int]
      steps.zipWithIndex.foreach: (action, now) =>
        val (kind, consumer) = action
        kind match
          case "read" =>
            held(consumer) ++= stream
              .readNew("mail", consumer, now, 2)
              .map(_.id)
          case "claim" =>
            held(consumer) ++=
              stream.claim("mail", consumer, now, 5, 2).map(_.id)
          case "crash" => held(consumer) = Nil
          case _       =>
            held(consumer).headOption.foreach: id =>
              held(consumer) = held(consumer).tail
              handled += id
              stream.acknowledgeAndDelete("mail", id)
        for id <- 1 to 5 do
          assert(
            handled(id) || stream.contains(id) && stream.isNeededBy("mail", id)
          )
