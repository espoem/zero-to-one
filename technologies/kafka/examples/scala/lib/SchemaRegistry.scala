package kafkatrack

import java.nio.{ByteBuffer, ByteOrder}
import scala.collection.mutable

enum Compatibility:
  case NONE
  case BACKWARD
  case BACKWARD_TRANSITIVE
  case FORWARD
  case FORWARD_TRANSITIVE
  case FULL
  case FULL_TRANSITIVE

final case class FramedMessage(schemaId: Int, payload: Array[Byte])

/** Stores the versions of each subject and refuses a version that breaks the
  * chosen rule.
  */
class SchemaRegistry(compatibility: Compatibility = Compatibility.BACKWARD):
  private val schemas = mutable.ArrayBuffer.empty[Schema]
  private val subjects = mutable.Map.empty[String, Vector[Int]]

  /** Returns the ID of the schema. The same schema has the same ID in every
    * subject.
    */
  def register(subject: String, schema: Schema): Int =
    val known = schemas.indexOf(schema) + 1
    val versions = subjects.getOrElse(subject, Vector.empty)
    if versions.contains(known) then return known
    if !accepts(schema, versions) then
      throw IllegalArgumentException("incompatible schema")
    val id =
      if known != 0 then known
      else
        schemas += schema
        schemas.size
    subjects(subject) = versions :+ id
    id

  def byId(id: Int): Schema =
    if id < 1 || id > schemas.size then
      throw IllegalArgumentException(s"unknown schema ID $id")
    schemas(id - 1)

  def versions(subject: String): Vector[Schema] =
    subjects.getOrElse(subject, Vector.empty).map(byId)

  private def accepts(schema: Schema, versions: Vector[Int]): Boolean =
    val parts = compatibility.toString.split("_")
    val mode = parts(0)
    val compared = if parts.length > 1 then versions else versions.takeRight(1)
    compared.forall { id =>
      val other = byId(id)
      val backwardOk =
        !((mode == "BACKWARD" || mode == "FULL") && !canRead(schema, other))
      val forwardOk =
        !((mode == "FORWARD" || mode == "FULL") && !canRead(other, schema))
      backwardOk && forwardOk
    }

private val PrefixBytes = 5

/** Puts the magic byte 0 and the schema ID in front of the payload. */
def frame(schemaId: Int, payload: Array[Byte]): Array[Byte] =
  val buffer = ByteBuffer
    .allocate(PrefixBytes + payload.length)
    .order(ByteOrder.BIG_ENDIAN)
  buffer.put(0.toByte)
  buffer.putInt(schemaId)
  buffer.put(payload)
  buffer.array()

def unframe(message: Array[Byte]): FramedMessage =
  if message.length < PrefixBytes || message(0) != 0.toByte then
    throw IllegalArgumentException("the message has no schema ID")
  val schemaId =
    ByteBuffer.wrap(message, 1, 4).order(ByteOrder.BIG_ENDIAN).getInt
  val payload =
    java.util.Arrays.copyOfRange(message, PrefixBytes, message.length)
  FramedMessage(schemaId, payload)
