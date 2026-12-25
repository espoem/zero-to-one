package kafkatrack

import java.nio.charset.StandardCharsets
import java.nio.{ByteBuffer, ByteOrder}
import scala.collection.mutable

/** The part of Avro that this module needs. Arrays, maps, bytes and references
  * are left out.
  */
enum Schema:
  case Null
  case Boolean
  case Int
  case Long
  case Double
  case Str
  case Union(branches: Vector[Schema])
  case Record(name: String, fields: Vector[Field])
  case Enum(
      name: String,
      symbols: Vector[String],
      /** Used by a reader when it does not know the symbol. */
      default: Option[String] = None
  )

final case class Field(
    name: String,
    schema: Schema,
    /** Used by a reader when the writer did not know the field. */
    default: Option[Value] = None
)

enum Value:
  case Null
  case Bool(value: Boolean)
  case IntVal(value: Int)
  case LongVal(value: Long)
  case DoubleVal(value: Double)
  case Str(value: String)
  case Record(fields: Map[String, Value])

private def encodeVarint(value: Long): Array[Byte] =
  // Signed variable-length integer: ZigZag, then seven bits per byte.
  var rest = (value << 1) ^ (value >> 63)
  val out = mutable.ArrayBuffer.empty[Byte]
  while java.lang.Long.compareUnsigned(rest, 0x7fL) > 0 do
    out += ((rest & 0x7fL) | 0x80L).toByte
    rest >>>= 7
  out += rest.toByte
  out.toArray

/** Reads values from left to right. */
private final class ByteReader(data: Array[Byte]):
  var position: Int = 0

  def varint(): Long =
    var result = 0L
    var shift = 0
    var done = false
    while !done do
      val byte = bytes(1)(0) & 0xff
      result |= (byte & 0x7f).toLong << shift
      if byte < 0x80 then done = true
      else shift += 7
    (result >>> 1) ^ -(result & 1L)

  def bytes(length: Int): Array[Byte] =
    if length < 0 || position.toLong + length.toLong > data.length.toLong then
      throw IllegalArgumentException("the data ends too early")
    val slice = java.util.Arrays.copyOfRange(data, position, position + length)
    position += length
    slice

private def isWider(reader: Schema, writer: Schema): Boolean =
  (writer, reader) match
    case (Schema.Int, Schema.Long)    => true
    case (Schema.Int, Schema.Double)  => true
    case (Schema.Long, Schema.Double) => true
    case _                            => false

/** Can a program with schema `reader` read everything that was written with
  * schema `writer`?
  */
def canRead(reader: Schema, writer: Schema): Boolean =
  (reader, writer) match
    case (_, Schema.Union(branches)) =>
      branches.forall(branch => canRead(reader, branch))
    case (Schema.Union(branches), _) =>
      branches.exists(branch => canRead(branch, writer))
    case (
          Schema.Enum(rName, rSymbols, rDefault),
          Schema.Enum(wName, wSymbols, _)
        ) =>
      rName == wName && (rDefault.isDefined || wSymbols.forall(
        rSymbols.contains
      ))
    case (Schema.Record(rName, rFields), Schema.Record(wName, wFields)) =>
      rName == wName && rFields.forall { field =>
        wFields.find(_.name == field.name) match
          case Some(written) => canRead(field.schema, written.schema)
          case None          => field.default.isDefined
      }
    case _ =>
      reader == writer || isWider(reader, writer)

/** Writes only values. Names and types are not in the bytes. */
def encode(schema: Schema, value: Value): Array[Byte] =
  schema match
    case Schema.Union(branches) =>
      val branch = branches.indexWhere(candidate => matches(candidate, value))
      if branch == -1 then
        throw IllegalArgumentException("the value fits no branch of the union")
      encodeVarint(branch.toLong) ++ encode(branches(branch), value)
    case _ if !matches(schema, value) =>
      throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Enum(_, symbols, _) =>
      value match
        case Value.Str(symbol) => encodeVarint(symbols.indexOf(symbol).toLong)
        case _                 =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Record(_, fields) =>
      value match
        case Value.Record(entries) =>
          val out = mutable.ArrayBuffer.empty[Byte]
          for field <- fields do
            out ++= encode(field.schema, entries(field.name))
          out.toArray
        case _ =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Null =>
      Array.emptyByteArray
    case Schema.Boolean =>
      value match
        case Value.Bool(b) => Array(if b then 1.toByte else 0.toByte)
        case _             =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Int =>
      value match
        case Value.IntVal(n) => encodeVarint(n.toLong)
        case _               =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Long =>
      value match
        case Value.LongVal(n) => encodeVarint(n)
        case _                =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Double =>
      value match
        case Value.DoubleVal(d) =>
          ByteBuffer
            .allocate(8)
            .order(ByteOrder.LITTLE_ENDIAN)
            .putDouble(d)
            .array()
        case _ =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")
    case Schema.Str =>
      value match
        case Value.Str(s) =>
          val text = s.getBytes(StandardCharsets.UTF_8)
          encodeVarint(text.length.toLong) ++ text
        case _ =>
          throw IllegalArgumentException(s"not a valid ${describe(schema)}")

/** Reads bytes written with `writer` and returns the value in the shape of
  * `writer`.
  */
def decode(data: Array[Byte], writer: Schema): Value =
  decode(data, writer, writer)

/** Reads bytes written with `writer` and returns the value in the shape of
  * `reader`.
  */
def decode(data: Array[Byte], writer: Schema, reader: Schema): Value =
  if !canRead(reader, writer) then
    throw IllegalArgumentException("the reader schema cannot read this data")
  val source = new ByteReader(data)
  val value = resolve(source, writer, reader)
  if source.position != data.length then
    throw IllegalArgumentException("bytes are left over")
  value

private def resolve(source: ByteReader, writer: Schema, reader: Schema): Value =
  (writer, reader) match
    case (Schema.Union(branches), _) =>
      val branch = source.varint().toInt
      if branch < 0 || branch >= branches.length then
        throw IllegalArgumentException(s"union branch $branch is out of range")
      resolve(source, branches(branch), reader)
    case (_, Schema.Union(branches)) =>
      val wanted = branches
        .find(branch => canRead(branch, writer))
        .getOrElse(
          throw IllegalArgumentException("the schemas do not match")
        )
      resolve(source, writer, wanted)
    case (Schema.Enum(_, wSymbols, _), Schema.Enum(_, rSymbols, rDefault)) =>
      val index = source.varint().toInt
      if index < 0 || index >= wSymbols.length then
        throw IllegalArgumentException(s"enum symbol $index is out of range")
      val symbol = wSymbols(index)
      if rSymbols.contains(symbol) then Value.Str(symbol)
      else
        rDefault match
          case Some(fallback) => Value.Str(fallback)
          case None           =>
            throw IllegalArgumentException("the schemas do not match")
    case (wRec: Schema.Record, rRec: Schema.Record) =>
      resolveRecord(source, wRec, rRec)
    case (Schema.Null, _) =>
      Value.Null
    case (Schema.Boolean, _) =>
      Value.Bool(source.bytes(1)(0) == 1.toByte)
    case (Schema.Int, Schema.Double) | (Schema.Long, Schema.Double) =>
      Value.DoubleVal(source.varint().toDouble)
    case (Schema.Int, Schema.Long) | (Schema.Long, _) =>
      Value.LongVal(source.varint())
    case (Schema.Int, _) =>
      Value.IntVal(source.varint().toInt)
    case (Schema.Double, _) =>
      Value.DoubleVal(
        ByteBuffer
          .wrap(source.bytes(8))
          .order(ByteOrder.LITTLE_ENDIAN)
          .getDouble
      )
    case (Schema.Str, _) =>
      val length = source.varint().toInt
      Value.Str(new String(source.bytes(length), StandardCharsets.UTF_8))
    case _ =>
      throw IllegalArgumentException("the schemas do not match")

private def resolveRecord(
    source: ByteReader,
    writer: Schema.Record,
    reader: Schema.Record
): Value =
  val found = mutable.Map.empty[String, Value]
  for written <- writer.fields do
    val wanted = reader.fields.find(_.name == written.name)
    // An unknown field must be read as well, because the next one starts behind it.
    val value = resolve(
      source,
      written.schema,
      wanted.map(_.schema).getOrElse(written.schema)
    )
    wanted.foreach(field => found(field.name) = value)
  val result = reader.fields.map { field =>
    val resolved = found
      .get(field.name)
      .orElse(field.default)
      .getOrElse(
        throw IllegalArgumentException("the schemas do not match")
      )
    field.name -> resolved
  }.toMap
  Value.Record(result)

private def matches(schema: Schema, value: Value): Boolean =
  (schema, value) match
    case (Schema.Union(branches), _) =>
      branches.exists(branch => matches(branch, value))
    case (Schema.Enum(_, symbols, _), Value.Str(s)) =>
      symbols.contains(s)
    case (Schema.Record(_, fields), Value.Record(entries)) =>
      fields.forall(field =>
        entries.get(field.name).exists(v => matches(field.schema, v))
      )
    case (Schema.Null, Value.Null)           => true
    case (Schema.Boolean, Value.Bool(_))     => true
    case (Schema.Int, Value.IntVal(_))       => true
    case (Schema.Long, Value.LongVal(_))     => true
    case (Schema.Double, Value.DoubleVal(_)) => true
    case (Schema.Str, Value.Str(_))          => true
    case _                                   => false

private def describe(schema: Schema): String =
  schema match
    case Schema.Null             => "null"
    case Schema.Boolean          => "boolean"
    case Schema.Int              => "int"
    case Schema.Long             => "long"
    case Schema.Double           => "double"
    case Schema.Str              => "string"
    case Schema.Union(_)         => "union"
    case Schema.Record(name, _)  => s"record $name"
    case Schema.Enum(name, _, _) => s"enum $name"
