package kafkatrack

import java.util.concurrent.TimeUnit
import munit.ScalaCheckSuite
import org.apache.kafka.common.metrics.{
  MetricConfig,
  Metrics,
  Quota,
  QuotaViolationException
}
import org.apache.kafka.common.metrics.stats.Rate
import org.apache.kafka.server.quota.QuotaUtils
import org.scalacheck.Gen
import org.scalacheck.Prop.*

class QuotaMeterSuite extends ScalaCheckSuite:
  test("a short burst is free, a lasting rate above the quota is delayed") {
    val meter = new QuotaMeter(1000)
    assertEquals(meter.record(10_000, 0), 0L)
    assertEquals(
      meter.record(1000, 0),
      1000L,
      "now 11,000 bytes stand in a window of 10 seconds"
    )
  }

  property(
    "a client with small requests that waits as told keeps to its quota after the free start"
  ) {
    val sizes =
      Gen.choose(1, 200).flatMap(n => Gen.listOfN(n, Gen.choose(1L, 1000L)))
    forAll(sizes) { requests =>
      val meter = new QuotaMeter(1000)
      var now = 0L
      var sent = 0L
      requests.forall { bytes =>
        now += meter.record(bytes, now)
        sent += bytes
        // The free start is ten seconds. Rounding costs at most half a millisecond per request.
        sent <= 10_000L + now + requests.length
      }
    }
  }

  test("with large requests a client stays above its quota although it waits") {
    val meter = new QuotaMeter(1000)
    var now = 0L
    for _ <- 0 until 100 do
      now += meter.record(30_000, now)
      now += meter.record(10_000, now)
    val average = (100 * 40_000).toDouble / (now.toDouble / 1000.0)
    assert(
      average > 1300,
      s"$average bytes per second with a quota of 1000"
    )
  }

  property("every delay is the one that the broker's own code computes") {
    val request = Gen.zip(Gen.choose(1L, 30_000L), Gen.choose(0L, 4000L))
    forAll(Gen.listOf(request)) { requests =>
      val meter = new QuotaMeter(1000)
      val broker = kafkaMeter(1000)
      var now = 0L
      requests.foreach { (bytes, pause) =>
        now += pause
        assertEquals(meter.record(bytes, now), broker(bytes, now), requests)
      }
    }
  }

  /** The same three classes that the broker uses for a byte quota. */
  private def kafkaMeter(quota: Double): (Long, Long) => Long =
    val metrics = new Metrics()
    val sensor = metrics.sensor("produce")
    val config = new MetricConfig()
      .timeWindow(1, TimeUnit.SECONDS)
      .samples(11)
      .quota(new Quota(quota, true))
    sensor.add(metrics.metricName("byte-rate", "produce"), new Rate(), config)
    (bytes, now) =>
      try
        sensor.record(bytes.toDouble, now, true)
        0L
      catch
        case violation: QuotaViolationException =>
          QuotaUtils.throttleTime(violation, now)
