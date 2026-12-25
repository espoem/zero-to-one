package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class FramesSuite extends ScalaCheckSuite:
  property("messages survive any cut of the stream"):
    val texts = Gen.listOf(Gen.asciiStr.map(_ + "🏠"))
    forAll(texts, Gen.listOf(Gen.choose(0, 200))) { (sent, cuts) =>
      val stream = sent.map(Frames.frame).mkString
      val ends = cuts.map(_.min(stream.length)).sorted :+ stream.length
      val (received, rest, _) = ends.foldLeft((List.empty[String], "", 0)) {
        case ((messages, rest, start), end) =>
          val (more, left) =
            Frames.read(rest + stream.substring(start, end), 1000)
          (messages ++ more, left, end)
      }
      assertEquals(received, sent)
      assertEquals(rest, "")
    }

  test("the length counts UTF-16 units"):
    assertEquals(Frames.frame("é"), "1#é")
    assertEquals(Frames.frame("🏠"), "2#🏠")

  test("a wrong length is an error"):
    for buffer <- List("GET / HTTP/1.1", "#", "101") do
      intercept[IllegalArgumentException](Frames.read(buffer, 100))
