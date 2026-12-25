package kafkatrack

import munit.FunSuite
import org.apache.kafka.clients.consumer.{ConsumerRecord, MockConsumer}
import org.apache.kafka.clients.producer.MockProducer
import org.apache.kafka.common.TopicPartition
import org.apache.kafka.common.serialization.StringSerializer
import java.util.concurrent.ExecutionException
import scala.jdk.CollectionConverters.*

class ForwardOrdersSuite extends FunSuite:
  private val source = TopicPartition("orders", 0)

  private def consumerWith(values: String*): MockConsumer[String, String] =
    val consumer = MockConsumer[String, String]("earliest")
    consumer.assign(List(source).asJava)
    consumer.updateBeginningOffsets(
      Map(source -> java.lang.Long.valueOf(0L)).asJava
    )
    values.zipWithIndex.foreach { (value, offset) =>
      consumer.addRecord(
        ConsumerRecord("orders", 0, offset.toLong, "o-1", value)
      )
    }
    consumer

  private def producer(): MockProducer[String, String] =
    MockProducer(true, null, StringSerializer(), StringSerializer())

  private def committed(consumer: MockConsumer[String, String]): Option[Long] =
    Option(consumer.committed(Set(source).asJava).get(source)).map(_.offset)

  test("the records are written first and committed afterwards") {
    val consumer = consumerWith("created", "paid")
    val target = producer()
    assertEquals(forwardOnce(consumer, target, "copy"), 2)
    assertEquals(
      target.history.asScala.map(_.value).toList,
      List("created", "paid")
    )
    assertEquals(committed(consumer), Some(2L))
  }

  test("a failed write leaves the offset where it was") {
    val consumer = consumerWith("created")
    val target = producer()
    target.sendException = RuntimeException("broker is gone")
    intercept[RuntimeException](forwardOnce(consumer, target, "copy"))
    assertEquals(committed(consumer), None)
  }

  test("an error that arrives after send leaves the offset where it was") {
    val consumer = consumerWith("created")
    val target =
      new MockProducer(false, null, StringSerializer(), StringSerializer()):
        // The mock would mark the open records as written here.
        override def flush(): Unit =
          val _ = errorNext(RuntimeException("not enough replicas"))
    intercept[ExecutionException](forwardOnce(consumer, target, "copy"))
    assertEquals(committed(consumer), None)
  }
