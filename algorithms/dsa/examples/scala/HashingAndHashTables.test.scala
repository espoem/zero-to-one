package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class HashingAndHashTablesSuite extends ScalaCheckSuite {
  test("Robin Hood hash table sets, retrieves, overwrites and backward-shift deletes keys") {
    val map = new RobinHoodHashTable[String, Int](8)
    map.set("apple", 100)
    map.set("banana", 200)
    map.set("cherry", 300)
    map.set("date", 400)

    assertEquals(map.get("apple"), Some(100))
    assertEquals(map.get("banana"), Some(200))
    assertEquals(map.get("cherry"), Some(300))
    assertEquals(map.get("date"), Some(400))
    assertEquals(map.get("elderberry"), None)
    assertEquals(map.size, 4)

    map.set("banana", 250)
    assertEquals(map.get("banana"), Some(250))
    assertEquals(map.size, 4)

    assert(map.delete("banana"))
    assert(!map.has("banana"))
    assertEquals(map.get("banana"), None)
    assertEquals(map.size, 3)
    assert(!map.delete("banana"))

    assertEquals(map.get("apple"), Some(100))
    assertEquals(map.get("cherry"), Some(300))
    assertEquals(map.get("date"), Some(400))
  }

  test("Robin Hood hash table resizes while preserving every entry") {
    val map = new RobinHoodHashTable[String, Int](4)
    val n = 500
    for (i <- 0 until n) map.set(s"key_$i", i * 10)
    assertEquals(map.size, n)
    assert(map.capacity >= 512)
    assert((map.capacity & (map.capacity - 1)) == 0)
    for (i <- 0 until n) assertEquals(map.get(s"key_$i"), Some(i * 10))
  }

  property("RobinHoodHashTable matches a mutable map model across collisions and resizes") {
    val keys = Vector("a", "b", "c", "d", "e", "f", "g", "h")
    val genOp = for {
      kind <- Gen.oneOf(0, 1, 2, 3)
      key <- Gen.oneOf(keys)
      value <- Gen.choose(-100, 100)
    } yield (kind, key, value)

    forAll(Gen.listOfN(200, genOp)) { ops =>
      val table = new RobinHoodHashTable[String, Int](2)
      val model = mutable.Map.empty[String, Int]
      for ((kind, key, value) <- ops) {
        kind match {
          case 0 | 1 =>
            table.set(key, value)
            model(key) = value
            assertEquals(table.get(key), Some(value))
            assertEquals(table.size, model.size)
          case 2 =>
            assertEquals(table.get(key), model.get(key))
            assertEquals(table.has(key), model.contains(key))
          case _ =>
            assertEquals(table.delete(key), model.remove(key).isDefined)
            assertEquals(table.has(key), model.contains(key))
            assertEquals(table.get(key), model.get(key))
            assertEquals(table.size, model.size)
        }
      }
      for (key <- keys) {
        assertEquals(table.get(key), model.get(key))
        assertEquals(table.has(key), model.contains(key))
      }
      assertEquals(table.size, model.size)
      assert((table.capacity & (table.capacity - 1)) == 0)
      assert(table.capacity >= 2)
      true
    }
  }

  test("rabinKarpSearch finds all overlapping matches and handles empty/long patterns") {
    assertEquals(rabinKarpSearch("AABAACAADAABAABA", "AABA"), Vector(0, 9, 12))
    assertEquals(rabinKarpSearch("aaaaa", "aa"), Vector(0, 1, 2, 3))
    assertEquals(rabinKarpSearch("abc", "abc"), Vector(0))
    assertEquals(rabinKarpSearch("abc", "abcd"), Vector.empty)
    assertEquals(rabinKarpSearch("abc", ""), Vector.empty)
    assertEquals(rabinKarpSearch("", "a"), Vector.empty)
    assertEquals(rabinKarpSearch("", ""), Vector.empty)
    assertEquals(rabinKarpSearch("abcdef", "gh"), Vector.empty)
  }

  property("rabinKarpSearch matches naive substring enumeration including overlaps") {
    def genString(maxLength: Int) = for {
      length <- Gen.choose(0, maxLength)
      chars <- Gen.listOfN(length, Gen.oneOf('A', 'B', 'C', 'D'))
    } yield chars.mkString

    forAll(genString(50), genString(8)) { (text, pattern) =>
      val actual = rabinKarpSearch(text, pattern)
      val expected =
        if (pattern.isEmpty || text.length < pattern.length) Vector.empty
        else
          (0 to text.length - pattern.length)
            .filter(i => text.substring(i, i + pattern.length) == pattern)
            .toVector
      assertEquals(actual, expected)
      true
    }
  }
}
