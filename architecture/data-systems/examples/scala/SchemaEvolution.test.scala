package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SchemaEvolutionTest extends munit.ScalaCheckSuite:

  private val schemaV1 = Schema(
    version = 1,
    fields = Vector(
      FieldDefinition(1, "userId", FieldType.IntType, required = true),
      FieldDefinition(2, "username", FieldType.StringType, required = true)
    )
  )

  test("demonstrates backward compatibility: new reader schema reads old serialized data") {
    val schemaV2 = Schema(
      version = 2,
      fields = Vector(
        FieldDefinition(1, "userId", FieldType.IntType, required = true),
        FieldDefinition(2, "username", FieldType.StringType, required = true),
        FieldDefinition(
          3,
          "email",
          FieldType.StringType,
          required = false,
          defaultValue = Some("unknown@example.com")
        )
      )
    )

    val v1Bytes = BinarySchemaSerializer.encodeRecord(
      Map("userId" -> 101, "username" -> "alice"),
      schemaV1
    )
    val decodedV2 = BinarySchemaSerializer.decodeRecord(v1Bytes, schemaV2)
    assertEquals(decodedV2("userId"), 101)
    assertEquals(decodedV2("username"), "alice")
    assertEquals(decodedV2("email"), "unknown@example.com")
  }

  test("demonstrates forward compatibility: old reader schema reads new serialized data") {
    val schemaV2 = Schema(
      version = 2,
      fields = Vector(
        FieldDefinition(1, "userId", FieldType.IntType, required = true),
        FieldDefinition(2, "username", FieldType.StringType, required = true),
        FieldDefinition(3, "bio", FieldType.StringType, required = false)
      )
    )

    val v2Bytes = BinarySchemaSerializer.encodeRecord(
      Map("userId" -> 202, "username" -> "bob", "bio" -> "Distributed systems architect"),
      schemaV2
    )
    val decodedV1 = BinarySchemaSerializer.decodeRecord(v2Bytes, schemaV1)
    assertEquals(decodedV1("userId"), 202)
    assertEquals(decodedV1("username"), "bob")
    assert(!decodedV1.contains("bio"))
  }

  test("negative test: adding a required field with no default breaks backward compatibility") {
    val breakingSchemaV2 = Schema(
      version = 2,
      fields = Vector(
        FieldDefinition(1, "userId", FieldType.IntType, required = true),
        FieldDefinition(2, "username", FieldType.StringType, required = true),
        FieldDefinition(4, "securityToken", FieldType.StringType, required = true)
      )
    )
    val v1Bytes = BinarySchemaSerializer.encodeRecord(
      Map("userId" -> 303, "username" -> "charlie"),
      schemaV1
    )
    val error = intercept[IllegalArgumentException] {
      BinarySchemaSerializer.decodeRecord(v1Bytes, breakingSchemaV2)
    }
    assert(
      error.getMessage.contains("Deserialization failed: missing required field securityToken")
    )
  }

  test(
    "edge and negative cases: missing required on encode, defaults, unknown tags, UTF-8, and wire layout"
  ) {
    val error = intercept[IllegalArgumentException] {
      BinarySchemaSerializer.encodeRecord(Map("userId" -> 1), schemaV1)
    }
    assertEquals(error.getMessage, "Serialization failed: missing required field username")

    val intSchema = Schema(
      version = 1,
      fields = Vector(FieldDefinition(1, "n", FieldType.IntType, required = true))
    )
    val encodedOne = BinarySchemaSerializer.encodeRecord(Map("n" -> 1), intSchema)
    assertEquals(encodedOne.toVector, Vector[Byte](1, 1, 4, 0, 1, 0, 0, 0))
    val negative = BinarySchemaSerializer.encodeRecord(Map("n" -> -123456789), intSchema)
    assertEquals(BinarySchemaSerializer.decodeRecord(negative, intSchema)("n"), -123456789)

    val utf8Schema = Schema(
      version = 1,
      fields = Vector(FieldDefinition(7, "text", FieldType.StringType, required = true))
    )
    val text = "žluťoučký kůň 🐘"
    val utf8Bytes = BinarySchemaSerializer.encodeRecord(Map("text" -> text), utf8Schema)
    assertEquals(utf8Bytes.length, 4 + text.getBytes("UTF-8").length)
    assertEquals(BinarySchemaSerializer.decodeRecord(utf8Bytes, utf8Schema)("text"), text)

    val optionalSchema = Schema(
      version = 1,
      fields = Vector(
        FieldDefinition(1, "present", FieldType.IntType, required = false),
        FieldDefinition(2, "optionalAbsent", FieldType.StringType, required = false),
        FieldDefinition(
          3,
          "defaulted",
          FieldType.StringType,
          required = true,
          defaultValue = Some("fallback")
        )
      )
    )
    val partial = BinarySchemaSerializer.encodeRecord(Map.empty, optionalSchema)
    assertEquals(partial.length, 0)
    val decoded = BinarySchemaSerializer.decodeRecord(partial, optionalSchema)
    assertEquals(decoded, Map("defaulted" -> "fallback"))

    val duplicateTagSchema = Schema(
      version = 1,
      fields = Vector(
        FieldDefinition(1, "a", FieldType.IntType, required = true),
        FieldDefinition(1, "b", FieldType.IntType, required = true)
      )
    )
    val duplicateBytes =
      BinarySchemaSerializer.encodeRecord(Map("a" -> 1, "b" -> 2), duplicateTagSchema)
    val reader = Schema(
      version = 1,
      fields = Vector(FieldDefinition(1, "value", FieldType.IntType, required = true))
    )
    assertEquals(BinarySchemaSerializer.decodeRecord(duplicateBytes, reader)("value"), 2)

    val emptySchema = Schema(version = 1, fields = Vector.empty)
    assertEquals(BinarySchemaSerializer.decodeRecord(Array.emptyByteArray, emptySchema), Map.empty)

    val truncatedHeader = intercept[IllegalArgumentException] {
      BinarySchemaSerializer.decodeRecord(Array[Byte](1, 2), intSchema)
    }
    assert(truncatedHeader.getMessage.contains("truncated field header"))
    val truncatedPayload = intercept[IllegalArgumentException] {
      BinarySchemaSerializer.decodeRecord(Array[Byte](1, 1, 2, 0, 0, 0), intSchema)
    }
    assert(truncatedPayload.getMessage.contains("int payload shorter than 4 bytes"))
  }

  private val genTypedValue: Gen[(FieldType, Any)] =
    Gen.oneOf(
      for value <- Gen.choose(-1000000, 1000000) yield (FieldType.IntType, value: Any),
      for
        length <- Gen.choose(0, 10)
        chars <- Gen.listOfN(
          length,
          Gen.oneOf(Gen.alphaNumChar, Gen.const('é'), Gen.const('_'), Gen.const('-'))
        )
      yield (FieldType.StringType, chars.mkString: Any)
    )

  private val genTypedValues: Gen[List[(FieldType, Any)]] =
    for
      count <- Gen.choose(0, 4)
      values <- Gen.listOfN(count, genTypedValue)
    yield values

  property("encode and decode round-trip arbitrary typed schemas including reordered readers") {
    forAll(genTypedValues) { typedValues =>
      val schema = Schema(
        version = 3,
        fields = typedValues.zipWithIndex.map { case ((fieldType, _), index) =>
          FieldDefinition(index + 1, s"field${index + 1}", fieldType, required = true)
        }
      )
      val data = typedValues.zipWithIndex.map { case ((_, value), index) =>
        s"field${index + 1}" -> value
      }.toMap

      val bytes = BinarySchemaSerializer.encodeRecord(data, schema)
      assertEquals(BinarySchemaSerializer.decodeRecord(bytes, schema), data)

      val reordered = schema.copy(fields = schema.fields.reverse)
      assertEquals(BinarySchemaSerializer.decodeRecord(bytes, reordered), data)
    }
  }
