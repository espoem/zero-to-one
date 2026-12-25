package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class LifetimesSuite extends ScalaCheckSuite:
  private val definition =
    for
      size <- Gen.choose(0, 3)
      needs <- Gen.listOfN(size, Gen.choose(0, 7).map(n => s"P$n"))
      declared <- Gen.oneOf(
        None,
        None,
        Some(Lifetime.PerGroup),
        Some(Lifetime.PerRequest)
      )
    yield Definition(needs, declared)

  private val definitions =
    Gen.choose(0, 8).flatMap(Gen.listOfN(_, definition)).map { rows =>
      val names = rows.indices.map(i => s"P$i").toSet
      rows.zipWithIndex.map { (row, i) =>
        s"P$i" -> row.copy(needs = row.needs.filter(names))
      }.toMap
    }

  /** Collects everything that a class can reach, stopping at declared
    * lifetimes.
    */
  private def search(all: Map[String, Definition], start: String): Lifetime =
    def reach(seen: Set[String], name: String): Set[String] =
      if seen(name) || all(name).declared.isDefined then seen + name
      else all(name).needs.foldLeft(seen + name)(reach)
    reach(Set.empty, start)
      .flatMap(all(_).declared)
      .maxByOption(_.ordinal)
      .getOrElse(Lifetime.Shared)

  property("the lifetimes are the same as those of a search from every class"):
    forAll(definitions) { all =>
      assertEquals(
        Lifetimes.of(all),
        all.map((name, _) => name -> search(all, name))
      )
    }

  test("one class that lives per request changes all classes above it"):
    val result = Lifetimes.of(
      Map(
        "Controller" -> Definition(List("Service")),
        "Service" -> Definition(List("Logger", "Repository")),
        "Repository" -> Definition(Nil),
        "Logger" -> Definition(Nil, Some(Lifetime.PerRequest))
      )
    )
    assertEquals(
      result.filter(_._2 == Lifetime.Shared).keySet,
      Set("Repository")
    )

  test("a declared lifetime is not shortened by what the class needs"):
    val result = Lifetimes.of(
      Map(
        "Prices" -> Definition(List("User"), Some(Lifetime.PerGroup)),
        "User" -> Definition(Nil, Some(Lifetime.PerRequest))
      )
    )
    assertEquals(result("Prices"), Lifetime.PerGroup)
