package scalafp.lib

sealed trait Animal:
  def name: String
final case class Dog(name: String) extends Animal
final case class Cat(name: String) extends Animal

final case class CovariantBox[+A](value: A):
  def map[B](f: A => B): CovariantBox[B] = CovariantBox(f(value))
  def replaceWith[B >: A](other: B): CovariantBox[B] = CovariantBox(other)

trait Sink[-A]:
  def consume(a: A): String

object DomainIds:
  opaque type UserId = String
  object UserId:
    def fromString(raw: String): Either[String, UserId] =
      if raw.nonEmpty && raw.forall(_.isLetterOrDigit) then Right(raw)
      else Left(s"Invalid UserId: $raw")
    extension (id: UserId) def value: String = id

  opaque type PositiveInt = Int
  object PositiveInt:
    def fromInt(n: Int): Either[String, PositiveInt] =
      if n > 0 then Right(n) else Left(s"Expected positive int, got $n")
    extension (p: PositiveInt) def toInt: Int = p
