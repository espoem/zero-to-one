package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class AccessRulesSuite extends ScalaCheckSuite:
  import Permissions.{isAllowed, matches}

  private val get = CommandInfo(Set("read", "string", "fast"), Access.Read)
  private val set = CommandInfo(Set("write", "string", "slow"), Access.Write)
  private val keys =
    CommandInfo(Set("read", "keyspace", "slow", "dangerous"), Access.Read)

  test("the last matching rule decides about a command"):
    def allowed(rules: String) = Permissions(rules).allows("keys", keys, Nil)
    assert(allowed("+@read"))
    assert(!allowed("+@read -@dangerous"))
    assert(allowed("+@read -@dangerous +keys"))
    assert(allowed("-@dangerous +@read"), "the order matters")
    assert(!allowed(""), "a new user may do nothing")

  test("rules of two roles do not add up for one command"):
    val both =
      List(Permissions("~shop:* +@read"), Permissions("~cart:* +@write"))
    assert(isAllowed(both, "get", get, List("shop:1")))
    assert(isAllowed(both, "set", set, List("cart:1")))
    assert(!isAllowed(both, "set", set, List("shop:1")))

  test("a rule can allow only reading of a key"):
    val user = List(Permissions("%R~price:* ~cart:* +@all"))
    assert(isAllowed(user, "get", get, List("price:1")))
    assert(!isAllowed(user, "set", set, List("price:1")))
    assert(isAllowed(user, "set", set, List("cart:1")))
    assert(!isAllowed(user, "mget", get, List("cart:1", "secret")))

  private val rule =
    Gen.oneOf("~a*", "~b?", "%R~*", "+@read", "-@slow", "+set", "-get", "+@all")
  private val permissions =
    Gen.listOf(rule).map(rules => Permissions(rules.mkString(" ")))

  property("one more role never takes a permission away"):
    forAll(Gen.listOf(permissions), permissions): (sets, extra) =>
      for
        (name, info) <- List("get" -> get, "set" -> set, "keys" -> keys)
        key <- List("a", "b1", "c")
        if isAllowed(sets, name, info, List(key))
      do assert(isAllowed(sets :+ extra, name, info, List(key)))

  private def textOf(signs: String) =
    Gen.choose(0, 8).flatMap(Gen.stringOfN(_, Gen.oneOf(signs.toSeq)))

  property("the matcher agrees with a regular expression"):
    forAll(textOf("ab:*?"), textOf("ab:")): (pattern, text) =>
      val expected =
        pattern.replace("*", ".*").replace("?", ".").r.matches(text)
      assertEquals(matches(pattern, text), expected)
