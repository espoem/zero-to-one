package kafkatrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import org.scalacheck.Test

class AvroCodecSuite extends ScalaCheckSuite:
  override def scalaCheckTestParameters: Test.Parameters =
    super.scalaCheckTestParameters.withMinSuccessfulTests(1000)

  private def order(fields: Field*): Schema.Record =
    Schema.Record("Order", fields.toVector)

  private val idField = Field("id", Schema.Str)
  private val currencyField = Field("currency", Schema.Str)
  private val v1 = order(idField)
  private val v2 =
    order(idField, currencyField.copy(default = Some(Value.Str("EUR"))))

  private val primitiveGen: Gen[Schema] =
    Gen.oneOf(
      Schema.Boolean,
      Schema.Int,
      Schema.Long,
      Schema.Double,
      Schema.Str
    )

  private val symbolsGen: Gen[Vector[String]] =
    Gen.someOf("A", "B", "C").suchThat(_.nonEmpty).map(_.toVector)

  private def enumGen(name: String): Gen[Schema] =
    symbolsGen.flatMap { list =>
      Gen.option(Gen.oneOf(list)).map { fallback =>
        Schema.Enum(name, list, fallback)
      }
    }

  private def fieldTypeGen(name: String): Gen[Schema] =
    Gen.oneOf(
      primitiveGen,
      enumGen(s"${name}_type"),
      primitiveGen.map(t => Schema.Union(Vector(Schema.Null, t)))
    )

  private def valueOf(schema: Schema): Gen[Value] =
    schema match
      case Schema.Union(branches) =>
        Gen.oneOf(branches).flatMap(valueOf)
      case Schema.Record(_, fields) =>
        Gen
          .sequence[Vector[(String, Value)], (String, Value)](
            fields.map(field => valueOf(field.schema).map(v => field.name -> v))
          )
          .map(entries => Value.Record(entries.toMap))
      case Schema.Enum(_, symbols, _) =>
        Gen.oneOf(symbols).map(Value.Str.apply)
      case Schema.Boolean =>
        Gen.oneOf(true, false).map(Value.Bool.apply)
      case Schema.Int =>
        Gen.choose(Int.MinValue, Int.MaxValue).map(Value.IntVal.apply)
      case Schema.Long =>
        Gen.choose(Long.MinValue, Long.MaxValue).map(Value.LongVal.apply)
      case Schema.Double =>
        Gen.double.suchThat(!_.isNaN).map(Value.DoubleVal.apply)
      case Schema.Str =>
        Gen.asciiPrintableStr.map(Value.Str.apply)
      case Schema.Null =>
        Gen.const(Value.Null)

  private def fieldGen(name: String): Gen[Field] =
    fieldTypeGen(name).flatMap { schema =>
      val first = schema match
        case Schema.Union(branches) => branches.head
        case other                  => other
      Gen.option(valueOf(first)).map(default => Field(name, schema, default))
    }

  private val recordSchemaGen: Gen[Schema.Record] =
    for
      a <- Gen.option(fieldGen("a"))
      b <- Gen.option(fieldGen("b"))
      c <- Gen.option(fieldGen("c"))
    yield order(Vector(a, b, c).flatten*)

  test("a new reader fills a missing field with its default") {
    val old = encode(v1, Value.Record(Map("id" -> Value.Str("o-1"))))
    assertEquals(
      decode(old, v1, v2),
      Value.Record(
        Map("id" -> Value.Str("o-1"), "currency" -> Value.Str("EUR"))
      )
    )
  }

  test("an old reader skips a field it does not know") {
    val written = order(currencyField, idField)
    val data = encode(
      written,
      Value.Record(
        Map("currency" -> Value.Str("CZK"), "id" -> Value.Str("o-1"))
      )
    )
    assertEquals(
      decode(data, written, v1),
      Value.Record(Map("id" -> Value.Str("o-1")))
    )
  }

  test(
    "decoding with the wrong writer schema returns wrong data without an error"
  ) {
    val written = order(Field("net", Schema.Long), Field("tax", Schema.Long))
    val guessed = order(Field("tax", Schema.Long), Field("net", Schema.Long))
    val data = encode(
      written,
      Value.Record(
        Map("net" -> Value.LongVal(100L), "tax" -> Value.LongVal(21L))
      )
    )
    assertEquals(
      decode(data, guessed),
      Value.Record(
        Map("tax" -> Value.LongVal(100L), "net" -> Value.LongVal(21L))
      )
    )
  }

  test("a new enum symbol breaks old readers unless their enum has a default") {
    def status(
        symbols: Vector[String],
        fallback: Option[String] = None
    ): Schema =
      Schema.Enum("Status", symbols, fallback)

    val next = status(Vector("PAID", "REFUNDED"))
    assert(!canRead(status(Vector("PAID")), next))
    val tolerant = status(Vector("UNKNOWN", "PAID"), Some("UNKNOWN"))
    assertEquals(
      decode(encode(next, Value.Str("REFUNDED")), next, tolerant),
      Value.Str("UNKNOWN")
    )
  }

  property("encode and decode round trip generated records") {
    val pairGen =
      for
        schema <- recordSchemaGen
        value <- valueOf(schema)
      yield (schema, value)
    forAll(pairGen) { case (schema, value) =>
      val data = encode(schema, value)
      assertEquals(decode(data, schema), value)
    }
  }

  property(
    "canRead implies decode succeeds and returns exactly the reader's fields"
  ) {
    val tripleGen =
      for
        writer <- recordSchemaGen
        reader <- recordSchemaGen
        value <- valueOf(writer)
      yield (writer, reader, value)
    forAll(tripleGen) { case (writer, reader, value) =>
      if canRead(reader, writer) then
        val data = encode(writer, value)
        decode(data, writer, reader) match
          case Value.Record(fields) =>
            assertEquals(fields.keySet, reader.fields.map(_.name).toSet)
          case other =>
            fail(s"expected record value, got $other")
    }
  }
