package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable.ListBuffer

import DependencyScope.{Provider, Resource, withDependencies}

class DependencyScopeSuite extends ScalaCheckSuite:
  // Resource i can need only resources with a smaller number, so there is no circle.
  private val graphs: Gen[List[List[Int]]] =
    Gen
      .choose(1, 6)
      .flatMap: size =>
        (0 until size).foldLeft(Gen.const(List.empty[List[Int]])): (known, i) =>
          for
            list <- known
            needs <- Gen.someOf(0 until i)
          yield list :+ needs.toList

  private def provider(
      i: Int,
      needs: List[Int],
      broken: Int,
      log: ListBuffer[String]
  ) =
    Provider(
      needs.map(n => s"r$n"),
      _ =>
        if i == broken then
          throw new IllegalStateException(s"r$i does not open")
        log += s"open r$i"
        new Resource:
          def value: String = s"r$i"
          def close(): Unit = log += s"close r$i"
    )

  property(
    "each resource opens once after its needs, and closing is the exact reverse"
  ):
    forAll(graphs, Gen.choose(-1, 5)): (needs, broken) =>
      val log = ListBuffer.empty[String]
      val providers = needs.zipWithIndex.map: (list, i) =>
        s"r$i" -> provider(i, list, broken, log)
      val result =
        withDependencies(providers.toMap, providers.map(_._1))(_.size)
      assertEquals(result.isSuccess, !needs.indices.contains(broken))

      val opened = log.toList.collect { case s"open $name" => name }
      val closed = log.toList.collect { case s"close $name" => name }
      assertEquals(opened.distinct, opened)
      assertEquals(closed, opened.reverse)
      for (name, position) <- opened.zipWithIndex do
        assert(
          providers.toMap.apply(name).needs.forall(opened.indexOf(_) < position)
        )

  test("an error while closing does not keep the others open"):
    val closed = ListBuffer.empty[String]
    def closing(name: String, fails: Boolean) = Provider(
      Nil,
      _ =>
        new Resource:
          def value: String = name
          def close(): Unit =
            closed += name
            if fails then
              throw new IllegalStateException(s"$name does not close")
    )
    val providers = Map(
      "pool" -> closing("pool", false),
      "session" -> closing("session", true)
    )
    assert(
      withDependencies(providers, List("pool", "session"))(_.size).isFailure
    )
    assertEquals(closed.toList, List("session", "pool"))
