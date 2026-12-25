package mongotrack

import munit.FunSuite

class RollingUpgradeSuite extends FunSuite:
  private def upgraded(count: Int) =
    (0 until count).foldLeft(RollingUpgrade.of(3, 8))((set, id) =>
      set.stop(id).get.start(id, 9).get
    )

  test("a second member cannot stop while the first one is down"):
    assertEquals(RollingUpgrade.of(3, 8).stop(0).get.stop(1), None)

  test("the new format must wait for the last member"):
    assertEquals(upgraded(2).withFormat(9), None)
    assert(upgraded(3).withFormat(9).isDefined)

  test("a stopped member with the old version also blocks the new format"):
    assertEquals(upgraded(2).stop(2).get.withFormat(9), None)

  test("the way back is open until the format changes"):
    assert(upgraded(3).stop(0).get.start(0, 8).isDefined)
    assertEquals(upgraded(3).withFormat(9).get.stop(0).get.start(0, 8), None)
