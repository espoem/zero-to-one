package mongotrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PipelineSuite extends ScalaCheckSuite:
  import Stage.*
  import Value.{Arr, Int32, Text}

  private def order(id: Int, city: String, items: String*): Pipeline.Document =
    Map(
      "_id" -> Int32(id),
      "city" -> Text(city),
      "items" -> Arr(items.map(Text(_)).toList)
    )
  private val orders = List(
    order(1, "Brno", "shoe", "lamp"),
    order(2, "Praha"),
    order(3, "Brno", "lamp"),
    order(4, "Brno") - "items"
  )
  private val brno: Match = Match(Map("city" -> Text("Brno")))
  private def ids(pipeline: Stage*) =
    Pipeline.run(orders.iterator, pipeline.toList).map(_("_id")).collect {
      case Int32(id) => id
    }

  test("unwind drops documents with an empty or missing array"):
    assertEquals(ids(Unwind("items")), List(1, 1, 3))

  test("a limit before a filter gives another result than after it"):
    assertEquals(ids(Limit(2), brno), List(1))
    assertEquals(ids(brno, Limit(2)), List(1, 3))
    assertEquals(Pipeline.optimize(List(Limit(2), brno)), List(Limit(2), brno))

  test(
    "a filter moves before the sort, but not before the stage that creates its field"
  ):
    val sort = Sort(List("_id" -> 1))
    val place = SetFields(Map("place" -> Source.Field("city")))
    val byPlace = Match(Map("place" -> Text("Brno")))
    assertEquals(
      Pipeline.optimize(List(place, sort, byPlace)),
      List(place, byPlace, sort)
    )

  test("a pipeline without a sort stops reading when the limit is reached"):
    val source = orders.iterator
    assertEquals(Pipeline.run(source, List(brno, Limit(1))).size, 1)
    assertEquals(source.size, 3)

  property("an optimized pipeline gives the same documents in the same order"):
    val name = Gen.oneOf("a", "b", "c")
    val small = Gen.chooseNum(0, 2)
    val number = small.map(Int32(_))
    val value = Gen.oneOf(
      number,
      Gen.choose(0, 3).flatMap(Gen.listOfN(_, number)).map(Arr(_))
    )
    val source =
      Gen.oneOf(small.map(Source.Number(_)), name.map(Source.Field(_)))
    def some[T](item: Gen[T]) = Gen.mapOf(Gen.zip(name, item)).map(_.take(2))
    val stage: Gen[Stage] = Gen.oneOf(
      some(number).map(Match(_)),
      some(source).map(SetFields(_)),
      name.map(Unwind(_)),
      some(Gen.oneOf(1, -1)).map(fields => Sort(fields.toList)),
      Gen.choose(1, 5).map(Limit(_))
    )
    val documents = Gen.listOf(Gen.mapOf(Gen.zip(name, value)))
    val pipelines = Gen.choose(0, 6).flatMap(Gen.listOfN(_, stage))
    forAll(documents, pipelines) { (docs, pipeline) =>
      assertEquals(
        Pipeline.run(docs.iterator, Pipeline.optimize(pipeline)),
        Pipeline.run(docs.iterator, pipeline)
      )
    }
