package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class DstTest extends ScalaCheckSuite:

  test(
    "identical seed reproduces byte-for-byte execution trace under packet drops"
  ) {
    val seed = 0xdeadbeef
    val sim1 = DeterministicNetworkSim(seed, 0.3)
    for i <- 0 until 20 do sim1.send("nodeA", "nodeB", s"msg_$i")
    sim1.runUntilEmpty()

    val sim2 = DeterministicNetworkSim(seed, 0.3)
    for i <- 0 until 20 do sim2.send("nodeA", "nodeB", s"msg_$i")
    sim2.runUntilEmpty()

    assertEquals(sim1.deliveredTrace, sim2.deliveredTrace)
    assert(sim1.deliveredTrace.nonEmpty)
    assert(sim1.step() == false)
  }

  test("different seeds produce different randomized interleavings") {
    val simA = DeterministicNetworkSim(12345, 0.4)
    val simB = DeterministicNetworkSim(67890, 0.4)
    for i <- 0 until 15 do
      simA.send("client", "server", s"packet_$i")
      simB.send("client", "server", s"packet_$i")
    simA.runUntilEmpty()
    simB.runUntilEmpty()
    assertNotEquals(simA.deliveredTrace, simB.deliveredTrace)
  }

  test(
    "DST edge cases: drop all, deliver all, ordering, trace format, current time"
  ) {
    val dropped = DeterministicNetworkSim(1, 1.0)
    dropped.send("A", "B", "never")
    assertEquals(dropped.step(), false)
    dropped.runUntilEmpty()
    assertEquals(dropped.deliveredTrace, Vector.empty)

    val all = DeterministicNetworkSim(1, 0.0)
    for i <- 0 until 5 do all.send("A", "B", s"msg_$i")
    assert(all.step())
    all.runUntilEmpty()
    assertEquals(all.deliveredTrace.length, 5)
    assert(
      all.deliveredTrace.forall(_.matches("""\[\d+ms\] A->B: msg_\d+"""))
    )

    // New sends after draining are scheduled relative to the last delivered time.
    val timed = DeterministicNetworkSim(7, 0.0)
    timed.send("X", "Y", "first")
    assert(timed.step())
    val firstLine = timed.deliveredTrace.head
    val firstTime = firstLine.stripPrefix("[").takeWhile(_ != 'm').toInt
    timed.send("X", "Y", "second")
    assert(timed.step())
    val secondLine = timed.deliveredTrace(1)
    val secondTime = secondLine.stripPrefix("[").takeWhile(_ != 'm').toInt
    assert(secondTime > firstTime, s"$secondTime should exceed $firstTime")

    val empty = DeterministicNetworkSim(7, 0.0)
    assertEquals(empty.deliveredTrace, Vector.empty)
    empty.runUntilEmpty()
    assertEquals(empty.deliveredTrace, Vector.empty)
  }

  test("DeterministicRNG is reproducible, in [0,1), and nextInt is inclusive") {
    val r1 = DeterministicRNG(42)
    val r2 = DeterministicRNG(42)
    val seq1 = (1 to 10).map(_ => r1.next())
    val seq2 = (1 to 10).map(_ => r2.next())
    assertEquals(seq1, seq2)
    assert(seq1.forall(x => x >= 0.0 && x < 1.0))

    val ri = DeterministicRNG(-1)
    for _ <- 1 to 100 do
      val v = ri.nextInt(3, 7)
      assert(v >= 3 && v <= 7)
    assertEquals(DeterministicRNG(5).nextInt(4, 4), 4)
  }

  property(
    "same seed and drop rate reproduce identical traces with valid event ordering"
  ) {
    val genPayloads =
      Gen
        .choose(0, 10)
        .flatMap(k => Gen.listOfN(k, Gen.choose(0, 99).map(i => s"msg_$i")))
    val genSeed = Gen.oneOf(0xdeadbeef, 1, 2, 42, -7)
    forAll(genSeed, Gen.choose(0.0, 1.0), genPayloads) { (seed, drop, payloads) =>
      def run(): Vector[String] =
        val sim = DeterministicNetworkSim(seed, drop)
        for p <- payloads do sim.send("A", "B", p)
        sim.runUntilEmpty()
        sim.deliveredTrace
      val first = run()
      val second = run()
      assertEquals(first, second)
      assert(first.length <= payloads.length)
      assert(first.forall(_.matches("""\[\d+ms\] A->B: msg_\d+""")))
      val times = first.map(_.stripPrefix("[").takeWhile(_ != 'm').toInt)
      assertEquals(times, times.sorted)
    }
  }

  property("zero drop probability delivers every sent message exactly once") {
    forAll(Gen.choose(1, 50), Gen.choose(0, 10)) { (seed, count) =>
      val sim = DeterministicNetworkSim(seed, 0.0)
      val payloads = (0 until count).map(i => s"msg_$i")
      for p <- payloads do sim.send("A", "B", p)
      sim.runUntilEmpty()
      val trace = sim.deliveredTrace
      assertEquals(trace.length, count)
      val delivered = trace.map(line => line.split(": ", 2)(1))
      assertEquals(delivered.toSet, payloads.toSet)
    }
  }

  property(
    "DeterministicRNG matches across identical seeds and respects int bounds"
  ) {
    forAll(Gen.choose(0, 1000), Gen.choose(-50, 50), Gen.choose(-50, 50)) { (seed, a, b) =>
      val lo = math.min(a, b)
      val hi = math.max(a, b)
      val r1 = DeterministicRNG(seed)
      val r2 = DeterministicRNG(seed)
      val seq1 = (1 to 5).map(_ => r1.next())
      val seq2 = (1 to 5).map(_ => r2.next())
      assertEquals(seq1, seq2)
      assert(seq1.forall(x => x >= 0.0 && x < 1.0))
      val ri = DeterministicRNG(seed)
      for _ <- 1 to 20 do
        val v = ri.nextInt(lo, hi)
        assert(v >= lo && v <= hi, s"$v not in [$lo, $hi]")
    }
  }
