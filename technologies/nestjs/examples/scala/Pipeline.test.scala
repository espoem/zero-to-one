package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.{Arbitrary, Gen}
import org.scalacheck.Prop.forAll

import scala.collection.mutable.ListBuffer

class PipelineSuite extends ScalaCheckSuite:
  private val steps =
    Gen.choose(0, 3).flatMap(Gen.listOfN(_, Arbitrary.arbitrary[Boolean]))

  /** The names of the steps up to the first one that fails. */
  private def untilFailure(name: String, steps: List[Boolean]): List[String] =
    val count = steps.indexOf(false) match
      case -1    => steps.length
      case index => index + 1
    List.tabulate(count)(i => s"$name$i")

  property("the steps run in the expected order"):
    forAll(steps, steps, Arbitrary.arbitrary[Boolean]) {
      (guards, interceptors, handlerWorks) =>
        val log = ListBuffer.empty[String]
        val pipeline = Pipeline[Unit, String](
          guards = guards.zipWithIndex.map { (passes, i) => _ =>
            log += s"guard$i"
            passes
          },
          interceptors =
            interceptors.zipWithIndex.map { (passes, i) => (_, next) =>
              log += s"in$i"
              require(passes)
              val result = next()
              log += s"out$i"
              result
            },
          handler = _ =>
            log += "handler"
            require(handlerWorks)
            "ok"
          ,
          filters = List({ case _: Forbidden => "refused" })
        )
        val result = pipeline.run(())

        val allowed = guards.forall(identity)
        val entered = allowed && interceptors.forall(identity)
        val works = entered && handlerWorks
        val expected = untilFailure("guard", guards)
          ++ (if allowed then untilFailure("in", interceptors) else Nil)
          ++ (if entered then List("handler") else Nil)
          ++ (if works then interceptors.indices.reverse.map(i => s"out$i")
              else Nil)
        assertEquals(log.toList, expected)
        assertEquals(result.isSuccess, works || !allowed)
        if !allowed then assertEquals(result.get, "refused")
    }

  test("an error without a filter reaches the caller"):
    val pipeline =
      Pipeline[Unit, String](List(_ => false), Nil, _ => "secret", Nil)
    assert(pipeline.run(()).failed.get.isInstanceOf[Forbidden])
