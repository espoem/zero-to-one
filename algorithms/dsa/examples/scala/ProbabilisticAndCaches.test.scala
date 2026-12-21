package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ProbabilisticAndCachesSuite extends ScalaCheckSuite {
  test(
    "BloomFilter guarantees zero false negatives and rejects invalid dimensions"
  ) {
    val bf = new BloomFilter(1000, 7)
    val items = Vector("apple", "banana", "cherry", "date", "elderberry")
    for item <- items do bf.add(item)
    for item <- items do assert(bf.has(item))
    assertEquals(bf.has("non_existent_key_xyz"), false)
    assertEquals(bf.m, 1000)
    assertEquals(bf.k, 7)
    intercept[IllegalArgumentException] {
      new BloomFilter(0, 3)
    }
    intercept[IllegalArgumentException] {
      new BloomFilter(64, -1)
    }
  }

  property(
    "BloomFilter never reports a false negative for arbitrary added items"
  ) {
    val genItem = for {
      length <- Gen.choose(1, 20)
      chars <- Gen.listOfN(length, Gen.oneOf('a', 'b', 'c', '0', '1'))
    } yield chars.mkString
    val genItems = for {
      count <- Gen.choose(1, 30)
      items <- Gen.listOfN(count, genItem)
    } yield items

    forAll(genItems) { items =>
      val bf = new BloomFilter(2000, 7)
      items.foreach(bf.add)
      items.foreach(item => assert(bf.has(item)))
      true
    }
  }

  test(
    "LRUCache performs canonical access promotion, eviction and update ordering"
  ) {
    val lru = new LRUCache[String, Int](2)
    lru.put("a", 1)
    lru.put("b", 2)
    assertEquals(lru.get("a"), Some(1)) // 'a' is now most recent, 'b' is LRU
    lru.put("c", 3) // evicts 'b'
    assertEquals(lru.get("b"), None)
    assertEquals(lru.get("a"), Some(1))
    assertEquals(lru.get("c"), Some(3))
    assertEquals(lru.size, 2)

    lru.put("a", 10) // update existing and promote
    assertEquals(lru.size, 2)
    assertEquals(lru.get("a"), Some(10))
    lru.put("d", 4) // 'c' is LRU
    assertEquals(lru.get("c"), None)
    assertEquals(lru.get("a"), Some(10))
    assertEquals(lru.get("d"), Some(4))

    val single = new LRUCache[Int, Int](1)
    single.put(1, 1)
    single.put(2, 2)
    assertEquals(single.get(1), None)
    assertEquals(single.get(2), Some(2))
    intercept[IllegalArgumentException] {
      new LRUCache[Int, Int](0)
    }
  }

  property("LRUCache matches a mutable Map plus recency-order model") {
    val genOp = for {
      kind <- Gen.choose(0, 1)
      key <- Gen.choose(0, 4)
      value <- Gen.choose(-10, 10)
    } yield (kind, key, value)
    val genScenario = for {
      capacity <- Gen.choose(1, 4)
      count <- Gen.choose(0, 60)
      ops <- Gen.listOfN(count, genOp)
    } yield (capacity, ops)

    forAll(genScenario) { case (capacity, ops) =>
      val cache = new LRUCache[Int, Int](capacity)
      var model = Map.empty[Int, Int]
      var order = Vector.empty[Int] // MRU first
      for (kind, key, value) <- ops do {
        if kind == 0 then {
          assertEquals(cache.get(key), model.get(key))
          if model.contains(key) then order = key +: order.filterNot(_ == key)
        } else {
          cache.put(key, value)
          model = model.updated(key, value)
          order = key +: order.filterNot(_ == key)
          if order.length > capacity then {
            val evicted = order.last
            order = order.dropRight(1)
            model = model.removed(evicted)
          }
        }
        assertEquals(cache.size, model.size)
      }
      for key <- 0 until 5 do assertEquals(cache.get(key), model.get(key))
      true
    }
  }

  test(
    "reservoirSample handles small streams, injected randomness and invalid k"
  ) {
    val stream = (0 until 10).toVector
    assertEquals(reservoirSample(stream, 3, () => 0.0), Vector(9, 1, 2))
    assertEquals(reservoirSample(stream, 3, () => 0.999999), Vector(0, 1, 2))
    assertEquals(reservoirSample(Vector(1, 2), 5, () => 0.5), Vector(1, 2))
    assertEquals(reservoirSample(Vector(1, 2), 2, () => 0.5), Vector(1, 2))
    assertEquals(reservoirSample(stream, 0, () => 0.5), Vector.empty)
    assert(reservoirSample(stream, 5).distinct.length == 5)
    intercept[IllegalArgumentException] {
      reservoirSample(stream, -1)
    }
  }

  property(
    "reservoirSample returns exactly min(k, n) distinct stream elements"
  ) {
    val genSample = for {
      n <- Gen.choose(0, 30)
      k <- Gen.choose(0, 35)
      seed <- Gen.choose(0L, Long.MaxValue)
    } yield (n, k, seed)

    forAll(genSample) { case (n, k, seed) =>
      val stream = (1 to n).toVector
      val rng = new scala.util.Random(seed)
      val sample = reservoirSample(stream, k, () => rng.nextDouble())
      assertEquals(sample.length, math.min(k, n))
      assertEquals(sample.distinct.length, sample.length)
      assert(sample.forall(x => x >= 1 && x <= n))
      true
    }
  }
}
