package valkeytrack

import java.nio.charset.StandardCharsets.UTF_8
import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.*

class RespSuite extends ScalaCheckSuite:
  private def read(text: String): Option[Reply] =
    Resp.parseReply(text.getBytes(UTF_8)).map(_.value)

  /** The server side of the protocol, for the tests. */
  private def encode(reply: Reply): String = reply match
    case Reply.Missing        => "_\r\n"
    case Reply.Bool(value)    => if value then "#t\r\n" else "#f\r\n"
    case Reply.Integer(value) => s":$value\r\n"
    case Reply.Text(value)    =>
      s"$$${value.getBytes(UTF_8).length}\r\n$value\r\n"
    case Reply.Items(values) =>
      s"*${values.length}\r\n${values.map(encode).mkString}"
    case other => fail(s"not generated: $other")

  test("the length of a bulk string counts bytes"):
    assertEquals(
      String(Resp.encodeCommand("GET", "žluť"), UTF_8),
      "*2\r\n$3\r\nGET\r\n$6\r\nžluť\r\n"
    )

  test("reads every type of reply"):
    assertEquals(read("+OK\r\n"), Some(Reply.Text("OK")))
    assertEquals(read("-ERR no\r\n"), Some(Reply.Failure("ERR no")))
    assertEquals(
      read(":9223372036854775807\r\n"),
      Some(Reply.Integer(Long.MaxValue))
    )
    assertEquals(
      read(",-inf\r\n"),
      Some(Reply.Decimal(Double.NegativeInfinity))
    )
    assertEquals(
      read("%1\r\n+a\r\n:1\r\n"),
      Some(Reply.Pairs(Map(Reply.Text("a") -> Reply.Integer(1))))
    )
    assertEquals(
      read(">1\r\n+message\r\n"),
      Some(Reply.Push(Vector(Reply.Text("message"))))
    )
    intercept[IllegalArgumentException](read("?1\r\n"))

  test("a missing value and an empty value are different"):
    assertEquals(read("$-1\r\n"), Some(Reply.Missing))
    assertEquals(read("$0\r\n\r\n"), Some(Reply.Text("")))
    assertEquals(read("$5\r\nab"), None)

  private def replies(depth: Int): Gen[Reply] =
    val leaf = Gen.oneOf(
      Gen.const(Reply.Missing),
      Gen.oneOf(true, false).map(Reply.Bool(_)),
      Gen.long.map(Reply.Integer(_)),
      Gen.asciiPrintableStr.map(text => Reply.Text(text + "ž"))
    )
    if depth == 0 then leaf
    else
      Gen.oneOf(
        leaf,
        Gen
          .choose(0, 4)
          .flatMap(Gen.listOfN(_, replies(depth - 1)))
          .map(values => Reply.Items(values.toVector))
      )

  property("replies survive any division into pieces"):
    forAll(
      Gen.choose(0, 5).flatMap(Gen.listOfN(_, replies(2))),
      Gen.choose(1, 9)
    ): (sent, size) =>
      val reader = ReplyReader()
      val seen = sent
        .map(encode)
        .mkString
        .getBytes(UTF_8)
        .grouped(size)
        .flatMap(reader.push)
        .toList
      assertEquals(seen, sent)
