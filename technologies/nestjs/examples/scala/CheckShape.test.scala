package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class CheckShapeSuite extends ScalaCheckSuite:
  private val name = Gen.oneOf("a", "b", "c")

  private def shape(depth: Int): Gen[Shape] =
    val leaf = Gen.oneOf(
      Gen.choose(0L, 3L).map(Shape.Integer(_, 9)),
      Gen.choose(0, 3).map(Shape.Text(_))
    )
    if depth == 0 then leaf
    else
      val list = Gen.zip(shape(depth - 1), Gen.choose(0, 3))
      val fields = Gen.mapOf(Gen.zip(name, shape(depth - 1)))
      val record = Gen.zip(fields, Gen.someOf("a", "b", "c").map(_.toSet))
      Gen.oneOf(
        leaf,
        list.map(Shape.ListOf(_, _)),
        record.map(Shape.Record(_, _))
      )

  /** A value and the places where it is wrong on purpose. */
  private def value(
      part: Shape,
      path: Vector[String]
  ): Gen[(Json, Set[String])] =
    val wrong = Gen
      .oneOf(Json.Null, Json.Bool(true), Json.Num(1.5), Json.Str("long text"))
      .map(_ -> Set(path.mkString(".")))
    val right: Gen[(Json, Set[String])] = part match
      case Shape.Integer(min, max) =>
        Gen.choose(min, max).map(n => Json.Num(n) -> Set.empty)
      case Shape.Text(maxLength) =>
        Gen
          .choose(0, maxLength)
          .flatMap(Gen.listOfN(_, Gen.alphaChar))
          .map(chars => Json.Str(chars.mkString) -> Set.empty)
      case Shape.ListOf(item, maxItems) =>
        for
          size <- Gen.choose(0, maxItems)
          pairs <- Gen
            .sequence[Vector[(Json, Set[String])], (Json, Set[String])](
              Vector.tabulate(size)(i => value(item, path :+ i.toString))
            )
        yield Json.Arr(pairs.map(_._1)) -> pairs.flatMap(_._2).toSet
      case Shape.Record(fields, optional) =>
        for
          left <- Gen.someOf(optional)
          kept = fields.toVector.filterNot((key, _) => left.contains(key))
          pairs <- Gen
            .sequence[Vector[(Json, Set[String])], (Json, Set[String])](
              kept.map((key, field) => value(field, path :+ key))
            )
        yield Json.Obj(kept.map(_._1).zip(pairs.map(_._1)).toMap) ->
          pairs.flatMap(_._2).toSet
    Gen.frequency(9 -> right, 1 -> wrong)

  private val cases = for
    s <- shape(3)
    (input, wrong) <- value(s, Vector.empty)
  yield (s, input, wrong)

  property("exactly the wrong places are reported"):
    forAll(cases) { (s, input, wrong) =>
      CheckShape(s, input) match
        case Right(copy)  => assertEquals((copy, wrong), (input, Set.empty))
        case Left(errors) => assertEquals(errors.toSet, wrong)
    }

  private val booking = Shape.Record(
    Map(
      "people" -> Shape.Integer(1, 9),
      "guests" -> Shape.ListOf(Shape.Text(5), 3)
    ),
    optional = Set("guests")
  )

  test("unknown fields do not get into the copy"):
    val input = Map("people" -> Json.Num(2), "paid" -> Json.Bool(true))
    assertEquals(
      CheckShape(booking, Json.Obj(input)),
      Right(Json.Obj(Map("people" -> Json.Num(2))))
    )

  test("a list that is too long is reported once"):
    val guests = Json.Arr(Vector.fill(100000)(Json.Null))
    val input = Json.Obj(Map("people" -> Json.Num(2), "guests" -> guests))
    assertEquals(CheckShape(booking, input), Left(Vector("guests")))
