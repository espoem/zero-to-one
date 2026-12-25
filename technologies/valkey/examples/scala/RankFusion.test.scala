package valkeytrack

import munit.FunSuite

class RankFusionSuite extends FunSuite:
  test("a document in both lists beats the winner of one list"):
    val result =
      RankFusion.fuse(Seq(Seq("a", "both", "c"), Seq("x", "both", "z")))
    assertEquals(result.take(2), Seq("both" -> 2.0 / 62, "a" -> 1.0 / 61))

  test("fusion depends on the ranks only, and on the window"):
    val ranks = RankFusion.fuse(Seq(Seq("a", "b")), constant = 0)
    assertEquals(ranks, Seq("a" -> 1.0, "b" -> 0.5))
    val words = Seq.tabulate(30)(i => s"w-$i")
    val fused = RankFusion.fuse(Seq(words, Seq("w-25"))).toMap
    assertEquals(fused("w-25"), 1.0 / 61)
