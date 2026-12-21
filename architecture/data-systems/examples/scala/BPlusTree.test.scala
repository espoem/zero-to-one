package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class BPlusTreeTest extends munit.ScalaCheckSuite:

  test("inserts and retrieves point keys across internal node splits") {
    val tree = new BPlusTree[Int, String](3)
    val entries = Vector(
      (10, "ten"),
      (20, "twenty"),
      (5, "five"),
      (15, "fifteen"),
      (25, "twenty-five"),
      (30, "thirty")
    )

    entries.foreach { case (key, value) => tree.insert(key, value) }

    entries.foreach { case (key, value) =>
      assertEquals(tree.get(key), Some(value))
    }
    assertEquals(tree.get(999), None)
  }

  test("executes sequential range scans via leaf sibling pointers") {
    val tree = new BPlusTree[Int, Int](4)
    for i <- 1 to 50 do tree.insert(i, i * 10)

    val range = tree.rangeScan(15, 25)
    assertEquals(range.length, 11)
    assertEquals(range.head, (15, 150))
    assertEquals(range.last, (25, 250))
    assertEquals(tree.rangeScan(25, 15), Vector.empty)
    assertEquals(tree.rangeScan(60, 70), Vector.empty)
  }

  test("updates existing keys in place and rejects invalid order") {
    val error = intercept[IllegalArgumentException] {
      new BPlusTree[Int, String](2)
    }
    assertEquals(error.getMessage, "B+Tree order must be at least 3")

    val tree = new BPlusTree[Int, String](3)
    tree.insert(1, "one")
    tree.insert(2, "two")
    tree.insert(3, "three")
    tree.insert(2, "TWO")

    assertEquals(tree.get(2), Some("TWO"))
    assertEquals(
      tree.rangeScan(1, 3),
      Vector((1, "one"), (2, "TWO"), (3, "three"))
    )

    val empty = new BPlusTree[Int, String](4)
    assertEquals(empty.get(0), None)
    assertEquals(empty.rangeScan(0, 10), Vector.empty)
  }

  property("arbitrary insertions maintain point lookup and full range scan consistency") {
    forAll(genKeys) { keys =>
      val tree = new BPlusTree[Int, Int](4)
      val model = scala.collection.mutable.Map.empty[Int, Int]
      keys.foreach { key =>
        tree.insert(key, key * 2)
        model(key) = key * 2
      }

      model.foreach { case (key, value) =>
        assertEquals(tree.get(key), Some(value))
      }

      val expectedRange = model.toVector
        .sortBy { case (key, _) => key }
        .map { case (key, value) => (key, value) }
      assertEquals(tree.rangeScan(-1000, 1000), expectedRange)
      assertEquals(tree.get(1001), None)
    }
  }

  property("range scans match the sorted model for arbitrary subranges and tree orders") {
    forAll(genRangeQuery) { case (keys, order, start, end) =>
      val tree = new BPlusTree[Int, Int](order)
      val model = scala.collection.mutable.Map.empty[Int, Int]
      keys.foreach { key =>
        tree.insert(key, key * 3)
        model(key) = key * 3
      }

      val expected = model.toVector
        .filter { case (key, _) => key >= start && key <= end }
        .sortBy { case (key, _) => key }
        .map { case (key, value) => (key, value) }
      assertEquals(tree.rangeScan(start, end), expected)
    }
  }

  private val genKeys: Gen[List[Int]] =
    for
      count <- Gen.choose(10, 100)
      keys <- Gen.listOfN(count, Gen.choose(-1000, 1000))
    yield keys

  private val genRangeQuery: Gen[(List[Int], Int, Int, Int)] =
    for
      count <- Gen.choose(0, 60)
      keys <- Gen.listOfN(count, Gen.choose(-50, 50))
      order <- Gen.choose(3, 6)
      start <- Gen.choose(-60, 60)
      end <- Gen.choose(-60, 60)
    yield (keys, order, start, end)
