package kafkatrack

import java.time.Duration
import org.apache.kafka.clients.consumer.Consumer
import org.apache.kafka.clients.producer.{Producer, ProducerRecord}
import scala.jdk.CollectionConverters.*

/** Copies the records of one poll to `target` and commits only after every
  * record was written. After a failed write, close the consumer: a new one
  * starts at the last commit. Another call with the same consumer would skip
  * these records. The parameters are the interfaces, so a test can pass mocks.
  */
def forwardOnce(
    consumer: Consumer[String, String],
    producer: Producer[String, String],
    target: String
): Int =
  val records = consumer.poll(Duration.ofMillis(100)).asScala.toSeq
  val writes = records.map(record =>
    producer.send(ProducerRecord(target, record.key, record.value))
  )
  producer.flush()
  // `get` throws if a write failed. Then the commit below does not happen.
  writes.foreach(_.get())
  if records.nonEmpty then consumer.commitSync()
  records.length
