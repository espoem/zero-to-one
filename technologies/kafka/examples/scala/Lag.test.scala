package kafkatrack

class LagSuite extends munit.FunSuite:
  private def samples(points: (Long, Long)*): Seq[LagSample] =
    points.zipWithIndex.map { case ((committed, end), index) =>
      LagSample(index.toLong * 10L, committed, end)
    }

  test(
    "a small lag that does not move is worse than a large one that shrinks"
  ) {
    assertEquals(lagState(samples((5, 6), (5, 7), (5, 8))), LagState.Stuck)
    assertEquals(
      lagState(samples((0, 90_000), (30_000, 91_000), (60_000, 92_000))),
      LagState.Ok
    )
    assertEquals(lagState(samples((0, 10), (5, 20), (10, 40))), LagState.Behind)
  }

  test("one sample cannot show that a group is stuck") {
    assertEquals(lagState(samples((5, 100))), LagState.Ok)
  }

  test("a group without new records is not stuck") {
    assertEquals(lagState(samples((8, 8), (8, 8), (8, 8))), LagState.Ok)
  }

  test(
    "lag in time comes from the moment when the log ended at the committed offset"
  ) {
    val seen = samples((0, 0), (0, 100), (50, 200))
    assertEquals(
      lagInTime(seen),
      Some(15.0),
      "offset 50 was the end after 5 of the 20 milliseconds"
    )
    assertEquals(lagInTime(samples((7, 7))), Some(0.0))
    assertEquals(
      lagInTime(samples((3, 9), (4, 12))),
      None,
      "the samples start too late"
    )
  }
