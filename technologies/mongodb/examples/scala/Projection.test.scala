package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ProjectionSuite extends ScalaCheckSuite:
  /** The state of the collection after the changes. */
  private def replay(log: Seq[LogChange]) =
    log.map(change => change.key -> change.value).toMap.collect {
      case (key, Some(value)) =>
        key -> value
    }

  private def catchUp(projection: Projection, log: Seq[LogChange]): Unit =
    while !projection.isCurrent(log) do
      projection.receive(log)
      projection.apply()

  test("a crash before the token repeats the change without harm"):
    val log = List(LogChange("a", Some(1)), LogChange("a", Some(2)))
    val projection = Projection()
    catchUp(projection, log)
    projection.crash()
    assert(!projection.isCurrent(log))
    catchUp(projection, log)
    assertEquals(projection.documents, Map("a" -> 2))

  test("the token never counts a change that is only received"):
    val log = List(LogChange("a", Some(1)))
    val projection = Projection()
    projection.receive(log)
    projection.save()
    projection.crash()
    catchUp(projection, log)
    assertEquals(projection.documents, Map("a" -> 1))

  test("changes during the first load are not lost"):
    val before = List(LogChange("a", Some(1)))
    val projection = Projection()
    projection.begin(before.size)
    projection.load(replay(before))
    catchUp(projection, before :+ LogChange("b", Some(2)))
    assertEquals(projection.documents, Map("a" -> 1, "b" -> 2))

  test("a crash during the first copy means that it must begin again"):
    val log = List(LogChange("a", Some(1)))
    val projection = Projection()
    projection.begin(log.size)
    projection.crash()
    assert(!projection.hasToken)
    projection.begin(log.size)
    projection.load(replay(log))
    projection.save()
    projection.crash()
    assert(projection.hasToken)
    assertEquals(projection.documents, Map("a" -> 1))

  property("after all changes the copy equals the collection"):
    val change = Gen
      .zip(Gen.oneOf("a", "b", "c"), Gen.option(Gen.choose(0, 9)))
      .map(LogChange.apply)
    forAll(Gen.listOf(Gen.either(change, Gen.choose(0, 3)))) { steps =>
      val projection = Projection()
      var log = Vector.empty[LogChange]
      steps.foreach {
        case Left(change) => log :+= change
        case Right(0)     => projection.receive(log)
        case Right(1)     => projection.apply()
        case Right(2)     => projection.save()
        case Right(_)     => projection.crash()
      }
      catchUp(projection, log)
      assertEquals(projection.documents, replay(log))
    }
