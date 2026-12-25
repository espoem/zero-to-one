package kafkatrack.streams

import java.time.{Duration, Instant}
import java.util.Properties
import munit.ScalaCheckSuite
import org.apache.kafka.common.serialization.{
  Serdes,
  StringDeserializer,
  StringSerializer
}
import org.apache.kafka.streams.{
  KeyValue,
  StreamsBuilder,
  StreamsConfig,
  Topology,
  TopologyConfig,
  TopologyTestDriver
}
import org.apache.kafka.streams.errors.TopologyException
import org.apache.kafka.streams.kstream.*
import org.apache.kafka.streams.state.BuiltInDslStoreSuppliers
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.jdk.CollectionConverters.*
import scala.util.Using

/** Runs topologies with the official library, but without a broker. */
class StreamsSuite extends ScalaCheckSuite:
  private type Record =
    (topic: String, key: String, value: String, second: Long)

  private val config = Properties()
  config.put(StreamsConfig.APPLICATION_ID_CONFIG, "test")
  config.put(StreamsConfig.BOOTSTRAP_SERVERS_CONFIG, "localhost:1")
  config.put(
    StreamsConfig.DEFAULT_KEY_SERDE_CLASS_CONFIG,
    classOf[Serdes.StringSerde]
  )
  config.put(
    StreamsConfig.DEFAULT_VALUE_SERDE_CLASS_CONFIG,
    classOf[Serdes.StringSerde]
  )
  config.put(
    StreamsConfig.DSL_STORE_SUPPLIERS_CLASS_CONFIG,
    classOf[BuiltInDslStoreSuppliers.InMemoryDslStoreSuppliers]
  )
  config.put(
    StreamsConfig.ENSURE_EXPLICIT_INTERNAL_RESOURCE_NAMING_CONFIG,
    true
  )

  /** Sends the records in order and returns everything that reaches `output`.
    */
  private def run(
      topology: Topology,
      output: String,
      records: Seq[Record]
  ): Vector[(String, String)] =
    Using.resource(TopologyTestDriver(topology, config)) { driver =>
      for record <- records do
        driver
          .createInputTopic(
            record.topic,
            StringSerializer(),
            StringSerializer()
          )
          .pipeInput(
            record.key,
            record.value,
            Instant.ofEpochSecond(record.second)
          )
      driver
        .createOutputTopic(output, StringDeserializer(), StringDeserializer())
        .readKeyValuesToList()
        .asScala
        .map(pair => pair.key -> pair.value)
        .toVector
    }

  private val orderCounts =
    OrderCounts.topology(config, "orders", "city", "minute")

  private def order(city: String, second: Long): Record =
    (topic = "orders", key = "o", value = city, second = second)

  test("a late order changes the total but not the closed minute") {
    val records = Seq(
      order("Brno", 10),
      order("Brno", 20),
      order("Brno", 70),
      order("Brno", 59)
    )
    assertEquals(
      run(orderCounts, "city", records),
      Vector("Brno" -> "1", "Brno" -> "2", "Brno" -> "3", "Brno" -> "4")
    )
    assertEquals(run(orderCounts, "minute", records), Vector("Brno@0" -> "2"))
  }

  property("our windowed count gives the same final results as the library") {
    val orders = Gen.listOf(
      Gen.zip(Gen.oneOf("Brno", "Praha"), Gen.choose(0L, 400L)).map(order(_, _))
    )
    forAll(orders) { records =>
      val ours = kafkatrack.WindowedCount(size = 60, grace = 10)
      val expected = records.flatMap { record =>
        ours.add(record.value, record.second)
        ours.takeClosed()
      }
      assertEquals(
        run(orderCounts, "minute", records).sorted,
        expected
          .map(w => s"${w.key}@${w.start * 1000}" -> w.count.toString)
          .toVector
          .sorted
      )
    }
  }

  private def topology(build: StreamsBuilder => Unit): Topology =
    val builder = StreamsBuilder()
    build(builder)
    builder.build()

  test("a stream-table join uses the table value of this moment") {
    val joined = topology { builder =>
      val prices = builder.table[String, String]("prices")
      builder
        .stream[String, String]("sales")
        .join(prices, (sale: String, price: String) => s"$sale for $price")
        .to("out")
    }
    val records = Seq[Record](
      ("sales", "tea", "early", 1),
      ("prices", "tea", "40", 2),
      ("sales", "tea", "first", 3),
      ("prices", "tea", "45", 4),
      ("sales", "tea", "second", 5)
    )
    assertEquals(
      run(joined, "out", records),
      Vector("tea" -> "first for 40", "tea" -> "second for 45")
    )
  }

  test(
    "a left join of two streams reports a missing partner after the window"
  ) {
    val joined = topology { builder =>
      builder
        .stream[String, String]("orders")
        .leftJoin(
          builder.stream[String, String]("payments"),
          (order: String, payment: String) => s"$order+$payment",
          JoinWindows.ofTimeDifferenceWithNoGrace(Duration.ofSeconds(10))
        )
        .to("out")
    }
    val start = Seq[Record](
      ("orders", "o-1", "order", 0),
      ("orders", "o-2", "order", 1),
      ("payments", "o-2", "paid", 5)
    )
    assertEquals(run(joined, "out", start), Vector("o-2" -> "order+paid"))
    val later: Record = ("orders", "o-3", "order", 60)
    assertEquals(
      run(joined, "out", start :+ later),
      Vector("o-2" -> "order+paid", "o-1" -> "order+null")
    )
  }

  test("a customer who moves is subtracted from the old city") {
    val counts = topology { builder =>
      builder
        .table[String, String]("customers")
        .groupBy((customer, city) => KeyValue.pair(city, customer))
        .count()
        .toStream()
        .mapValues(_.toString)
        .to("out")
    }
    val records = Seq[Record](
      ("customers", "c-1", "Brno", 1),
      ("customers", "c-2", "Brno", 2),
      ("customers", "c-1", "Praha", 3)
    )
    assertEquals(
      run(counts, "out", records),
      Vector("Brno" -> "1", "Brno" -> "2", "Brno" -> "1", "Praha" -> "1")
    )
  }

  test("a missing name is found only if the builder knows the configuration") {
    def unnamedCount(builder: StreamsBuilder): Topology =
      builder.stream[String, String]("orders").groupByKey().count()
      builder.build()

    unnamedCount(StreamsBuilder())
    val error = intercept[TopologyException] {
      unnamedCount(StreamsBuilder(TopologyConfig(StreamsConfig(config))))
    }
    assert(error.getMessage.contains("has not been named"))
  }

  test("two counts share one repartition topic if it has a name") {
    def topics(grouped: Grouped[String, String]): Int =
      val built = topology { builder =>
        val byCity = builder
          .stream[String, String]("orders")
          .map((order, city) => KeyValue.pair(city, order))
          .groupByKey(grouped)
        byCity.count()
        byCity
          .windowedBy(TimeWindows.ofSizeWithNoGrace(Duration.ofMinutes(1)))
          .count()
      }
      "Sink: .*-repartition".r.findAllIn(built.describe().toString).size

    assertEquals(topics(Grouped.as("by-city")), 1)
    assertEquals(topics(Grouped.`with`(Serdes.String(), Serdes.String())), 2)
  }

  test("the defaults favour simple operation over safety") {
    val defaults = StreamsConfig.configDef().defaultValues().asScala
    assertEquals(
      defaults("processing.guarantee").toString,
      "at_least_once"
    )
    assertEquals(defaults("num.standby.replicas").toString, "0")
    assertEquals(defaults("num.stream.threads").toString, "1")
    assertEquals(defaults("group.protocol").toString, "classic")
    assertEquals(defaults("commit.interval.ms").toString, "30000")
    assertEquals(defaults("statestore.cache.max.bytes").toString, "10485760")
  }
