package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*

class TieredLogSuite extends ScalaCheckSuite:
  test("a local segment stays until its remote copy is complete") {
    val log = new TieredLog
    log.roll(100)
    log.stable(100)
    log.startCopy()
    assertEquals(log.startCopy(), None, "one copy at a time")
    assertEquals(log.expireLocal(), false, "the copy still runs")
    log.finishCopy()
    assertEquals(log.expireLocal(), true)
    assertEquals(log.source(50), "remote")
  }

  test("an open transaction keeps a segment on the local disk") {
    val log = new TieredLog
    log.roll(100)
    log.stable(99)
    assertEquals(log.startCopy(), None)
    assertEquals(log.expireLocal(), false)
  }

  property("every offset can be read after any order of steps") {
    val step: Gen[TieredLog => Unit] = Gen.oneOf(
      Gen.choose(1, 5).map(n => (log: TieredLog) => log.roll(n)),
      Gen.choose(0, 50).map(n => (log: TieredLog) => log.stable(n)),
      Gen.const((log: TieredLog) => { val _ = log.startCopy() }),
      Gen.const((log: TieredLog) => log.finishCopy()),
      Gen.const((log: TieredLog) => { val _ = log.expireLocal() })
    )
    val stepsGen = Gen.choose(0, 40).flatMap(n => Gen.listOfN(n, step))
    forAll(stepsGen) { steps =>
      val log = new TieredLog
      steps.foreach { run =>
        run(log)
        (0 until log.end).foreach { offset =>
          assertNotEquals(log.source(offset), "nowhere")
        }
      }
      true
    }
  }
