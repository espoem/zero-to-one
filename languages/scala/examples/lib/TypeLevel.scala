package scalafp.lib

type EitherError = [A] =>> Either[String, A]

val headPoly: [A] => List[A] => Option[A] = [A] => (xs: List[A]) => xs.headOption

type Elem[X] = X match
  case String      => Char
  case Iterable[t] => t
  case Any         => X

transparent inline def firstElemOrSelf[X](inline x: X) = inline x match
  case s: String       => s.charAt(0)
  case it: Iterable[t] => it.head
  case other           => other
