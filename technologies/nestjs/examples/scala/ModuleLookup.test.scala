package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.{Arbitrary, Gen}
import org.scalacheck.Prop.forAll

class ModuleLookupSuite extends ScalaCheckSuite:
  private val numbers =
    Gen.choose(0, 4).flatMap(Gen.listOfN(_, Gen.choose(0, 6))).map(_.distinct)
  private val row = for
    provides <- Arbitrary.arbitrary[Boolean]
    exports <- Arbitrary.arbitrary[Boolean]
    imports <- numbers
    passesOn <- numbers
  yield (provides, exports, imports, passesOn)

  /** Each module can import only modules with a smaller number. */
  private val applications =
    Gen.choose(1, 7).flatMap(Gen.listOfN(_, row)).map { rows =>
      rows.zipWithIndex.map {
        case ((provides, exports, imports, passesOn), i) =>
          val known = imports.filter(_ < i)
          s"M$i" -> ModuleShape(
            provides = if provides then List("T") else Nil,
            exports = (if provides && exports then List("T") else Nil) ++
              known.filter(passesOn.contains).map(n => s"M$n"),
            imports = known.map(n => s"M$n")
          )
      }.toMap
    }

  /** All owners that a module can see, in the order of the paths. */
  private def visible(
      modules: Map[String, ModuleShape],
      user: String,
      first: Boolean = true
  ): List[String] =
    val module = modules(user)
    module.imports
      .filter(name => first || module.exports.contains(name))
      .flatMap { name =>
        val own =
          if modules(name).exports.contains("T") then List(name) else Nil
        own ++ visible(modules, name, first = false)
      }

  property("the owner is the first one that a walk over all paths finds"):
    forAll(applications) { modules =>
      modules.foreach { (name, module) =>
        val expected =
          if module.provides.nonEmpty then Some(name)
          else visible(modules, name).headOption
        assertEquals(ModuleLookup.findOwner(modules, name, "T"), expected)
      }
    }

  test("modules that import each other do not lead to an endless search"):
    val modules = Map(
      "Rooms" -> ModuleShape(Nil, List("Bookings"), List("Bookings")),
      "Bookings" -> ModuleShape(Nil, List("Rooms"), List("Rooms"))
    )
    assertEquals(ModuleLookup.findOwner(modules, "Rooms", "T"), None)
