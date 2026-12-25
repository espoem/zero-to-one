package fastapitrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import Json.{Arr, Null, Num, Obj}

class MergePatchSuite extends ScalaCheckSuite:
  private val number = Gen.choose(0, 2).map(Num(_))

  // No `Null` inside: a merge patch cannot store it.
  private def document(depth: Int): Gen[Obj] =
    val list = Gen.choose(0, 2).flatMap(Gen.listOfN(_, number)).map(Arr(_))
    val value: Gen[Json] =
      if depth == 0 then Gen.oneOf(number, list)
      else Gen.oneOf(number, list, document(depth - 1))
    val field = Gen.zip(Gen.oneOf("a", "b", "c"), value)
    Gen
      .choose(0, 3)
      .flatMap(Gen.listOfN(_, field))
      .map(fields => new Obj(fields.toMap))

  property("a patch between two documents makes the second out of the first"):
    forAll(document(2), document(2)) { (before, after) =>
      val patch = MergePatch.create(before, after)
      assertEquals(MergePatch.merge(Some(before), patch), after)
      // A repeated request changes nothing.
      assertEquals(MergePatch.merge(Some(after), patch), after)
    }

  test("a missing field stays, null removes it, a list is replaced as a whole"):
    val target =
      Obj(Map("title" -> Num(1), "note" -> Num(2), "tags" -> Arr(List(Num(1)))))
    val patch = Obj(Map("note" -> Null, "tags" -> Arr(List(Num(2)))))
    val expected = Obj(Map("title" -> Num(1), "tags" -> Arr(List(Num(2)))))
    assertEquals(MergePatch.merge(Some(target), patch), expected)
