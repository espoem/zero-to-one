package scalafp.examples

import cats.Monoid
import cats.effect.{IO, Ref}
import cats.effect.unsafe.implicits.global
import java.util.concurrent.Executors
import scalafp.lib.{
  CacheModel,
  CacheOp,
  CasCounter,
  JsonEncoder,
  MonoidOps,
  Payment,
  SingleFlightCache,
  TailRecOps
}

class LibraryAlgorithmsSuite extends munit.FunSuite:

  test("TailRecOps.factorial lowers direct recursion to a stack-safe loop") {
    assertEquals(TailRecOps.factorial(0), BigInt(1))
    assertEquals(TailRecOps.factorial(5), BigInt(120))
    assertEquals(TailRecOps.factorial(20), BigInt("2432902008176640000"))
  }

  test(
    "MonoidOps.combineAll folds in order and respects explicit Monoid overrides"
  ) {
    val sum = MonoidOps.combineAll(List(1, 2, 3, 4))
    assertEquals(sum, 10)

    val product = new Monoid[Int]:
      def empty: Int = 1
      def combine(x: Int, y: Int): Int = x * y
    val productResult = MonoidOps.combineAll(List(2, 3, 4))(using product)
    assertEquals(productResult, 24)
  }

  test(
    "JsonEncoder derives product and sum encodings through Mirror at compile time"
  ) {
    val card: JsonEncoder[Payment] = summon[JsonEncoder[Payment]]
    assertEquals(
      card.encode(Payment.Card("1234", true)),
      """{"last4":"1234","authorized":true}"""
    )
    assertEquals(
      card.encode(Payment.Wire("ref-7", 4200)),
      """{"reference":"ref-7","amountCents":4200}"""
    )
  }

  test(
    "CasCounter never loses an update under concurrent CAS retry contention"
  ) {
    val counter = CasCounter()
    val pool = Executors.newFixedThreadPool(4)
    try
      val tasks = (1 to 4).map: _ =>
        pool.submit(
          new Runnable:
            def run(): Unit =
              var i = 0
              while i < 1_000 do
                counter.increment()
                i += 1
        )
      tasks.foreach(_.get())
    finally pool.shutdown()
    assertEquals(counter.get(), 4_000L)
  }

  test(
    "SingleFlightCache caches success and resets to Idle after an errored fetch"
  ) {
    val cachedProgram = for
      cache <- Ref[IO].of(SingleFlightCache.Entry.Idle)
      calls <- Ref[IO].of(0)
      fetch = calls.update(_ + 1).as("payload")
      first <- SingleFlightCache.getOrCompute(cache, fetch)
      second <- SingleFlightCache.getOrCompute(cache, fetch)
      total <- calls.get
    yield (first, second, total)
    assertEquals(cachedProgram.unsafeRunSync(), ("payload", "payload", 1))

    val recoveryProgram = for
      cache <- Ref[IO].of(SingleFlightCache.Entry.Idle)
      calls <- Ref[IO].of(0)
      failed <- SingleFlightCache
        .getOrCompute(cache, IO.raiseError[String](RuntimeException("boom")))
        .attempt
      recovered <- SingleFlightCache.getOrCompute(
        cache,
        calls.update(_ + 1).as("ok")
      )
      entry <- cache.get
      total <- calls.get
    yield (failed.isLeft, recovered, entry, total)
    assertEquals(
      recoveryProgram.unsafeRunSync(),
      (true, "ok", SingleFlightCache.Entry.Ready("ok"), 1)
    )
  }

  test(
    "CacheModel.step and run apply cache commands in order against a pure Map model"
  ) {
    val (state, observed) = CacheModel.run(
      Map.empty,
      List(
        CacheOp.Put(1, "a"),
        CacheOp.Get(1),
        CacheOp.Delete(1),
        CacheOp.Get(1)
      )
    )
    assertEquals(state, Map.empty[Int, String])
    assertEquals(observed, List(Some("a"), None))
  }
