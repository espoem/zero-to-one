package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class IdempotentPartitionSuite extends ScalaCheckSuite:
  private def batch(
      baseSequence: Int,
      count: Int = 1,
      epoch: Int = 0
  ): ProduceBatch =
    ProduceBatch(1, epoch, baseSequence, count)

  property("any mix of retries leaves each record in the log exactly once") {
    forAll(Gen.listOf(Gen.choose(1, 4)), Gen.listOf(Gen.choose(0, 4))) {
      (rawSizes, rawRetries) =>
        val sizes = rawSizes.take(12)
        val retries = rawRetries.take(12)
        if sizes.nonEmpty then
          val partition = new IdempotentPartition()
          val sent = scala.collection.mutable.ArrayBuffer.empty[(Int, Int, Int)]
          var next = 0
          sizes.zipWithIndex.foreach { case (count, index) =>
            assertEquals(
              partition.append(batch(next, count)),
              AppendResult.Appended(next)
            )
            sent += ((next, count, next))
            next += count
            val retriedIndex = sent.size - 1 - retries.lift(index).getOrElse(0)
            if retriedIndex >= 0 then
              val retried = sent(retriedIndex)
              assertEquals(
                partition.append(batch(retried._1, retried._2)),
                AppendResult.Duplicate(retried._3)
              )
          }
          assertEquals(
            partition.log.map(_.sequence).toSeq,
            (0 until next).toSeq
          )
    }
  }

  test(
    "a retry older than the last five batches is refused, not recognised as a duplicate"
  ) {
    val partition = new IdempotentPartition()
    for sequence <- 0 until 6 do
      assertEquals(
        partition.append(batch(sequence)),
        AppendResult.Appended(sequence)
      )
    assertEquals(partition.append(batch(1)), AppendResult.Duplicate(1))
    assertEquals(partition.append(batch(0)), AppendResult.OutOfOrderSequence)
  }

  test("a gap is refused and a new epoch must start at sequence zero") {
    val partition = new IdempotentPartition()
    assertEquals(partition.append(batch(0)), AppendResult.Appended(0))
    assertEquals(partition.append(batch(2)), AppendResult.OutOfOrderSequence)
    assertEquals(
      partition.append(batch(1, 1, 1)),
      AppendResult.OutOfOrderSequence
    )
    assertEquals(partition.append(batch(0, 1, 1)), AppendResult.Appended(1))
    assertEquals(
      partition.append(batch(1, 1, 0)),
      AppendResult.InvalidProducerEpoch
    )
  }

  test(
    "a restarted producer gets a new producer ID, so its resend is stored twice"
  ) {
    val partition = new IdempotentPartition()
    assertEquals(partition.append(batch(0)), AppendResult.Appended(0))
    assertEquals(
      partition.append(batch(0).copy(producerId = 2)),
      AppendResult.Appended(1)
    )
    assertEquals(partition.log.size, 2)
  }

  test("sequence numbers wrap to zero after the largest int32") {
    val partition = new IdempotentPartition()
    assertEquals(
      partition.append(batch(Int.MaxValue)),
      AppendResult.Appended(0)
    )
    assertEquals(partition.append(batch(0)), AppendResult.Appended(1))
    assertEquals(partition.log.map(_.sequence).toSeq, Seq(Int.MaxValue, 0))
  }
