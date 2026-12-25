package mongotrack

import java.time.Instant

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import BsonFormat.{decode, encode}
import Value.*

class BsonFormatSuite extends ScalaCheckSuite:
  private val text =
    Gen.stringOf(Gen.oneOf(Gen.alphaNumChar, Gen.oneOf('ž', '€', ' ')))
  private val leaf: Gen[Value] = Gen.oneOf(
    Gen.const(Null),
    Gen.oneOf(true, false).map(Bool(_)),
    Gen.chooseNum(Int.MinValue, Int.MaxValue).map(Int32(_)),
    Gen.chooseNum(Long.MinValue, Long.MaxValue).map(Int64(_)),
    Gen.double.map(Num(_)),
    text.map(Text(_)),
    Gen
      .chooseNum(-1_000_000_000_000L, 1_000_000_000_000L)
      .map(ms => Date(Instant.ofEpochMilli(ms))),
    Gen
      .listOfN(24, Gen.oneOf("0123456789abcdef"))
      .map(digits => Id(ObjectId(digits.mkString)))
  )
  private def value(depth: Int): Gen[Value] =
    if depth == 0 then leaf
    else
      Gen.oneOf(
        leaf,
        Gen.choose(0, 4).flatMap(Gen.listOfN(_, value(depth - 1))).map(Arr(_)),
        document(depth - 1)
      )
  private def document(depth: Int): Gen[Doc] =
    Gen
      .choose(0, 4)
      .flatMap(Gen.listOfN(_, Gen.zip(text, value(depth))))
      .map(Doc(_))

  test("a small document has the bytes that the specification describes"):
    val bytes = encode(Doc(List("name" -> Text("Ada"), "age" -> Int32(36))))
    assertEquals(
      bytes.map(b => f"${b & 0xff}%02x").mkString,
      "1c000000" + "02" + "6e616d6500" + "04000000" + "41646100" + "10" + "61676500" + "24000000" + "00"
    )

  property("decoding returns the document that was encoded"):
    forAll(document(3))(d => assertEquals(decode(encode(d)), d))

  test("the order of the fields is part of the document"):
    val ab = encode(Doc(List("a" -> Int32(1), "b" -> Int32(2))))
    val ba = encode(Doc(List("b" -> Int32(2), "a" -> Int32(1))))
    assertNotEquals(ab.toList, ba.toList)

  test("an ObjectId contains its creation time in whole seconds"):
    val id = ObjectId("65920080aabbccddee000001")
    assertEquals(id.createdAt, Instant.parse("2024-01-01T00:00:00Z"))
    intercept[IllegalArgumentException](ObjectId("42"))

  test("a cut document is rejected"):
    intercept[IllegalArgumentException](
      decode(encode(Doc(List("name" -> Text("Ada")))).init)
    )
