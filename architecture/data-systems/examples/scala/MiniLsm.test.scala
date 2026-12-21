package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.collection.mutable

class MiniLsmTest extends munit.ScalaCheckSuite:

  test("handles memtable flush, tombstones, and point lookups") {
    val lsm = new MiniLSM(3)

    lsm.put("k1", "v1")
    lsm.put("k2", "v2")
    lsm.put("k3", "v3")

    assertEquals(lsm.memtable.size, 0)
    assertEquals(lsm.sstables.length, 1)
    assertEquals(lsm.get("k1"), Some("v1"))
    assertEquals(lsm.get("k2"), Some("v2"))
    assertEquals(lsm.get("k3"), Some("v3"))

    lsm.put("k1", "v1_updated")
    lsm.delete("k2")
    lsm.put("k4", "v4")

    assertEquals(lsm.sstables.length, 2)
    assertEquals(lsm.get("k1"), Some("v1_updated"))
    assertEquals(lsm.get("k2"), None)
    assertEquals(lsm.get("k4"), Some("v4"))
    assertEquals(lsm.sstables.head.entries.map(_.key), Vector("k1", "k2", "k4"))
  }

  test("purges dead tombstones and merges files during compaction") {
    val lsm = new MiniLSM(2)
    lsm.put("a", "apple")
    lsm.put("b", "banana")
    lsm.delete("b")
    lsm.put("c", "cherry")

    assertEquals(lsm.sstables.length, 2)
    assertEquals(lsm.get("b"), None)

    lsm.compact()
    assertEquals(lsm.sstables.length, 1)
    assertEquals(
      lsm.sstables.head.entries,
      Vector(
        SstableEntry("a", Some("apple")),
        SstableEntry("c", Some("cherry"))
      )
    )
  }

  test(
    "edge and negative cases: empty flushes, single SSTable compaction, and all-tombstone compaction"
  ) {
    val lsm = new MiniLSM(2)
    lsm.flush()
    assertEquals(lsm.sstables, Nil)
    lsm.compact()
    assertEquals(lsm.sstables, Nil)

    lsm.put("a", "1")
    lsm.put("b", "2")
    val single = lsm.sstables
    lsm.compact()
    assertEquals(lsm.sstables, single)

    lsm.delete("a")
    lsm.delete("b")
    assertEquals(lsm.sstables.length, 2)
    lsm.compact()
    assertEquals(lsm.sstables.length, 1)
    assertEquals(lsm.sstables.head.entries, Vector.empty)
    assertEquals(lsm.get("a"), None)
    assertEquals(lsm.get("b"), None)
  }

  test(
    "delete missing key creates a tombstone that shadows older values, and threshold one flushes immediately"
  ) {
    val lsm = new MiniLSM(2)
    lsm.put("x", "old")
    lsm.put("y", "keep")
    assertEquals(lsm.get("x"), Some("old"))

    lsm.delete("x")
    lsm.flush()
    assertEquals(lsm.get("x"), None)
    assertEquals(lsm.get("y"), Some("keep"))

    val single = new MiniLSM(1)
    single.put("only", "value")
    assertEquals(single.memtable.size, 0)
    assertEquals(single.sstables.length, 1)
    assertEquals(single.get("only"), Some("value"))
    assertEquals(single.get("missing"), None)

    val filter = new SimpleBloomFilter(64)
    val keys = Vector("alpha", "beta", "gamma", "delta", "")
    keys.foreach(filter.add)
    keys.foreach(key => assert(filter.mightContain(key)))
    assert(filter.bits.length == 8)
  }

  test("rejects non-positive Bloom filter size") {
    val error = intercept[IllegalArgumentException] {
      new SimpleBloomFilter(0)
    }
    assertEquals(error.getMessage, "Bloom filter size must be positive")
  }

  private val genKey: Gen[String] =
    for
      length <- Gen.choose(1, 3)
      chars <- Gen.listOfN(length, Gen.alphaLowerChar)
    yield chars.mkString

  private val genValue: Gen[String] =
    for
      length <- Gen.choose(1, 5)
      chars <- Gen.listOfN(length, Gen.alphaUpperChar)
    yield chars.mkString

  private val genOperation: Gen[(Boolean, String, String)] =
    for
      isPut <- Gen.oneOf(true, false)
      key <- genKey
      value <- genValue
    yield (isPut, key, value)

  private val genOperations: Gen[List[(Boolean, String, String)]] =
    for
      count <- Gen.choose(10, 60)
      operations <- Gen.listOfN(count, genOperation)
    yield operations

  property(
    "arbitrary series of puts and deletes match a reference map after flush and compaction"
  ) {
    forAll(genOperations) { operations =>
      val lsm = new MiniLSM(4)
      val model = mutable.Map.empty[String, String]
      val touchedKeys = mutable.Set.empty[String]

      operations.foreach { case (isPut, key, value) =>
        touchedKeys += key
        if isPut then
          lsm.put(key, value)
          model(key) = value
        else
          lsm.delete(key)
          model.remove(key)
      }

      lsm.flush()
      lsm.compact()

      model.foreach { case (key, value) =>
        assertEquals(lsm.get(key), Some(value))
      }
      touchedKeys.foreach { key =>
        if !model.contains(key) then assertEquals(lsm.get(key), None)
      }

      assertEquals(lsm.sstables.length, 1)
      val compacted = lsm.sstables.head
      assertEquals(compacted.entries.map(_.key), compacted.entries.map(_.key).sorted)
      assert(compacted.entries.forall(_.value.isDefined))
      compacted.entries.foreach { entry =>
        assertEquals(entry.value, model.get(entry.key))
        assert(compacted.filter.mightContain(entry.key))
      }
    }
  }
