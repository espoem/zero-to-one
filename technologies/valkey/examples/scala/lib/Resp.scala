package valkeytrack

import java.nio.charset.StandardCharsets.UTF_8
import scala.annotation.tailrec

enum Reply:
  case Text(value: String)
  case Integer(value: Long)
  case Decimal(value: Double)
  case Bool(value: Boolean)
  case Missing

  /** An error that the server sent as a reply. The connection stays usable. */
  case Failure(message: String)
  case Items(values: Vector[Reply])
  case Members(values: Set[Reply])
  case Pairs(values: Map[Reply, Reply])

  /** A message that the server sends without a request, for example from
    * Pub/Sub.
    */
  case Push(values: Vector[Reply])

final case class Parsed(value: Reply, next: Int)

object Resp:
  /** Writes a command as an array of bulk strings. Lengths count bytes, not
    * characters.
    */
  def encodeCommand(words: String*): Array[Byte] =
    val parts =
      words.map(word => s"$$${word.getBytes(UTF_8).length}\r\n$word\r\n")
    s"*${words.length}\r\n${parts.mkString}".getBytes(UTF_8)

  /** Reads one reply at `start`. Returns None if the bytes end before the reply
    * does.
    */
  def parseReply(bytes: Array[Byte], start: Int = 0): Option[Parsed] =
    bytes.indexOfSlice("\r\n".getBytes(UTF_8), start) match
      case -1      => None
      case lineEnd =>
        val line = String(bytes, start + 1, lineEnd - start - 1, UTF_8)
        val body = lineEnd + 2
        def done(value: Reply) = Some(Parsed(value, body))
        def collect(count: Int)(build: Vector[Reply] => Reply) =
          parseItems(bytes, count, body).map((values, next) =>
            Parsed(build(values), next)
          )
        bytes(start).toChar match
          case '+'                 => done(Reply.Text(line))
          case '-'                 => done(Reply.Failure(line))
          case ':'                 => done(Reply.Integer(line.toLong))
          case ','                 => done(Reply.Decimal(parseDouble(line)))
          case '#'                 => done(Reply.Bool(line == "t"))
          case '_'                 => done(Reply.Missing)
          case '$' if line == "-1" => done(Reply.Missing)
          case '*' if line == "-1" => done(Reply.Missing)
          case '$'                 =>
            val length = line.toInt
            Option.when(bytes.length >= body + length + 2)(
              Parsed(
                Reply.Text(String(bytes, body, length, UTF_8)),
                body + length + 2
              )
            )
          case '*' => collect(line.toInt)(Reply.Items(_))
          case '~' => collect(line.toInt)(values => Reply.Members(values.toSet))
          case '>' => collect(line.toInt)(Reply.Push(_))
          case '%' =>
            collect(line.toInt * 2)(values =>
              Reply.Pairs(
                values.grouped(2).map(pair => pair(0) -> pair(1)).toMap
              )
            )
          case other =>
            throw IllegalArgumentException(
              s"protocol error: unknown type $other"
            )

  @tailrec
  private def parseItems(
      bytes: Array[Byte],
      count: Int,
      position: Int,
      values: Vector[Reply] = Vector.empty
  ): Option[(Vector[Reply], Int)] =
    // invariant: values holds every complete item before position
    if values.length == count then Some((values, position))
    else
      parseReply(bytes, position) match
        case None       => None
        case Some(item) =>
          parseItems(bytes, count, item.next, values :+ item.value)

  private def parseDouble(text: String): Double = text match
    case "inf"  => Double.PositiveInfinity
    case "-inf" => Double.NegativeInfinity
    case "nan"  => Double.NaN
    case _      => text.toDouble

/** Turns the pieces that a socket delivers into whole replies. */
final class ReplyReader:
  private var rest = Array.emptyByteArray

  def push(piece: Array[Byte]): Vector[Reply] =
    rest = rest ++ piece
    val replies = Vector.newBuilder[Reply]
    var found = Resp.parseReply(rest)
    while found.isDefined do
      replies += found.get.value
      rest = rest.drop(found.get.next)
      found = Resp.parseReply(rest)
    replies.result()
