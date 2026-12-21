package scalafp.lib

import cats.Monoid
import scala.annotation.tailrec
import scala.compiletime.{constValue, erasedValue, summonInline}
import scala.deriving.Mirror

object MonoidOps:
  def combineAll[A](xs: List[A])(using m: Monoid[A]): A =
    @tailrec
    def loop(rest: List[A], acc: A): A = rest match
      case Nil       => acc
      case h :: tail => loop(tail, m.combine(acc, h))
    loop(xs, m.empty)

trait Show[A]:
  def show(a: A): String

object Show:
  given Show[Int] = (a: Int) => a.toString
  given Show[String] = (a: String) => s"\"$a\""
  given Show[Boolean] = (a: Boolean) => a.toString

  inline def showElems[T <: Tuple](p: Product, idx: Int): List[String] =
    inline erasedValue[T] match
      case _: EmptyTuple => Nil
      case _: (h *: t) =>
        summonInline[Show[h]].show(p.productElement(idx).asInstanceOf[h]) ::
          showElems[t](p, idx + 1)

  inline def derived[A](using m: Mirror.ProductOf[A]): Show[A] =
    (a: A) =>
      val prod = a.asInstanceOf[Product]
      val labels = constValueList[m.MirroredElemLabels]
      val values = showElems[m.MirroredElemTypes](prod, 0)
      val fields = labels.zip(values).map((k, v) => s"$k=$v").mkString(", ")
      s"${prod.productPrefix}($fields)"

  private inline def constValueList[T <: Tuple]: List[String] =
    inline erasedValue[T] match
      case _: EmptyTuple => Nil
      case _: (h *: t)   => constValue[h].toString :: constValueList[t]

final case class User(name: String, age: Int, active: Boolean) derives Show
