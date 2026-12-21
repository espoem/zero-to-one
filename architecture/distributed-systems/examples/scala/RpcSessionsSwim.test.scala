package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RpcSessionsSwimTest extends ScalaCheckSuite:

  private val lossyDupNet = Net(loss = 0.3, dup = 0.2, maxDelay = 8)

  test("CounterServer: no dedupe executes duplicates; dedupe executes once") {
    val none = CounterServer(DedupeMode.NoDedupe)
    assertEquals(none.handle(Req(1, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(none.handle(Req(1, 1, 0)).value, ReplyValue.Counter(2L))
    assertEquals(none.executions, 2L)
    assertEquals(none.counter, 2L)
    assertEquals(none.tableSize(), 0)

    val dedupe = CounterServer(DedupeMode.Dedupe)
    assertEquals(dedupe.handle(Req(1, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(dedupe.handle(Req(1, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(dedupe.handle(Req(1, 2, 1)).value, ReplyValue.Counter(2L))
    assertEquals(dedupe.executions, 2L)
    assertEquals(dedupe.counter, 2L)
    assertEquals(dedupe.tableSize(), 2)
  }

  test(
    "CounterServer: naive GC re-executes delayed duplicate; watermark returns STALE"
  ) {
    val naive = CounterServer(DedupeMode.DedupeGcNaive)
    assertEquals(naive.handle(Req(1, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(naive.handle(Req(1, 2, 1)).value, ReplyValue.Counter(2L))
    // Seq 1 was garbage-collected after ack=1, so a delayed duplicate re-executes.
    assertEquals(naive.handle(Req(1, 1, 1)).value, ReplyValue.Counter(3L))
    assertEquals(naive.executions, 3L)
    assertEquals(naive.tableSize(), 2) // keys 2 and re-executed 1

    val wm = CounterServer(DedupeMode.DedupeGcWatermark)
    assertEquals(wm.handle(Req(1, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(wm.handle(Req(1, 2, 1)).value, ReplyValue.Counter(2L))
    assertEquals(wm.handle(Req(1, 1, 1)).value, ReplyValue.Stale)
    assertEquals(wm.executions, 2L)
    assertEquals(wm.counter, 2L)
    assertEquals(wm.tableSize(), 1) // key 2 cached, key 1 GC'd
    // Already-acknowledged seq 0 is stale too, even though never executed.
    assertEquals(wm.handle(Req(1, 0, 1)).value, ReplyValue.Stale)
    assertEquals(wm.executions, 2L)
  }

  test(
    "CounterServer: watermark does not GC unacknowledged entries and GC only on execute"
  ) {
    val wm = CounterServer(DedupeMode.DedupeGcWatermark)
    // seq 0 <= initial watermark 0 -> STALE before any execute
    assertEquals(wm.handle(Req(9, 0, 0)).value, ReplyValue.Stale)
    assertEquals(wm.executions, 0L)

    assertEquals(wm.handle(Req(9, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(wm.handle(Req(9, 1, 0)).value, ReplyValue.Counter(1L))
    assertEquals(wm.tableSize(), 1)
    assertEquals(wm.executions, 1L)

    // ack=3 with seq=2 garbage-collects seq 1..3, including the current seq 2.
    assertEquals(wm.handle(Req(9, 2, 3)).value, ReplyValue.Counter(2L))
    assertEquals(wm.tableSize(), 0)
    assertEquals(wm.handle(Req(9, 1, 3)).value, ReplyValue.Stale)
    assertEquals(wm.handle(Req(9, 2, 3)).value, ReplyValue.Stale)
    assertEquals(wm.executions, 2L)
  }

  test(
    "runRpc: no dedupe re-executes; dedupe executes exactly once across 200 seeds"
  ) {
    val noDedupe = runRpc(DedupeMode.NoDedupe, 50, lossyDupNet, seed = 7)
    assertEquals(noDedupe.completed, 50)
    assert(
      noDedupe.server.executions > 50,
      s"executions ${noDedupe.server.executions}"
    )

    for seed <- 1 to 200 do
      val r = runRpc(DedupeMode.Dedupe, 40, lossyDupNet, seed)
      assertEquals(r.completed, 40, s"seed $seed")
      assertEquals(r.server.executions, 40L, s"seed $seed")
      assertEquals(r.server.counter, 40L, s"seed $seed")
  }

  test(
    "runRpc: negative naive GC can violate at-most-once; watermark preserves it and bounds table"
  ) {
    val aggressive = Net(loss = 0.2, dup = 0.5, maxDelay = 30)
    var violations = 0
    for seed <- 1 to 200 do
      val r = runRpc(DedupeMode.DedupeGcNaive, 40, aggressive, seed)
      if r.server.executions > 40 then violations += 1
    assert(
      violations > 0,
      "delayed duplicate past its ack must be able to run twice"
    )

    for seed <- 1 to 200 do
      val r = runRpc(DedupeMode.DedupeGcWatermark, 40, aggressive, seed)
      assertEquals(r.server.executions, 40L, s"seed $seed")
      assert(
        r.server.tableSize() <= 2,
        s"seed $seed table size ${r.server.tableSize()}"
      )
  }

  test("runRpc: deterministic replay for identical seed") {
    val first =
      runRpc(DedupeMode.DedupeGcWatermark, 25, lossyDupNet, seed = 123)
    val second =
      runRpc(DedupeMode.DedupeGcWatermark, 25, lossyDupNet, seed = 123)
    assertEquals(first.completed, second.completed)
    assertEquals(first.sent, second.sent)
    assertEquals(first.server.executions, second.server.executions)
    assertEquals(first.server.counter, second.server.counter)
    assertEquals(first.server.tableSize(), second.server.tableSize())
  }

  property(
    "CounterServer dedupe: replicates the first execution result for every repeated key"
  ) {
    val genReq =
      for
        client <- Gen.choose(0, 1)
        seq <- Gen.choose(0, 4)
        ack <- Gen.choose(0, 4)
      yield Req(client, seq, ack)
    forAll(Gen.listOf(genReq)) { reqs =>
      val server = CounterServer(DedupeMode.Dedupe)
      val seen = scala.collection.mutable.Map.empty[(Int, Int), Long]
      var expected = 0L
      for r <- reqs do
        val expectedValue = seen.getOrElseUpdate(
          (r.client, r.seq), {
            expected += 1
            expected
          }
        )
        assertEquals(server.handle(r).value, ReplyValue.Counter(expectedValue))
      assertEquals(server.executions, expected)
      assertEquals(server.counter, expected)
      assertEquals(server.tableSize(), seen.size)
    }
  }

  property(
    "runRpc dedupe executes each logical op exactly once for arbitrary seeds"
  ) {
    forAll(Gen.choose(1, 100)) { seed =>
      val r = runRpc(DedupeMode.Dedupe, 12, lossyDupNet, seed)
      assertEquals(r.completed, 12)
      assertEquals(r.server.executions, 12L)
      assertEquals(r.server.counter, 12L)
    }
  }

  test(
    "leafCalls: amplification is multiplicative and retry budget bounds it"
  ) {
    assertEquals(leafCalls(3, 1, 3, None), 27)
    assertEquals(leafCalls(3, 1000, 3, None), 27000)
    val n = 10000
    val calls = leafCalls(3, n, 3, Some(0.1))
    assert(calls <= (n * math.pow(1.1, 3) + 3).toInt, s"calls $calls")
    assert(
      calls >= (n * math.pow(1.1, 3) - 3).toInt,
      "the budget is actually used"
    )
    assertEquals(leafCalls(0, 5, 3, None), 5)
    assertEquals(leafCalls(2, 2, 1, None), 2)
  }

  property(
    "leafCalls: retry budget caps calls at the first layer and never multiplies beyond attempts^layers"
  ) {
    forAll(Gen.choose(0, 4), Gen.choose(0, 20), Gen.choose(1, 4)) { (layers, requests, attempts) =>
      val noBudget = leafCalls(layers, requests, attempts, None)
      assertEquals(
        noBudget,
        requests * math.pow(attempts.toDouble, layers).toInt
      )
      val budgeted = leafCalls(layers, requests, attempts, Some(0.0))
      assertEquals(budgeted, requests)
    }
  }

  private val baseHeartbeat = HeartbeatOpts(
    seed = 1,
    adaptive = false,
    crashAt = None,
    gst = 2000,
    delta = 20,
    horizon = 6000
  )

  test(
    "heartbeatRun: adaptive timeout is eventually strongly accurate for 100 seeds"
  ) {
    for seed <- 1 to 100 do
      val r = heartbeatRun(baseHeartbeat.copy(seed = seed, adaptive = true))
      assertEquals(r.falseSuspicionsAfter, 0, s"seed $seed")
      assert(r.timeout >= 15, s"seed $seed timeout ${r.timeout}")
  }

  test(
    "heartbeatRun: negative fixed timeout keeps flapping before GST boundary"
  ) {
    var flapping = 0
    for seed <- 1 to 100 do
      if heartbeatRun(
          baseHeartbeat.copy(seed = seed, adaptive = false)
        ).falseSuspicionsAfter > 0
      then flapping += 1
    assert(flapping > 90, s"flapping seeds $flapping")
  }

  test(
    "heartbeatRun: strong completeness - crashed process is suspected permanently"
  ) {
    for seed <- 1 to 100 do
      val r = heartbeatRun(
        baseHeartbeat.copy(seed = seed, adaptive = true, crashAt = Some(3000))
      )
      assertEquals(r.finalSuspectedWhenCrashed, true, s"seed $seed")
  }

  test(
    "heartbeatRun: edge cases (crash before first send, zero horizon, timeout growth)"
  ) {
    val earlyCrash = heartbeatRun(
      HeartbeatOpts(
        seed = 3,
        adaptive = true,
        crashAt = Some(5),
        gst = 0,
        delta = 5,
        horizon = 100
      )
    )
    assertEquals(earlyCrash.finalSuspectedWhenCrashed, true)
    assertEquals(earlyCrash.falseSuspicionsAfter, 0)

    val zeroHorizon = heartbeatRun(
      HeartbeatOpts(
        seed = 3,
        adaptive = false,
        crashAt = None,
        gst = 0,
        delta = 5,
        horizon = 0
      )
    )
    assertEquals(zeroHorizon.finalSuspectedWhenCrashed, false)
    assertEquals(zeroHorizon.timeout, 15)

    // Adaptive growth: force false suspicion with large delta, then observe timeout grow.
    val grown = heartbeatRun(
      HeartbeatOpts(
        seed = 1,
        adaptive = true,
        crashAt = None,
        gst = 0,
        delta = 200,
        horizon = 600
      )
    )
    assert(
      grown.timeout > 15,
      s"timeout should grow on false suspicion, got ${grown.timeout}"
    )
  }

  property(
    "heartbeatRun: adaptive detector has no false suspicions after GST + 500"
  ) {
    val genOpts =
      for
        seed <- Gen.choose(1, 500)
        gst <- Gen.choose(500, 1500)
        delta <- Gen.choose(5, 20)
      yield HeartbeatOpts(
        seed = seed,
        adaptive = true,
        crashAt = None,
        gst = gst,
        delta = delta,
        horizon = gst + 4000
      )
    forAll(genOpts) { opts =>
      val r = heartbeatRun(opts)
      assertEquals(r.falseSuspicionsAfter, 0, s"opts $opts")
    }
  }

  property(
    "heartbeatRun: crashed process is eventually and permanently suspected"
  ) {
    val genOpts =
      for
        seed <- Gen.choose(1, 300)
        gst <- Gen.choose(500, 1500)
        delta <- Gen.choose(5, 20)
        crashAt <- Gen.choose(gst + 100, gst + 500)
      yield HeartbeatOpts(
        seed = seed,
        adaptive = true,
        crashAt = Some(crashAt),
        gst = gst,
        delta = delta,
        horizon = gst + 4000
      )
    forAll(genOpts) { opts =>
      assert(heartbeatRun(opts).finalSuspectedWhenCrashed, s"opts $opts")
    }
  }

  test("phiExponential and SWIM indirect probing match analytical behaviour") {
    val mean = 1000.0
    val t8 = 8.0 * math.log(10.0) * mean
    assert(math.abs(phiExponential(t8, mean) - 8.0) < 1e-9)
    assert(
      math.abs(
        phiExponential(5000, 1000) / phiExponential(5000, 2000) - 2.0
      ) < 1e-12
    )

    val direct = swimFalsePositives(
      50,
      0,
      2000,
      seed = 1,
      badLinkLoss = 0.8,
      goodLoss = 0.02
    )
    val indirect = swimFalsePositives(
      50,
      3,
      2000,
      seed = 1,
      badLinkLoss = 0.8,
      goodLoss = 0.02
    )
    assert(direct.falseSuspects > 800, s"direct ${direct.falseSuspects}")
    assert(indirect.falseSuspects < 40, s"indirect ${indirect.falseSuspects}")
    for n <- Seq(10, 100, 10000) do
      val r = swimFalsePositives(
        n,
        3,
        500,
        seed = 2,
        badLinkLoss = 0.8,
        goodLoss = 0.02
      )
      assert(
        r.maxMessagesPerNodePeriod <= 1 + 4 * 3,
        s"n=$n msgs=${r.maxMessagesPerNodePeriod}"
      )
  }
