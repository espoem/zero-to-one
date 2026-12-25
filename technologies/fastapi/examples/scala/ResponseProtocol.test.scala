package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import Message.{Body, Start}

class ResponseProtocolSuite extends ScalaCheckSuite:
  private val message = Gen.oneOf(
    Gen.option(Gen.choose(0, 4)).map(Start(_)),
    for
      size <- Gen.choose(0, 3)
      more <- Gen.oneOf(true, false)
    yield Body(size, more)
  )

  /** The rule in one sentence: a start, then bodies, the last one without
    * `more`.
    */
  private def isComplete(messages: List[Message]): Boolean = messages match
    case Start(length) :: rest =>
      val sizes = rest.collect { case Body(size, _) => size }
      val more = rest.collect { case Body(_, more) => more }
      sizes.size == rest.size && more.lastOption.contains(false) &&
      more.count(!_) == 1 && length.forall(_ == sizes.sum)
    case _ => false

  property(
    "a response is complete exactly if its messages follow the protocol"
  ):
    forAll(Gen.choose(0, 5).flatMap(Gen.listOfN(_, message))) { messages =>
      val end = messages.foldLeft[Either[String, ResponseState]](
        Right(ResponseState.Waiting)
      )((state, next) => state.flatMap(_.accept(next)))
      assertEquals(end == Right(ResponseState.Complete), isComplete(messages))
    }

  test("only an application that fails before the start gets an error page"):
    assertEquals(ResponseState.Waiting.afterFailure, "send 500")
    assertEquals(ResponseState.Started(None).afterFailure, "close connection")
    assertEquals(ResponseState.Complete.afterFailure, "nothing")
