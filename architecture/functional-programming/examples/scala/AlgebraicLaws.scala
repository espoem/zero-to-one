package mastery

// -----------------------------------------------------------------------------
// Higher-Kinded Type Classes in Scala 3 (Monoid, Functor, Applicative, Monad, Traverse)
// -----------------------------------------------------------------------------
trait Monoid[A]:
  def empty: A
  def combine(x: A, y: A): A

object Monoid:
  given Monoid[Int] with
    def empty: Int = 0
    def combine(x: Int, y: Int): Int = x + y

  given Monoid[String] with
    def empty: String = ""
    def combine(x: String, y: String): String = x + y

  given [A](using ma: Monoid[A]): Monoid[Option[A]] with
    def empty: Option[A] = None
    def combine(x: Option[A], y: Option[A]): Option[A] = (x, y) match
      case (Some(a), Some(b)) => Some(ma.combine(a, b))
      case (Some(_), None)    => x
      case (None, Some(_))    => y
      case (None, None)       => None

  given [A]: Monoid[List[A]] with
    def empty: List[A] = Nil
    def combine(x: List[A], y: List[A]): List[A] = x ++ y

trait Functor[F[_]]:
  def map[A, B](fa: F[A])(f: A => B): F[B]

trait Applicative[F[_]] extends Functor[F]:
  def unit[A](a: => A): F[A]
  def map2[A, B, C](fa: F[A], fb: F[B])(f: (A, B) => C): F[C]

  override def map[A, B](fa: F[A])(f: A => B): F[B] =
    map2(fa, unit(()))((a, _) => f(a))

  def apply[A, B](fab: F[A => B])(fa: F[A]): F[B] =
    map2(fab, fa)((f, a) => f(a))

  def product[A, B](fa: F[A], fb: F[B]): F[(A, B)] =
    map2(fa, fb)((_, _))

trait Monad[F[_]] extends Applicative[F]:
  def flatMap[A, B](fa: F[A])(f: A => F[B]): F[B]

  override def map[A, B](fa: F[A])(f: A => B): F[B] =
    flatMap(fa)(a => unit(f(a)))

  override def map2[A, B, C](fa: F[A], fb: F[B])(f: (A, B) => C): F[C] =
    flatMap(fa)(a => map(fb)(b => f(a, b)))

  def compose[A, B, C](f: A => F[B], g: B => F[C]): A => F[C] =
    a => flatMap(f(a))(g)

trait Traverse[F[_]] extends Functor[F]:
  def traverse[G[_]: Applicative, A, B](fa: F[A])(f: A => G[B]): G[F[B]]
  def sequence[G[_]: Applicative, A](fga: F[G[A]]): G[F[A]] =
    traverse(fga)(identity)

// Pure State[S, A]
final case class State[S, A](run: S => (A, S))

object State:
  def get[S]: State[S, S] = State(s => (s, s))
  def set[S](s: S): State[S, Unit] = State(_ => ((), s))

  given stateMonad[S]: Monad[[X] =>> State[S, X]] with
    def unit[A](a: => A): State[S, A] = State(s => (a, s))
    def flatMap[A, B](fa: State[S, A])(f: A => State[S, B]): State[S, B] =
      State { s =>
        val (a, s2) = fa.run(s)
        f(a).run(s2)
      }

// Validated[E, A] for error-accumulating Applicative (cannot have a lawful Monad)
enum Validated[+E, +A]:
  case Valid(value: A)
  case Invalid(error: E)

object Validated:
  given validatedApplicative[E](using me: Monoid[E]): Applicative[[X] =>> Validated[E, X]] with
    def unit[A](a: => A): Validated[E, A] = Valid(a)
    def map2[A, B, C](fa: Validated[E, A], fb: Validated[E, B])(f: (A, B) => C): Validated[E, C] =
      (fa, fb) match
        case (Valid(a), Valid(b))       => Valid(f(a, b))
        case (Invalid(e1), Invalid(e2)) => Invalid(me.combine(e1, e2))
        case (Invalid(e), _)            => Invalid(e)
        case (_, Invalid(e))            => Invalid(e)

given optionMonad: Monad[Option] with
  def unit[A](a: => A): Option[A] = Some(a)
  def flatMap[A, B](fa: Option[A])(f: A => Option[B]): Option[B] = fa.flatMap(f)

given listTraverse: Traverse[List] with
  def map[A, B](fa: List[A])(f: A => B): List[B] = fa.map(f)
  def traverse[G[_], A, B](fa: List[A])(f: A => G[B])(using G: Applicative[G]): G[List[B]] =
    fa.foldRight(G.unit(List.empty[B]))((a, acc) => G.map2(f(a), acc)(_ :: _))
