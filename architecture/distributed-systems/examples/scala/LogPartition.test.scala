package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class LogPartitionTest extends ScalaCheckSuite:

  test(
    "LogPartition high watermark isolates uncommitted entries from consumers"
  ) {
    val partition = LogPartition()
    for i <- 0 until 4 do assertEquals(partition.append("k1", s"msg$i"), i)
    assertEquals(partition.LEO, 4)

    partition.advanceHighWatermark(2)
    val consumed = partition.readConsumer(0)
    assertEquals(consumed.map(_.payload), Vector("msg0", "msg1"))
    assertEquals(consumed.map(_.offset), Vector(0, 1))
    assertEquals(partition.readConsumer(2), Vector.empty)

    partition.advanceHighWatermark(4)
    val newConsumed = partition.readConsumer(2)
    assertEquals(newConsumed.map(_.payload), Vector("msg2", "msg3"))
    assertEquals(newConsumed.map(_.offset), Vector(2, 3))
  }

  test(
    "LogPartition edge cases: clamping, regression, empty reads, negative slice offsets"
  ) {
    val partition = LogPartition()
    assertEquals(partition.LEO, 0)
    assertEquals(partition.highWatermark, 0)
    assertEquals(partition.readConsumer(0), Vector.empty)

    for i <- 0 until 4 do partition.append("k", s"m$i")
    partition.advanceHighWatermark(10)
    assertEquals(partition.highWatermark, 4)
    assertEquals(partition.readConsumer(4), Vector.empty)
    assertEquals(partition.readConsumer(9), Vector.empty)
    assertEquals(
      partition.readConsumer(1).map(_.payload),
      Vector("m1", "m2", "m3")
    )

    // High watermark can move backwards and negative values are clamped only by length.
    partition.advanceHighWatermark(2)
    assertEquals(partition.highWatermark, 2)
    assertEquals(partition.readConsumer(1).map(_.payload), Vector("m1"))
    partition.advanceHighWatermark(-1)
    assertEquals(partition.highWatermark, -1)
    assertEquals(partition.readConsumer(0), Vector.empty)

    // JS Array.slice semantics for negative offsets.
    partition.advanceHighWatermark(4)
    assertEquals(partition.readConsumer(-1).map(_.payload), Vector("m3"))
    assertEquals(
      partition.readConsumer(-4).map(_.payload),
      Vector("m0", "m1", "m2", "m3")
    )
    assertEquals(
      partition.readConsumer(-99).map(_.payload),
      Vector("m0", "m1", "m2", "m3")
    )
    partition.advanceHighWatermark(2)
    assertEquals(partition.readConsumer(-1), Vector.empty)
  }

  test(
    "hashPartitionKey maps keys deterministically and breaks per-key routing on resize"
  ) {
    val userKey = "user_order_99882"
    val original = hashPartitionKey(userKey, 4)
    val resized = hashPartitionKey(userKey, 6)
    assertNotEquals(original, resized)
    assertEquals(hashPartitionKey(userKey, 4), original)
    assert(original >= 0 && original < 4)
    assert(resized >= 0 && resized < 6)
    assertEquals(hashPartitionKey("anything", 1), 0)
    assertEquals(hashPartitionKey("", 3), 0)
    // Large unsigned hash must be reduced without a negative remainder.
    val keyLong = "zzzzzzzzzzzzzzzzzzzzzzzz"
    val p = hashPartitionKey(keyLong, 5)
    assert(p >= 0 && p < 5)
  }

  property(
    "LogPartition consumer sees exactly offsets below the clamped high watermark"
  ) {
    val genScenario =
      for
        n <- Gen.choose(0, 10)
        hw <- Gen.choose(0, 15)
        from <- Gen.choose(0, 15)
      yield (n, hw, from)
    forAll(genScenario) { case (n, hw, from) =>
      val partition = LogPartition()
      val expectedRecords =
        (0 until n).map(i => MessageRecord(i, "k", s"msg$i")).toVector
      for i <- 0 until n do
        assertEquals(partition.append("k", s"msg$i"), i)
        assertEquals(partition.LEO, i + 1)
      partition.advanceHighWatermark(hw)
      val clamped = math.min(hw, n)
      assertEquals(partition.highWatermark, clamped)
      val expected = expectedRecords.slice(from, clamped)
      assertEquals(partition.readConsumer(from), expected)
      assert(partition.records.toVector == expectedRecords)
    }
  }

  property("hashPartitionKey matches an independent unsigned-32-bit oracle") {
    val genKey = Gen
      .listOfN(8, Gen.choose(0, 25))
      .map(_.map(i => ('a' + i).toChar).mkString)
    forAll(genKey, Gen.choose(1, 64)) { (key, partitions) =>
      var hash = 0L
      for c <- key do hash = (hash * 31L + c.toInt) & 0xffffffffL
      val expected = (hash % partitions).toInt
      val actual = hashPartitionKey(key, partitions)
      assertEquals(actual, expected)
      assert(actual >= 0 && actual < partitions)
    }
  }
