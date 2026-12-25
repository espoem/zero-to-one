package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class SampledCacheSuite extends ScalaCheckSuite:
  import SampledCache.{decayFrequency, newKeyFrequency, touchFrequency}

  /** Always the same numbers, so that the tests do not depend on luck. */
  private def numbers(seed: Int): () => Double =
    var state = seed.toLong
    () =>
      state = state * 48271 % 2147483647
      state / 2147483647.0

  property("the pool keeps the best candidates and gives the best one first"):
    forAll(Gen.listOf(Gen.choose(0, 50))): scores =>
      val pool = EvictionPool(16)
      scores.zipWithIndex.foreach((score, i) => pool.offer(s"$i:$score", score))
      val taken = Iterator
        .continually(pool.take(_ => true))
        .takeWhile(_.isDefined)
        .flatten
        .map(_.split(":")(1).toInt)
        .toList
      assertEquals(taken, scores.sorted.reverse.take(16))

  test("the pool skips keys that were deleted in the meantime"):
    val pool = EvictionPool()
    pool.offer("gone", 100)
    pool.offer("here", 50)
    assertEquals(pool.take(_ == "here"), Some("here"))

  private val operation = Gen.zip(
    Gen.oneOf("get", "set", "delete"),
    Gen.oneOf("a", "b", "c", "d", "e", "f"),
    Gen.choose(0, 100)
  )

  property(
    "the cache never exceeds its capacity and returns what was stored"
  ):
    forAll(
      Gen.listOf(operation),
      Gen.oneOf(Policy.Lru, Policy.Lfu),
      Gen.choose(1, 1000000)
    ): (operations, policy, seed) =>
      var time = 0.0
      val cache = SampledCache[Int](4, numbers(seed), () => time, policy)
      val model = mutable.HashMap.empty[String, Int]
      operations.foreach: (kind, key, value) =>
        time += 1
        kind match
          case "set" =>
            cache
              .set(key, value)
              .foreach(evicted => assert(model.remove(evicted).isDefined))
            model(key) = value
          case "delete" =>
            assertEquals(cache.delete(key), model.remove(key).isDefined)
          case _ => assertEquals(cache.get(key), model.get(key))
        assertEquals(cache.size, model.size)
        assert(cache.size <= 4)

  /** Share of the evicted keys that belong to the older half. */
  private def precision(samples: Int): Double =
    var time = 0.0
    val cache =
      SampledCache[Int](1000, numbers(7), () => time, samples = samples)
    for i <- 0 until 1000 do
      time = i
      cache.set(s"old-$i", i)
    val right = (0 until 500).count: i =>
      time += 1
      cache.set(s"new-$i", i).map(_.split("-").toList) match
        case Some(List("old", number)) => number.toInt < 500
        case _                         => false
    right / 500.0

  test(
    "a few samples come close to exact LRU, and more samples come closer"
  ):
    val (one, five, ten) = (precision(1), precision(5), precision(10))
    assert(one < five && five < ten, s"$one $five $ten")
    assert(five > 0.8)
    assert(ten > 0.9)

  test("a key in the pool can be evicted although it was just read"):
    var time = 0.0
    // The first round samples only "a" and "b". The second one samples only "c".
    val picks = Iterator(0.0, 0.4) ++ Iterator.continually(0.9)
    val cache =
      SampledCache[Int](3, () => picks.next(), () => time, samples = 2)
    cache.set("a", 1)
    time = 1
    cache.set("b", 2)
    time = 100
    cache.set("c", 3)
    assertEquals(cache.set("d", 4), Some("a"))
    time = 101
    assertEquals(cache.get("b"), Some(2))
    assertEquals(cache.set("e", 5), Some("b"))

  /** How many of ten popular keys survive when 1000 other keys are read once.
    */
  private def survivors(policy: Policy): Int =
    var time = 0.0
    val cache = SampledCache[Int](100, numbers(11), () => time, policy)
    val popular = (0 until 10).map(i => s"popular-$i")
    for round <- 0 until 200; key <- popular do
      if cache.get(key).isEmpty then cache.set(key, round)
    for i <- 0 until 1000 do
      time += 0.01
      cache.set(s"export-$i", i)
    popular.count(cache.contains)

  test(
    "one long scan empties an LRU cache, but LFU keeps the popular keys"
  ):
    assertEquals(survivors(Policy.Lru), 0)
    assert(survivors(Policy.Lfu) >= 9)

  test(
    "the frequency counter grows with the square root of the accesses"
  ):
    val random = numbers(3)
    def average(accesses: Int): Double =
      val runs = Seq.fill(20):
        (1 to accesses).foldLeft(newKeyFrequency)((counter, _) =>
          touchFrequency(counter, random)
        )
      runs.sum / 20.0
    // A step from b to b + 1 above the start takes 10b + 1 accesses, so b steps take about 5b².
    for accesses <- Seq(100, 1000, 10000) do
      val expected = newKeyFrequency + math.sqrt(accesses / 5.0)
      assertEqualsDouble(average(accesses), expected, 2)
    assertEquals(touchFrequency(255, () => 0), 255)

  test(
    "an unused key loses one point per minute, and never falls below zero"
  ):
    assertEquals(decayFrequency(18, 0.9), 18)
    assertEquals(decayFrequency(18, 5), 13)
    assertEquals(decayFrequency(18, 100), 0)
    assertEquals(decayFrequency(18, 100, 0), 18)
