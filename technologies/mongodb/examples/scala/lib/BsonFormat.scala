package mongotrack

import java.io.ByteArrayOutputStream
import java.nio.charset.StandardCharsets.UTF_8
import java.nio.{ByteBuffer, ByteOrder}
import java.time.Instant

/** An ObjectId: 12 bytes, written as 24 hexadecimal digits. */
final case class ObjectId(hex: String):
  require(hex.matches("[0-9a-f]{24}"), "an ObjectId has 24 hexadecimal digits")

  /** The first four bytes are the creation time in seconds. */
  def createdAt: Instant =
    Instant.ofEpochSecond(java.lang.Long.parseLong(hex.take(8), 16))

/** The types of a document that this track needs. */
enum Value:
  case Null
  case Bool(value: Boolean)
  case Int32(value: Int)
  case Int64(value: Long)
  case Num(value: Double)
  case Text(value: String)
  case Date(value: Instant)
  case Id(value: ObjectId)
  case Arr(items: List[Value])
  case Doc(fields: List[(String, Value)])

/** Reads and writes documents in the binary format BSON. */
object BsonFormat:
  import Value.*

  private def little(size: Int): ByteBuffer =
    ByteBuffer.allocate(size).order(ByteOrder.LITTLE_ENDIAN)
  private def int32(value: Int): Array[Byte] = little(4).putInt(value).array
  private def int64(value: Long): Array[Byte] = little(8).putLong(value).array

  /** The type number of a value, and its bytes. */
  private def encodeValue(value: Value): (Int, Array[Byte]) = value match
    case Null     => (0x0a, Array.empty)
    case Bool(v)  => (0x08, Array[Byte](if v then 1 else 0))
    case Int32(v) => (0x10, int32(v))
    case Int64(v) => (0x12, int64(v))
    case Num(v)   => (0x01, little(8).putDouble(v).array)
    case Text(v)  =>
      val text = v.getBytes(UTF_8)
      (0x02, int32(text.length + 1) ++ text :+ 0.toByte)
    case Date(v) => (0x09, int64(v.toEpochMilli))
    case Id(v)   =>
      (0x07, v.hex.grouped(2).map(Integer.parseInt(_, 16).toByte).toArray)
    case Arr(items) =>
      (
        0x04,
        encode(Doc(items.zipWithIndex.map((item, i) => (i.toString, item))))
      )
    case document: Doc => (0x03, encode(document))

  /** Writes a document as BSON. */
  def encode(document: Doc): Array[Byte] =
    val body = ByteArrayOutputStream()
    for (name, value) <- document.fields do
      require(
        !name.contains('\u0000'),
        "a field name cannot contain a null character"
      )
      val (kind, bytes) = encodeValue(value)
      // invariant: body holds the complete elements of all earlier fields, in their order
      body.write(kind)
      body.writeBytes(name.getBytes(UTF_8) :+ 0.toByte)
      body.writeBytes(bytes)
    int32(4 + body.size + 1) ++ body.toByteArray :+ 0.toByte

  /** Reads one BSON document. */
  def decode(bytes: Array[Byte]): Doc =
    val in = ByteBuffer.wrap(bytes).order(ByteOrder.LITTLE_ENDIAN)
    require(
      in.getInt(0) == bytes.length && bytes.last == 0,
      "the length does not fit the document"
    )
    val fields = List.newBuilder[(String, Value)]
    var at = 4
    while at < bytes.length - 1 do
      val nameEnd = bytes.indexOf(0.toByte, at + 1)
      val (value, size) = decodeValue(bytes(at), in, nameEnd + 1)
      fields += ((String(bytes, at + 1, nameEnd - at - 1, UTF_8), value))
      at = nameEnd + 1 + size
    Doc(fields.result())

  private def decodeValue(kind: Int, in: ByteBuffer, at: Int): (Value, Int) =
    def slice(size: Int): Array[Byte] = in.array.slice(at, at + size)
    kind match
      case 0x01 => (Num(in.getDouble(at)), 8)
      case 0x02 =>
        val length = in.getInt(at)
        (Text(String(in.array, at + 4, length - 1, UTF_8)), 4 + length)
      case 0x03 => (decode(slice(in.getInt(at))), in.getInt(at))
      case 0x04 =>
        (Arr(decode(slice(in.getInt(at))).fields.map(_(1))), in.getInt(at))
      case 0x07 =>
        (Id(ObjectId(slice(12).map(b => f"${b & 0xff}%02x").mkString)), 12)
      case 0x08  => (Bool(in.get(at) == 1), 1)
      case 0x09  => (Date(Instant.ofEpochMilli(in.getLong(at))), 8)
      case 0x0a  => (Null, 0)
      case 0x10  => (Int32(in.getInt(at)), 4)
      case 0x12  => (Int64(in.getLong(at)), 8)
      case other =>
        throw IllegalArgumentException(s"type $other is not supported here")
