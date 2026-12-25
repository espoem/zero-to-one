package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RetryableWritesSuite extends ScalaCheckSuite:
  test("a repeated write returns the first result and changes nothing"):
    val server = WriteServer()
    assertEquals(server.increment("a", 1, 10), 10L)
    assertEquals(server.increment("a", 1, 10), 10L)
    assertEquals(server.counter, 10L)

  test("a write that arrives after a newer one of the same session is refused"):
    val server = WriteServer()
    server.increment("a", 2, 1)
    interceptMessage[IllegalStateException]("TransactionTooOld")(
      server.increment("a", 1, 1)
    )

  test("a program that repeats a write with a new number counts twice"):
    val server = WriteServer()
    server.increment("a", 1, 10)
    server.increment("a", 2, 10)
    assertEquals(server.counter, 20L)

  property("lost replies do not change the total"):
    val step =
      Gen.zip(Gen.oneOf("a", "b"), Gen.choose(-1000L, 1000L), Gen.choose(1, 3))
    forAll(Gen.listOf(step)) { steps =>
      val server = WriteServer()
      val numbers = scala.collection.mutable.Map("a" -> 0, "b" -> 0)
      for (session, amount, copies) <- steps do
        numbers(session) += 1
        for _ <- 1 to copies do
          server.increment(session, numbers(session), amount)
      assertEquals(server.counter, steps.map(_(1)).sum)
    }
