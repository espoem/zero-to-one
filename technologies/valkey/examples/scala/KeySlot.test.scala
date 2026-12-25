package valkeytrack

import munit.FunSuite

class KeySlotSuite extends FunSuite:
  import KeySlot.*

  test("the checksum and the slots match the specification"):
    assertEquals(crc16("123456789".getBytes), 0x31c3)
    assertEquals(List("foo", "bar", "").map(keySlot), List(12182, 5061, 0))

  test("keys with the same tag share a slot, and an empty tag does not count"):
    assertEquals(keySlot("{user1}:cart"), keySlot("{user1}:profile"))
    assertEquals(hashTag("a{b}{c}"), "b", "only the first tag counts")
    assertEquals(hashTag("a{}{c}"), "a{}{c}", "an empty tag: the whole key")
    assertEquals(hashTag("a{b"), "a{b")
    assertEquals(hashTag("{{b}}"), "{b")

  test("user keys spread evenly over three servers"):
    val counts = (0 until 30000)
      .groupMapReduce(i => keySlot(s"user:$i") * 3 / Slots)(_ => 1)(_ + _)
    assert(counts.values.forall(count => (count - 10000).abs < 400), counts)
