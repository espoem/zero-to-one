package scalafp.examples

import scala.compiletime.testing.{typeCheckErrors, typeChecks}
import scalafp.lib.{
  Animal,
  Cat,
  CovariantBox,
  Dog,
  DomainIds,
  EitherError,
  Elem,
  Show,
  Sink,
  User,
  firstElemOrSelf,
  headPoly
}

class VarianceGivenOpaqueAndMatchSuite extends munit.FunSuite:

  test("CovariantBox preserves subtyping and widens via lower bound B >: A") {
    val dogBox: CovariantBox[Dog] = CovariantBox(Dog("Rex"))
    val animalBox: CovariantBox[Animal] = dogBox
    val widened: CovariantBox[Animal] = dogBox.replaceWith(Cat("Mittens"))
    assertEquals(animalBox.value.name, "Rex")
    assertEquals(widened.value.name, "Mittens")

    val animalSink: Sink[Animal] = (a: Animal) => s"logged:${a.name}"
    val dogSink: Sink[Dog] =
      animalSink // contravariance: Sink[Animal] <: Sink[Dog]
    assertEquals(dogSink.consume(Dog("Rex")), "logged:Rex")
  }

  test(
    "Opaque types enforce nominal abstraction at compile time with zero runtime boxing overhead"
  ) {
    import DomainIds.*

    val uid = UserId.fromString("user42").toOption.get
    val pos = PositiveInt.fromInt(7).toOption.get

    assertEquals(uid.value, "user42")
    assertEquals(pos.toInt, 7)

    // At runtime on JVM, PositiveInt is an unboxed primitive / java.lang.Integer when boxed
    val asAny: Any = pos
    assertEquals(asAny.getClass, classOf[java.lang.Integer])
    assertEquals(
      typeChecks(
        """
        import DomainIds.*
        val p: PositiveInt = 7
        """
      ),
      false
    )
    assertEquals(
      typeChecks(
        """
        import DomainIds.*
        val u: UserId = "abc"
        val s: String = u
        """
      ),
      false
    )
  }

  test(
    "Native type lambdas and polymorphic function types compile without compiler plugins"
  ) {
    val ok: EitherError[Int] = Right(10)
    assertEquals(ok.map(_ + 5), Right(15))

    val headPoly: [A] => List[A] => Option[A] = [A] => (xs: List[A]) => xs.headOption
    assertEquals(headPoly[Int](List(1, 2, 3)), Some(1))
    assertEquals(headPoly[String](Nil), None)
  }

  test("Match types compute return types recursively from scrutinized types") {
    summon[Elem[String] =:= Char]
    summon[Elem[List[Int]] =:= Int]
    summon[Elem[Boolean] =:= Boolean]

    val c: Elem[String] = firstElemOrSelf("scala")
    val i: Elem[List[Int]] = firstElemOrSelf(List(99, 100))
    val b: Elem[Boolean] = firstElemOrSelf(true)
    assertEquals(c, 's')
    assertEquals(i, 99)
    assertEquals(b, true)
  }

  test(
    "given/using and Mirror.ProductOf derive Show cleanly for product types"
  ) {
    val rendered = summon[Show[User]].show(User("Ada", 36, true))
    assertEquals(rendered, "User(name=\"Ada\", age=36, active=true)")
  }

  // 6. Compile-time negative tests proving type-system rejections
  test(
    "Negative compile-time checks: variance, ambiguous givens, opaque leaks, strictEquality"
  ) {
    // (1) Covariant +A in contravariant method parameter position is rejected
    val varianceErrors = typeCheckErrors("""
      class BadBox[+A](value: A):
        def accepts(a: A): Unit = ()
    """)
    assert(
      varianceErrors.exists(
        _.message.contains("covariant type A occurs in contravariant position")
      ),
      varianceErrors.map(_.message).mkString("\n")
    )

    // (2) Ambiguous competing given instances are rejected by implicit search
    val ambiguousErrors = typeCheckErrors("""
      trait Codec[A]:
        def encode(a: A): String
      given c1: Codec[Int] = _.toString
      given c2: Codec[Int] = i => s"#$i"
      val found = summon[Codec[Int]]
    """)
    assert(
      ambiguousErrors.exists(_.message.contains("Ambiguous given instances")),
      ambiguousErrors.map(_.message).mkString("\n")
    )

    // (3) Opaque type underlying representation does not leak outside defining scope
    val opaqueErrors = typeCheckErrors("""
      object Tokens:
        opaque type Secret = String
        object Secret:
          def apply(s: String): Secret = s
      val s: Tokens.Secret = Tokens.Secret("top-secret")
      val len: Int = s.length
    """)
    assert(
      opaqueErrors.exists(
        _.message.contains("value length is not a member of Tokens.Secret")
      ),
      opaqueErrors.map(_.message).mkString("\n")
    )

    // (4) strictEquality (CanEqual) rejects comparing unrelated types Int == String
    val eqErrors = typeCheckErrors("""
      import scala.language.strictEquality
      val bad = (1 == "1")
    """)
    assert(
      eqErrors.exists(
        _.message.contains("Values of types Int and String cannot be compared")
      ),
      eqErrors.map(_.message).mkString("\n")
    )
  }
