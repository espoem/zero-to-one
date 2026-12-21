package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RpcAndDetectorsTest extends ScalaCheckSuite:
  test("Idempotency table ensures single execution across retried RPCs") {
    var balance = 1000
    val server = new IdempotentRpcServer[Map[String, Int], Map[String, Int]](req => {
      balance += req("amount")
      Map("balance" -> balance)
    })
    val call1 = server.execute("client_A", 1, Map("amount" -> 500))
    assertEquals(call1.res("balance"), 1500)
    assertEquals(call1.replayed, false)
    assertEquals(server.totalExecutions, 1)
    val call2 = server.execute("client_A", 1, Map("amount" -> 500))
    assertEquals(call2.res("balance"), 1500)
    assertEquals(call2.replayed, true)
    assertEquals(server.totalExecutions, 1)
    val call3 = server.execute("client_A", 2, Map("amount" -> 100))
    assertEquals(call3.res("balance"), 1600)
    assertEquals(call3.replayed, false)
    assertEquals(server.totalExecutions, 2)
  }

  test("Jitter backoff spreads retry delays within bounds") {
    val sleep0 = fullJitterBackoff(0, 100, 1000, () => 0.5)
    val sleep3 = fullJitterBackoff(3, 100, 1000, () => 0.5)
    assert(sleep0 <= 100)
    assert(sleep3 <= 800)
    val decorr1 = decorrelatedJitterBackoff(200, 100, 5000, () => 0.5)
    assert(decorr1 >= 100 && decorr1 <= 600)
  }

  test("Phi-Accrual detector scales suspicion smoothly with elapsed delay") {
    val detector = new PhiAccrualFailureDetector(10)
    val samples = Seq(98, 102, 100, 95, 105, 99, 101, 100, 97, 103)
    var clock = 1000.0
    detector.heartbeat(clock)
    samples.foreach { interval =>
      clock += interval
      detector.heartbeat(clock)
    }
    assertEquals(detector.phi(clock), 0.0)
    val phiSmall = detector.phi(clock + 120)
    val phiHigh = detector.phi(clock + 500)
    assert(phiSmall < phiHigh, s"Expected phiSmall ($phiSmall) < phiHigh ($phiHigh)")
    assert(phiHigh > 3.0, s"Expected phiHigh ($phiHigh) > 3.0")
  }

  property("full jitter backoff stays bounded by its exponential cap") {
    forAll(Gen.choose(0, 20), Gen.choose(0, 1000)) { (attempt, unit) =>
      val randomValue = unit / 1000.0
      val value = fullJitterBackoff(attempt, 100, 5000, () => randomValue)
      val maxWait = math.min(5000.0, 100.0 * math.pow(2.0, attempt.toDouble))
      assert(value >= 0 && value <= maxWait.toInt)
    }
  }
