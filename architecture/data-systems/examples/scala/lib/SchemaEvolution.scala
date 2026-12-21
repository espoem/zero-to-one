package datasys

import java.io.ByteArrayOutputStream
import java.nio.charset.StandardCharsets
import scala.collection.mutable

enum FieldType:
  case IntType, StringType

final case class FieldDefinition(
    tag: Int,
    name: String,
    fieldType: FieldType,
    required: Boolean,
    defaultValue: Option[Any] = None
)

final case class Schema(version: Int, fields: Seq[FieldDefinition])

/** Tagged binary record encoder/decoder supporting forward and backward schema evolution. */
object BinarySchemaSerializer:
  private def int32LittleEndian(value: Int): Array[Byte] =
    Array(
      (value & 0xff).toByte,
      ((value >>> 8) & 0xff).toByte,
      ((value >>> 16) & 0xff).toByte,
      ((value >>> 24) & 0xff).toByte
    )

  private def int32FromLittleEndian(bytes: Array[Byte]): Int =
    (bytes(0) & 0xff) |
      ((bytes(1) & 0xff) << 8) |
      ((bytes(2) & 0xff) << 16) |
      ((bytes(3) & 0xff) << 24)

  private def requireInt(value: Any, fieldName: String): Int =
    value match
      case number: Number => number.intValue
      case _ =>
        throw new IllegalArgumentException(
          s"Serialization failed: field $fieldName expects an int"
        )

  def encodeRecord(data: Map[String, Any], schema: Schema): Array[Byte] =
    val output = new ByteArrayOutputStream()

    schema.fields.foreach { field =>
      data.get(field.name) match
        case Some(value) =>
          val (typeCode, payload) = field.fieldType match
            case FieldType.IntType =>
              (1, int32LittleEndian(requireInt(value, field.name)))
            case FieldType.StringType =>
              val text = value match
                case str: String => str
                case other       => String.valueOf(other)
              (2, text.getBytes(StandardCharsets.UTF_8))

          val header = new Array[Byte](4)
          header(0) = field.tag.toByte
          header(1) = typeCode.toByte
          val length = payload.length
          header(2) = (length & 0xff).toByte
          header(3) = ((length >>> 8) & 0xff).toByte
          output.write(header, 0, header.length)
          output.write(payload, 0, payload.length)
        case None =>
          if field.required && field.defaultValue.isEmpty then
            throw new IllegalArgumentException(
              s"Serialization failed: missing required field ${field.name}"
            )
    }

    output.toByteArray

  def decodeRecord(bytes: Array[Byte], readerSchema: Schema): Map[String, Any] =
    val parsedFields = mutable.LinkedHashMap.empty[Int, Any]
    var offset = 0

    while offset < bytes.length do
      if offset + 4 > bytes.length then
        throw new IllegalArgumentException("Decode failed: truncated field header")
      val tag = bytes(offset) & 0xff
      val typeCode = bytes(offset + 1) & 0xff
      val length = (bytes(offset + 2) & 0xff) | ((bytes(offset + 3) & 0xff) << 8)
      offset += 4

      val end = math.min(offset + length, bytes.length)
      val payload = java.util.Arrays.copyOfRange(bytes, offset, end)
      offset += length

      val value: Any =
        if typeCode == 1 then
          if payload.length < 4 then
            throw new IllegalArgumentException("Decode failed: int payload shorter than 4 bytes")
          int32FromLittleEndian(payload)
        else new String(payload, StandardCharsets.UTF_8)
      parsedFields(tag) = value

    val result = mutable.LinkedHashMap.empty[String, Any]
    readerSchema.fields.foreach { field =>
      parsedFields.get(field.tag) match
        case Some(value) => result(field.name) = value
        case None =>
          field.defaultValue match
            case Some(defaultValue) => result(field.name) = defaultValue
            case None =>
              if field.required then
                throw new IllegalArgumentException(
                  s"Deserialization failed: missing required field ${field.name} (tag ${field.tag})"
                )
    }
    result.toMap
