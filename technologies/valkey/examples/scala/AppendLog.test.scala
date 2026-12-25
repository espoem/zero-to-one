package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class AppendLogSuite extends ScalaCheckSuite:
  test("a power failure loses what was not synced"):
    val log = AppendLog()
    log.add("n", 1)
    log.sync()
    log.add("n", 1)
    log.crash()
    assertEquals(log.get("n"), 1)

  test("changes during a rewrite are kept, and the log is short"):
    val log = AppendLog()
    for _ <- 1 to 100 do log.add("n", 1)
    log.startRewrite()
    log.add("n", 1)
    log.sync()
    log.finishRewrite()
    assertEquals(log.entries, 1)
    log.crash()
    assertEquals(log.get("n"), 101)

  property("after a crash the log has exactly the synced changes"):
    val step = Gen.oneOf("add", "sync", "start", "finish", "crash")
    forAll(Gen.listOf(step)): steps =>
      val log = AppendLog()
      var synced = 0
      steps.foreach:
        case "add"  => log.add("n", 1)
        case "sync" =>
          log.sync()
          synced = log.get("n")
        case "start" =>
          log.startRewrite()
          synced = log.get("n")
        case "finish" => log.finishRewrite()
        case _        =>
          log.crash()
          assertEquals(log.get("n"), synced)
