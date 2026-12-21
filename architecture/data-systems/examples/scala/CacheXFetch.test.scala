package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CacheXFetchTest extends munit.ScalaCheckSuite:

  test("demonstrates XFetch probabilistic early expiration preventing stampede") {
    val cache = new XFetchCache[String]()
    val now = 10000.0
    val ttl = 5000.0
    val delta = 100.0

    cache.set("product_42", "iPhone 18", ttl, delta, now)
    val entry = cache.get("product_42", 11000.0).get
    assertEquals(entry.value, "iPhone 18")
    assertEquals(entry.delta, delta)
    assertEquals(entry.expiryTime, 15000.0)

    assertEquals(cache.shouldRecompute(entry, 1.0, 11000.0, 0.5), false)
    assertEquals(cache.shouldRecompute(entry, 1.0, 14950.0, 0.5), true)
  }

  test(
    "edge and negative cases: hard expiry, zero delta, boundary RNG, clamping, and compute counter"
  ) {
    val cache = new XFetchCache[String]()
    assertEquals(cache.get("missing", 0.0), None)
    assertEquals(cache.dbQueryCount, 0)
    assertEquals(cache.computeValue("k"), "computed_value_for_k")
    assertEquals(cache.computeValue("k"), "computed_value_for_k")
    assertEquals(cache.dbQueryCount, 2)

    cache.set("k", "v", 5000.0, 100.0, 10000.0)
    val entry = cache.get("k", 99999.0).get
    assertEquals(entry.expiryTime, 15000.0)
    assertEquals(cache.shouldRecompute(entry, 1.0, 15000.0, 0.9999), true)
    assertEquals(cache.shouldRecompute(entry, 1.0, 15001.0, 0.9999), true)
    assertEquals(cache.shouldRecompute(entry, 1.0, 15000.0), true)

    assertEquals(cache.shouldRecompute(entry, 1.0, 14000.0, 0.0), false)
    assertEquals(cache.shouldRecompute(entry, 1.0, 14100.0, 0.0), true)
    assertEquals(cache.shouldRecompute(entry, 1.0, 14000.0, 1.0), false)
    assertEquals(cache.shouldRecompute(entry, 0.0, 14000.0, 0.5), false)

    val zeroDelta = CacheEntry("v", 0.0, 15000.0)
    assertEquals(cache.shouldRecompute(zeroDelta, 1.0, 14000.0, 0.5), false)
    assertEquals(cache.shouldRecompute(zeroDelta, 1.0, 15000.0, 0.5), true)

    val negativeRand = cache.shouldRecompute(entry, 1.0, 14100.0, -5.0)
    assertEquals(negativeRand, true)

    cache.set("k", "v2", 1000.0, 50.0, 20000.0)
    val replaced = cache.get("k", 25000.0).get
    assertEquals(replaced.value, "v2")
    assertEquals(replaced.delta, 50.0)
    assertEquals(replaced.expiryTime, 21000.0)
  }

  private val genXFetchQuery: Gen[(Double, Double, Double, Double)] =
    for
      delta <- Gen.choose(0, 500).map(_.toDouble)
      ttlRemaining <- Gen.choose(-100, 5000).map(_.toDouble)
      beta <- Gen.choose(0, 3).map(_.toDouble)
      rand <- Gen.choose(0, 10000).map(_.toDouble / 10000.0)
    yield (delta, ttlRemaining, beta, rand)

  property("shouldRecompute matches the XFetch formula oracle and hard-expiry invariant") {
    forAll(genXFetchQuery) { case (delta, ttlRemaining, beta, rand) =>
      val expiry = 20000.0
      val now = expiry - ttlRemaining
      val entry = CacheEntry("value", delta, expiry)
      val cache = new XFetchCache[String]()
      val actual = cache.shouldRecompute(entry, beta, now, Some(rand))

      val expected =
        if ttlRemaining <= 0.0 then true
        else
          val safeRand = math.max(rand, 0.0001)
          val earlyWindow = -beta * delta * math.log(safeRand)
          earlyWindow > ttlRemaining

      assertEquals(actual, expected)
      if ttlRemaining <= 0.0 then assertEquals(actual, true)
    }
  }

  property("set and get round-trip the entry metadata and expiry time") {
    forAll(
      Gen.choose(0, 5000),
      Gen.choose(0, 500),
      Gen.choose(0, 10000)
    ) { (ttl, delta, baseNow) =>
      val cache = new XFetchCache[String]()
      cache.set("key", "value", ttl.toDouble, delta.toDouble, baseNow.toDouble)
      val entry = cache.get("key", baseNow.toDouble + ttl.toDouble + 999.0).get
      assertEquals(entry.value, "value")
      assertEquals(entry.delta, delta.toDouble)
      assertEquals(entry.expiryTime, baseNow.toDouble + ttl.toDouble)
      assert(cache.shouldRecompute(entry, 1.0, entry.expiryTime, 0.9999))
      assert(cache.shouldRecompute(entry, 1.0, entry.expiryTime, 0.0))
      if ttl == 0 then assert(cache.shouldRecompute(entry, 1.0, baseNow.toDouble, 0.5))
    }
  }
