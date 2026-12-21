package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class FlpBoundsTest extends ScalaCheckSuite:

  private def binaryVectors(n: Int): Vector[Vector[Int]] =
    (0 until (1 << n)).toVector.map { m =>
      (0 until n).map(i => (m >> i) & 1).toVector
    }

  test(
    "floodSetAgrees: f = 1, n = 4 needs 2 rounds; one round admits disagreement"
  ) {
    val pats1 = allCrashPatterns(4, 1, 1)
    val vectors = binaryVectors(4)
    val bad1 = pats1.exists(c => vectors.exists(v => !floodSetAgrees(v, 1, c)))
    assert(bad1, "one round must admit a disagreeing crash pattern for f=1")

    val pats2 = allCrashPatterns(4, 1, 2)
    val allAgree =
      pats2.forall(c => vectors.forall(v => floodSetAgrees(v, 2, c)))
    assert(allAgree, "two rounds must always agree for f=1, n=4")
  }

  test(
    "floodSetAgrees: f = 2 chain of partial crashes defeats 2 rounds but not 3"
  ) {
    val chain = Seq(
      Crash(proc = 0, round = 1, reaches = 0b0010),
      Crash(proc = 1, round = 2, reaches = 0b0100)
    )
    assertEquals(floodSetAgrees(IndexedSeq(0, 1, 1, 1), 2, chain), false)
    assertEquals(floodSetAgrees(IndexedSeq(0, 1, 1, 1), 3, chain), true)

    val pats = allCrashPatterns(4, 2, 3)
    val vectors = binaryVectors(4)
    assert(
      pats.forall(c => vectors.forall(v => floodSetAgrees(v, 3, c))),
      "three rounds must always agree for f=2, n=4"
    )
  }

  test(
    "floodSetAgrees: edge cases (no crashes, all inputs equal, crash in future round)"
  ) {
    assert(floodSetAgrees(IndexedSeq(0, 1, 1), 1, Seq.empty))
    assert(floodSetAgrees(IndexedSeq(1, 1, 1), 1, Seq(Crash(0, 1, 0))))
    // A process listed as crashing after the final round still does not decide.
    assert(floodSetAgrees(IndexedSeq(0, 1, 0), 1, Seq(Crash(2, 5, 0))))
    // All processes crash: no decisions, agreement holds vacuously.
    assert(
      floodSetAgrees(
        IndexedSeq(0, 1),
        1,
        Seq(Crash(0, 1, 0), Crash(1, 1, 0))
      )
    )
  }

  property(
    "floodSetAgrees: f + 1 rounds always agree for any crash pattern with <= f crashes"
  ) {
    val genScenario =
      for
        n <- Gen.choose(3, 5)
        f <- Gen.choose(0, n - 1)
        bits <- Gen.listOfN(n, Gen.choose(0, 1))
        inputs <- Gen.listOfN(n, Gen.choose(0, 1))
        crashedProcs = bits.zipWithIndex.collect { case (1, i) => i }.take(f)
        crashParams <- Gen.listOfN(
          crashedProcs.length,
          for
            r <- Gen.choose(1, f + 1)
            m <- Gen.choose(0, (1 << n) - 1)
          yield (r, m)
        )
        crashes = crashedProcs
          .zip(crashParams)
          .map { case (p, (r, m)) => Crash(p, r, m) }
      yield (inputs.toIndexedSeq, f, crashes)
    forAll(genScenario) { case (inputs, f, crashes) =>
      assert(floodSetAgrees(inputs, f + 1, crashes))
    }
  }

  test("benOr: agreement and termination across 300 seeds with crashes") {
    for seed <- 1 to 300 do
      val r = benOr(IndexedSeq(0, 1, 0, 1, 1), 2, Set(3, 4), seed)
      assertEquals(
        r.decisions.size,
        3,
        s"seed $seed should decide on every live process"
      )
      assertEquals(
        r.decisions.values.toSet.size,
        1,
        s"seed $seed must agree"
      )
  }

  test("benOr: validity, unanimous input decides v in a single round") {
    for seed <- 1 to 50 do
      for v <- Seq(0, 1) do
        val r = benOr(IndexedSeq(v, v, v, v, v), 2, Set.empty, seed)
        assertEquals(r.decisions.values.toSet, Set(v))
        assertEquals(r.rounds, 1)
  }

  test("benOr: split inputs need more than one round for at least some seeds") {
    val rounds = (1 to 200).map(seed => benOr(IndexedSeq(0, 1, 0, 1, 1), 2, Set.empty, seed).rounds)
    assert(
      rounds.max > 1,
      s"expected at least one multi-round seed, got max ${rounds.max}"
    )
  }

  test("benOr: edge cases (all crashed, zero max rounds, deterministic seed)") {
    val noneAlive = benOr(IndexedSeq(0, 1), 0, Set(0, 1), seed = 7)
    assertEquals(noneAlive.decisions, Map.empty[Int, Int])
    assertEquals(noneAlive.rounds, 1)

    val exhausted =
      benOr(IndexedSeq(0, 1, 0, 1, 1), 2, Set.empty, seed = 1, maxRounds = 0)
    assertEquals(exhausted.decisions, Map.empty[Int, Int])
    assertEquals(exhausted.rounds, 0)

    val a = benOr(IndexedSeq(0, 1, 0, 1, 1), 2, Set(3, 4), seed = 42)
    val b = benOr(IndexedSeq(0, 1, 0, 1, 1), 2, Set(3, 4), seed = 42)
    assertEquals(a, b)
  }

  property(
    "benOr: property agreement across random seeds with split inputs and crashes"
  ) {
    forAll(Gen.choose(1, 200)) { seed =>
      val r = benOr(IndexedSeq(0, 1, 0, 1, 1), 2, Set(3, 4), seed)
      assertEquals(r.decisions.keySet, Set(0, 1, 2))
      assertEquals(r.decisions.values.toSet.size, 1)
    }
  }

  property(
    "benOr: property validity for unanimous inputs across random seeds"
  ) {
    forAll(Gen.choose(1, 100), Gen.choose(0, 1)) { (seed, v) =>
      val r = benOr(IndexedSeq(v, v, v, v, v), 2, Set.empty, seed)
      assertEquals(r.decisions.values.toSet, Set(v))
      assertEquals(r.rounds, 1)
    }
  }
