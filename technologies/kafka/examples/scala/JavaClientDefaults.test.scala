package kafkatrack

import munit.FunSuite
import org.apache.kafka.clients.producer.ProducerConfig

class JavaClientDefaultsSuite extends FunSuite:
  test(
    "the Java producer defaults favour durability and small batching delays"
  ) {
    val defaults = ProducerConfig.configDef().defaultValues()
    assertEquals(defaults.get("acks"), "all")
    assertEquals(defaults.get("enable.idempotence"), java.lang.Boolean.TRUE)
    assertEquals(
      defaults.get("max.in.flight.requests.per.connection"),
      java.lang.Integer.valueOf(5)
    )
    assertEquals(defaults.get("linger.ms"), java.lang.Long.valueOf(5L))
    assertEquals(defaults.get("batch.size"), java.lang.Integer.valueOf(16384))
    assertEquals(
      defaults.get("retries"),
      java.lang.Integer.valueOf(Int.MaxValue)
    )
    assertEquals(
      defaults.get("delivery.timeout.ms"),
      java.lang.Integer.valueOf(120000)
    )
    assertEquals(defaults.get("compression.type"), "none")
    assertEquals(
      defaults.get("max.request.size"),
      java.lang.Integer.valueOf(1048576)
    )
    assertEquals(
      defaults.get("buffer.memory"),
      java.lang.Long.valueOf(33554432L)
    )
    assertEquals(defaults.get("max.block.ms"), java.lang.Long.valueOf(60000L))
  }
