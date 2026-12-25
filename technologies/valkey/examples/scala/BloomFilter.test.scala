package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class BloomFilterSuite extends ScalaCheckSuite:
  private def names(prefix: String, count: Int): Seq[String] =
    Seq.tabulate(count)(i => s"$prefix-$i")

  property("a Bloom filter never forgets an added item"):
    forAll(Gen.listOf(Gen.alphaNumStr), Gen.choose(1, 200)): (items, bits) =>
      val filter = BloomFilter(bits, 3)
      items.foreach(filter.add)
      assert(items.forall(filter.mayContain))

  test("a filter for 1 % errors needs less than 10 bits per item"):
    val filter = BloomFilter.sizedFor(10_000, 0.01)
    assertEquals((filter.bits, filter.hashes), (95_851, 7))
    names("in", 10_000).foreach(filter.add)
    val wrong = names("out", 10_000).count(filter.mayContain)
    assert(wrong > 50 && wrong < 150, s"$wrong of 10,000")

  test("a filter with too many items says yes to almost everything"):
    val filter = BloomFilter.sizedFor(1000, 0.01)
    names("in", 10_000).foreach(filter.add)
    assert(names("out", 1000).count(filter.mayContain) > 990)
