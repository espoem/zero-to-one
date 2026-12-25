package ansibletrack

import ansibletrack.RollingUpdate.*
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RollingUpdateTest extends munit.ScalaCheckSuite:

  private val hosts = Gen.choose(1, 30).map(count => (1 to count).map(i => s"web$i"))
  private val serial = Gen.oneOf(
    Gen.choose(1, 12).map(Serial.Hosts(_)),
    Gen.choose(1, 100).map(Serial.Share(_))
  )
  private val sizes = Gen.choose(0, 4).flatMap(Gen.listOfN(_, serial))

  test("a list of sizes grows the batches and its last size repeats") {
    val ten = (1 to 10).map(i => s"web$i")
    val list = List(Serial.Hosts(1), Serial.Hosts(3))
    assertEquals(rollingBatches(ten, list).map(_.size), Seq(1, 3, 3, 3))
  }

  test("a batch in which each host failed stops the update also with a limit of 100 percent") {
    assertEquals(rollingUpdate(Seq(Seq("a", "b"), Seq("c")), 100, Set("a", "b")), Seq("a", "b"))
    assertEquals(rollingUpdate(Seq(Seq("a", "b"), Seq("c")), 100, Set("a")), Seq("a", "b", "c"))
  }

  property("the batches hold each host once and in order") {
    forAll(hosts, sizes) { (all, serials) =>
      val batches = rollingBatches(all, serials)
      assertEquals(batches.flatten, all)
      assert(batches.forall(_.nonEmpty))
    }
  }
