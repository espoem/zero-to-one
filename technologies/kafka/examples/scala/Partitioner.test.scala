package kafkatrack

import munit.ScalaCheckSuite
import org.apache.kafka.clients.producer.internals.BuiltInPartitioner
import org.apache.kafka.common.utils.Utils
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import java.nio.charset.StandardCharsets

class PartitionerSuite extends ScalaCheckSuite:
  private def bytes(text: String): Array[Byte] =
    text.getBytes(StandardCharsets.UTF_8)

  test("murmur2 reproduces the hash values from the Kafka test suite") {
    val vectors = Seq(
      "21" -> -973932308,
      "foobar" -> -790332482,
      "a-little-bit-long-string" -> -985981536,
      "a-little-bit-longer-string" -> -1486304829,
      "lkjh234lh9fiuh90y23oiuhsafujhadof229phr9h19h89h8" -> -58897971,
      "abc" -> 479470107
    )
    for (key, expected) <- vectors do
      assertEquals(murmur2(bytes(key)), expected, s"key=$key")
  }

  property(
    "signed and unsigned murmur2 agree when the partition count is a power of two"
  ) {
    forAll(
      Gen.listOfN(20, Gen.choose(0, 255).map(_.toByte)),
      Gen.choose(0, 10)
    ) { (key, exponent) =>
      val partitions = 1 << exponent
      assertEquals(
        unsignedMurmur2Partition(key.toArray, partitions),
        murmur2Partition(key.toArray, partitions)
      )
    }
  }

  test(
    "three client defaults send the same key to three different partitions"
  ) {
    val key = bytes("order-9")
    val chosen = Seq(
      murmur2Partition(key, 6),
      unsignedMurmur2Partition(key, 6),
      crc32Partition(key, 6)
    )
    assertEquals(
      chosen.distinct.size,
      3,
      s"chosen partitions: ${chosen.mkString(", ")}"
    )
  }

  test("adding partitions moves existing keys") {
    val moved = (0 until 1000).count { index =>
      val key = bytes(s"order-$index")
      murmur2Partition(key, 6) != murmur2Partition(key, 8)
    }
    assert(moved > 600, s"$moved of 1000 keys moved")
  }

  property(
    "murmur2 and murmur2Partition match the Java client on random keys"
  ) {
    forAll(
      Gen.listOfN(20, Gen.choose(0, 255).map(_.toByte)),
      Gen.choose(1, 1000)
    ) { (key, partitions) =>
      val data = key.toArray
      assertEquals(murmur2(data), Utils.murmur2(data))
      assertEquals(
        murmur2Partition(data, partitions),
        BuiltInPartitioner.partitionForKey(data, partitions)
      )
    }
  }
