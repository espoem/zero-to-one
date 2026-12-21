import munit.ScalaCheckSuite
import org.scalacheck.{Arbitrary, Gen, Prop}
import org.scalacheck.Prop.forAll
import scala.compiletime.testing.typeChecks
import mastery.{*, given}

class AlgebraicLawsSuite extends ScalaCheckSuite:

  given [E: Arbitrary, A: Arbitrary]: Arbitrary[Validated[E, A]] =
    Arbitrary(
      Gen.oneOf(
        Arbitrary.arbitrary[E].map(Validated.Invalid.apply),
        Arbitrary.arbitrary[A].map(Validated.Valid.apply)
      )
    )

  private def checkMonoidLaws[A: Arbitrary: Monoid](name: String): Unit =
    val m = summon[Monoid[A]]
    property(s"Monoid[$name]: associativity and identity"):
      forAll: (x: A, y: A, z: A) =>
        assertEquals(m.combine(m.combine(x, y), z), m.combine(x, m.combine(y, z)))
        assertEquals(m.combine(m.empty, x), x)
        assertEquals(m.combine(x, m.empty), x)

  checkMonoidLaws[Int]("Int")
  checkMonoidLaws[String]("String")
  checkMonoidLaws[Option[Int]]("Option[Int]")

  property("Monad[[X] =>> State[Int, X]] laws via Scala 3 type lambda"):
    val M = summon[Monad[[X] =>> State[Int, X]]]
    val f: Int => State[Int, Int] = x => State(s => (x + s, s + 1))
    val g: Int => State[Int, Int] = x => State(s => (x * 2, s + 3))

    forAll: (x: Int, init: Int) =>
      // Left identity: unit(x).flatMap(f) == f(x)
      assertEquals(M.flatMap(M.unit(x))(f).run(init), f(x).run(init))
      // Right identity: m.flatMap(unit) == m
      val m = f(x)
      assertEquals(M.flatMap(m)(M.unit(_)).run(init), m.run(init))
      // Associativity: m.flatMap(f).flatMap(g) == m.flatMap(a => f(a).flatMap(g))
      assertEquals(
        M.flatMap(M.flatMap(m)(f))(g).run(init),
        M.flatMap(m)(a => M.flatMap(f(a))(g)).run(init)
      )

  property("Applicative[[X] =>> Validated[List[String], X]] satisfies all 4 laws"):
    val A = summon[Applicative[[X] =>> Validated[List[String], X]]]
    val fn1: Int => Int = _ + 10
    def assoc[X, Y, Z](p: (X, (Y, Z))): ((X, Y), Z) = ((p._1, p._2._1), p._2._2)

    forAll:
      (
          va: Validated[List[String], Int],
          vb: Validated[List[String], Int],
          vc: Validated[List[String], Int],
          x: Int
      ) =>
        // 1. Identity
        assertEquals(A.apply(A.unit(identity[Int]))(va), va)
        // 2. Homomorphism
        assertEquals(A.apply(A.unit(fn1))(A.unit(x)), A.unit(fn1(x)))
        // 3. Interchange
        val vf: Validated[List[String], Int => Int] = A.map(va)(_ => fn1)
        assertEquals(A.apply(vf)(A.unit(x)), A.apply(A.unit((f: Int => Int) => f(x)))(vf))
        // 4. Associativity
        assertEquals(
          A.product(A.product(va, vb), vc),
          A.map(A.product(va, A.product(vb, vc)))(assoc)
        )

  property("Traverse[List] identity law and zipWithIndex via State"):
    val T = summon[Traverse[List]]
    forAll: (xs: List[Int]) =>
      // Identity: traverse(xs)(Some(_)) == Some(xs)
      assertEquals(T.traverse(xs)(x => Option(x)), Some(xs))

      // State-based zipWithIndex
      val (indexed, finalCount) =
        T.traverse[[X] =>> State[Int, X], Int, (Int, Int)](xs)(a => State(i => ((a, i), i + 1)))
          .run(0)
      assertEquals(indexed, xs.zipWithIndex)
      assertEquals(finalCount, xs.length)

  test("Negative compile-time proof: covariant +A rejected in contravariant parameter position"):
    val compiles = typeChecks(
      """
      trait Box[+A]:
        def put(a: A): Unit
      """
    )
    assert(!compiles, "Covariant +A in parameter position must be rejected by Scala 3 compiler")

  test("Negative property proof: subtraction fails Monoid associativity"):
    val prop = Prop.forAll { (a: Int, b: Int, c: Int) =>
      (a - b) - c == a - (b - c)
    }
    val res = org.scalacheck.Test.check(org.scalacheck.Test.Parameters.default, prop)
    assert(!res.passed, "Subtraction must falsify associativity")
