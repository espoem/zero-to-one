package mongotrack

import java.nio.charset.StandardCharsets.UTF_8
import java.util.Arrays

/** The order of values in MongoDB, across all types. */
object ValueOrder:
  import Value.*

  /** The place of a type in the order of MongoDB. All numbers share one place.
    */
  def typeRank(value: Value): Int = value match
    case Null                     => 1
    case _: (Int32 | Int64 | Num) => 2
    case _: Text                  => 3
    case _: Doc                   => 4
    case _: Arr                   => 5
    case _: Id                    => 7
    case _: Bool                  => 8
    case _: Date                  => 9

  private def compareNumbers(a: Value, b: Value): Int =
    def isNaN(v: Value) = v match
      case Num(x) => x.isNaN
      case _      => false
    def exact(v: Value): Either[Double, BigDecimal] = v match
      case Int32(x)               => Right(BigDecimal(x))
      case Int64(x)               => Right(BigDecimal(x))
      case Num(x) if x.isInfinite => Left(x)
      case Num(x)                 => Right(BigDecimal.exact(x))
      case other => throw IllegalArgumentException(s"$other is not a number")
    // NaN is equal to itself and lower than every other number.
    if isNaN(a) || isNaN(b) then isNaN(b).compare(isNaN(a))
    else
      (exact(a), exact(b)) match
        case (Right(x), Right(y)) => x.compare(y)
        case (Left(x), Left(y))   => x.compare(y).sign
        case (Left(x), _)         => if x > 0 then 1 else -1
        case (_, Left(y))         => if y > 0 then -1 else 1

  private def compareText(a: String, b: String): Int =
    Arrays.compareUnsigned(a.getBytes(UTF_8), b.getBytes(UTF_8)).sign

  private def firstDifference(orders: Iterator[Int], sizes: Int): Int =
    orders.find(_ != 0).getOrElse(sizes.sign)

  /** Returns -1, 0 or 1. Values of different types are ordered by their type.
    */
  def compare(a: Value, b: Value): Int = (a, b) match
    case _ if typeRank(a) != typeRank(b) => (typeRank(a) - typeRank(b)).sign
    case (Text(x), Text(y))              => compareText(x, y)
    case (Bool(x), Bool(y))              => x.compare(y).sign
    case (Date(x), Date(y))              => x.compareTo(y).sign
    case (Id(x), Id(y))                  => x.hex.compareTo(y.hex).sign
    case (Arr(x), Arr(y))                =>
      // invariant: an item is compared only if all earlier items are equal
      firstDifference(x.iterator.zip(y).map(compare), x.size - y.size)
    case (Doc(x), Doc(y)) =>
      // invariant: a field is compared only if all earlier fields are equal, in the same order
      val fields =
        x.iterator.zip(y).map { case ((xName, xValue), (yName, yValue)) =>
          firstDifference(
            Iterator(
              typeRank(xValue) - typeRank(yValue),
              compareText(xName, yName),
              compare(xValue, yValue)
            ),
            0
          ).sign
        }
      firstDifference(fields, x.size - y.size)
    case (Null, _) => 0
    case _         => compareNumbers(a, b)

  /** The query `{ field: { $lt: bound } }`: only values of the type of the
    * bound can match.
    */
  def isLessThan(value: Value, bound: Value): Boolean = (value, bound) match
    case (Arr(items), b) if typeRank(b) != 5 => items.exists(isLessThan(_, b))
    case _ => typeRank(value) == typeRank(bound) && compare(value, bound) < 0
