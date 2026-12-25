package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class LeasedCacheSuite extends ScalaCheckSuite:
  import Lookup.*

  test("of many readers only one loads, and the others wait for the value"):
    val cache = LeasedCache[String]()
    val answers = List.fill(50)(cache.get("product"))
    assertEquals(answers, Load(1) :: List.fill(49)(Wait))
    assert(cache.store("product", 1, "shoe"))
    assertEquals(cache.get("product"), Hit("shoe"))

  test("a value that was read before a change is not stored after it"):
    val cache = LeasedCache[String]()
    assertEquals(cache.get("price"), Load(1))
    val old = "10"
    cache.remove("price") // The price changes to 12 now.
    assert(!cache.store("price", 1, old))
    assertEquals(cache.get("price"), Load(2))

  test(
    "a slow reader with a lost lease does not overwrite the value of the next one"
  ):
    val cache = LeasedCache[String]()
    cache.get("k")
    cache.remove("k") // The first lease has run out.
    cache.get("k")
    assert(!cache.store("k", 1, "late"))
    assert(cache.store("k", 2, "right"))
    assert(!cache.store("k", 1, "late"))
    assertEquals(cache.get("k"), Hit("right"))

  private final case class Reader(
      lease: Option[Int] = None,
      value: Option[Int] = None
  )

  private val step = Gen.zip(
    Gen.oneOf("look", "read", "store", "change", "remove", "timeout"),
    Gen.choose(0, 2)
  )

  property(
    "without an open change the cache holds the present value or nothing"
  ):
    forAll(Gen.listOf(step)): steps =>
      val cache = LeasedCache[Int]()
      var database = 0
      var changeOpen = false
      val readers = Array.fill(3)(Reader())
      steps.foreach: (kind, index) =>
        val reader = readers(index)
        kind match
          case "look" =>
            cache.get("k") match
              case Load(lease) => readers(index) = Reader(Some(lease))
              case _           => ()
          case "read" if reader.lease.isDefined =>
            readers(index) = reader.copy(value = Some(database))
          case "store" =>
            for lease <- reader.lease; value <- reader.value do
              cache.store("k", lease, value)
              readers(index) = Reader()
          case "change" =>
            database += 1
            changeOpen = true
          case "remove" =>
            cache.remove("k")
            changeOpen = false
          case "timeout" => cache.remove("k")
          case _         => ()
        assert(changeOpen || cache.peek("k").forall(_ == database))
