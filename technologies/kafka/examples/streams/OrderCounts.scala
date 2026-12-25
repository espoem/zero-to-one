package kafkatrack.streams

import java.time.Duration
import java.util.Properties
import org.apache.kafka.common.serialization.Serdes
import org.apache.kafka.common.utils.Bytes
import org.apache.kafka.streams.{
  KafkaStreams,
  KeyValue,
  StreamsBuilder,
  StreamsConfig,
  Topology,
  TopologyConfig
}
import org.apache.kafka.streams.kstream.*
import org.apache.kafka.streams.kstream.Suppressed.BufferConfig
import org.apache.kafka.streams.state.{KeyValueStore, WindowStore}

/** Counts orders per city: in total, and per minute with one final result for
  * each minute.
  */
object OrderCounts:
  private val strings = Serdes.String()
  private val longs = Serdes.Long()

  /** The input has the order ID as its key and the city as its value. The
    * builder needs the configuration too, or it does not check the names.
    */
  def topology(
      config: Properties,
      orders: String,
      perCity: String,
      perMinute: String
  ): Topology =
    val builder = StreamsBuilder(TopologyConfig(StreamsConfig(config)))
    val byCity = builder
      .stream(orders, Consumed.`with`(strings, strings))
      .map(
        (orderId, city) => KeyValue.pair(city, orderId),
        Named.as("key-by-city")
      )
      .groupByKey(Grouped.`with`("by-city", strings, strings))

    byCity
      .count(
        Named.as("count-total"),
        Materialized
          .as[String, java.lang.Long, KeyValueStore[Bytes, Array[Byte]]](
            "total"
          )
          .withKeySerde(strings)
          .withValueSerde(longs)
      )
      .toStream(Named.as("total-changes"))
      .mapValues((count: java.lang.Long) => count.toString, Named.as("text"))
      .to(perCity, Produced.`with`(strings, strings).withName("send-total"))

    val minute =
      TimeWindows.ofSizeAndGrace(Duration.ofMinutes(1), Duration.ofSeconds(10))
    byCity
      .windowedBy(minute)
      .count(
        Named.as("count-minute"),
        Materialized
          .as[String, java.lang.Long, WindowStore[Bytes, Array[Byte]]]("minute")
          .withKeySerde(strings)
          .withValueSerde(longs)
      )
      .suppress(
        Suppressed
          .untilWindowCloses(BufferConfig.unbounded())
          .withName("wait-for-end")
      )
      .toStream(Named.as("minute-results"))
      .map(
        (window, count) =>
          KeyValue.pair(
            s"${window.key}@${window.window.start}",
            count.toString
          ),
        Named.as("minute-text")
      )
      .to(perMinute, Produced.`with`(strings, strings).withName("send-minute"))
    builder.build()

/** Arguments: bootstrap server, application ID, state directory, and the input,
  * total and minute topics.
  */
@main def runOrderCounts(
    server: String,
    application: String,
    stateDir: String,
    orders: String,
    perCity: String,
    perMinute: String
): Unit =
  val config = Properties()
  config.put(StreamsConfig.BOOTSTRAP_SERVERS_CONFIG, server)
  config.put(StreamsConfig.APPLICATION_ID_CONFIG, application)
  config.put(StreamsConfig.STATE_DIR_CONFIG, stateDir)
  config.put(
    StreamsConfig.PROCESSING_GUARANTEE_CONFIG,
    StreamsConfig.EXACTLY_ONCE_V2
  )
  config.put(StreamsConfig.GROUP_PROTOCOL_CONFIG, "streams")
  config.put(
    StreamsConfig.ENSURE_EXPLICIT_INTERNAL_RESOURCE_NAMING_CONFIG,
    true
  )

  val topology = OrderCounts.topology(config, orders, perCity, perMinute)
  val streams = KafkaStreams(topology, config)
  streams.setStateListener((now, _) => println(s"state $now"))
  sys.addShutdownHook(streams.close(Duration.ofSeconds(10)))
  streams.start()
