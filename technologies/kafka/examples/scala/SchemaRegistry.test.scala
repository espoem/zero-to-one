package kafkatrack

import munit.FunSuite
import java.nio.charset.StandardCharsets

class SchemaRegistrySuite extends FunSuite:
  private def order(fields: Field*): Schema.Record =
    Schema.Record("Order", fields.toVector)

  private val idField = Field("id", Schema.Str)
  private val currencyField = Field("currency", Schema.Str)
  private val v1 = order(idField)
  private val v2 =
    order(idField, currencyField.copy(default = Some(Value.Str("EUR"))))
  private val v3 = order(idField, currencyField)

  test("BACKWARD compares only with the latest version") {
    val plain = new SchemaRegistry(Compatibility.BACKWARD)
    for schema <- Vector(v1, v2, v3) do plain.register("orders-value", schema)
    assert(!canRead(v3, v1), "the newest reader fails on the oldest records")

    val transitive = new SchemaRegistry(Compatibility.BACKWARD_TRANSITIVE)
    transitive.register("orders-value", v1)
    transitive.register("orders-value", v2)
    interceptMessage[IllegalArgumentException]("incompatible schema") {
      transitive.register("orders-value", v3)
    }
  }

  test("FORWARD accepts a new required field and BACKWARD refuses it") {
    val forward = new SchemaRegistry(Compatibility.FORWARD)
    forward.register("orders-value", v1)
    forward.register("orders-value", v3)
    val backward = new SchemaRegistry(Compatibility.BACKWARD)
    backward.register("orders-value", v1)
    interceptMessage[IllegalArgumentException]("incompatible schema") {
      backward.register("orders-value", v3)
    }
  }

  test("the same schema has one ID in all subjects") {
    val registry = new SchemaRegistry()
    assertEquals(
      registry.register("orders-value", v1),
      registry.register("archive-value", v1)
    )
    assertNotEquals(
      registry.register("orders-value", v2),
      registry.register("orders-value", v1)
    )
    assertEquals(registry.versions("orders-value").length, 2)
  }

  test("a message without the schema prefix is refused") {
    val unframed = unframe(frame(258, "x".getBytes(StandardCharsets.UTF_8)))
    assertEquals(unframed.schemaId, 258)
    assertEquals(new String(unframed.payload, StandardCharsets.UTF_8), "x")
    val prefixHex =
      frame(258, Array.emptyByteArray).map(b => f"$b%02x").mkString
    assertEquals(prefixHex, "0000000102")
    interceptMessage[IllegalArgumentException]("the message has no schema ID") {
      unframe("""{"id":"o-1"}""".getBytes(StandardCharsets.UTF_8))
    }
  }
