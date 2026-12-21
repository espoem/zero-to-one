package scalafp.lib

import scala.annotation.nowarn
import scala.deriving.Mirror
import scala.compiletime.{constValue, erasedValue, summonInline}

trait JsonEncoder[A]:
  def encode(a: A): String

object JsonEncoder:
  given JsonEncoder[String] with
    def encode(s: String): String = "\"" + s.replace("\"", "\\\"") + "\""
  given JsonEncoder[Int] with
    def encode(i: Int): String = i.toString
  given JsonEncoder[Boolean] with
    def encode(b: Boolean): String = b.toString

  private inline def encodeFields[Types <: Tuple, Labels <: Tuple](
      prod: Product,
      idx: Int
  ): List[String] =
    inline (erasedValue[Types], erasedValue[Labels]) match
      case _: (EmptyTuple, EmptyTuple) => Nil
      case _: ((t *: ts), (l *: ls)) =>
        val label = constValue[l & String]
        val enc = summonInline[JsonEncoder[t]]
        val value = prod.productElement(idx).asInstanceOf[t]
        val head = s"\"$label\":${enc.encode(value)}"
        head :: encodeFields[ts, ls](prod, idx + 1)

  private inline def encodeSum[S, Variants <: Tuple](
      value: S,
      ordinal: Int,
      idx: Int
  ): String =
    inline erasedValue[Variants] match
      case _: EmptyTuple =>
        throw IllegalStateException(s"Invalid ordinal $ordinal")
      case _: (v *: vs) =>
        if idx == ordinal then summonInline[JsonEncoder[v]].encode(value.asInstanceOf[v])
        else encodeSum[S, vs](value, ordinal, idx + 1)

  @nowarn("msg=New anonymous class definition")
  inline given derived[A](using m: Mirror.Of[A]): JsonEncoder[A] =
    inline m match
      case _: Mirror.ProductOf[A] =>
        new JsonEncoder[A]:
          def encode(a: A): String =
            val prod = a.asInstanceOf[Product]
            encodeFields[m.MirroredElemTypes, m.MirroredElemLabels](prod, 0)
              .mkString("{", ",", "}")
      case s: Mirror.SumOf[A] =>
        new JsonEncoder[A]:
          def encode(a: A): String =
            encodeSum[A, m.MirroredElemTypes](a, s.ordinal(a), 0)

enum Payment derives JsonEncoder:
  case Card(last4: String, authorized: Boolean)
  case Wire(reference: String, amountCents: Int)
