package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SystemModelsTest extends ScalaCheckSuite:
  test("Two Generals simulation: 100% lossy channel prevents common knowledge") {
    val result = simulateTwoGenerals(10, 1.0)
    assertEquals(result.agreed, false)
    assertEquals(result.totalAcks, 0)
  }

  test("CAP Theorem: CP mode rejects minority partition writes") {
    val store = new PartitionedKVStore(Seq("A", "B", "C"))
    assertEquals(store.writeCP("A", 100), true)
    assertEquals(store.read("A"), 100)
    assertEquals(store.read("B"), 100)
    store.setPartition("A", 2)
    store.setPartition("B", 1)
    store.setPartition("C", 1)
    assertEquals(store.writeCP("A", 200), false)
    assertEquals(store.read("A"), 100)
    assertEquals(store.writeCP("B", 300), true)
    assertEquals(store.read("B"), 300)
    assertEquals(store.read("C"), 300)
  }

  test("CAP Theorem: AP mode accepts divergent partition writes") {
    val store = new PartitionedKVStore(Seq("A", "B"))
    store.setPartition("A", 1)
    store.setPartition("B", 2)
    assertEquals(store.writeAP("A", 111), true)
    assertEquals(store.writeAP("B", 222), true)
    assertEquals(store.read("A"), 111)
    assertEquals(store.read("B"), 222)
    assert(store.read("A") != store.read("B"))
  }

  property("Two Generals ack count stays bounded by three acknowledgements per round") {
    forAll(Gen.choose(0, 1000)) { unit =>
      val rate = unit / 1000.0
      val result = simulateTwoGenerals(5, rate, () => 0.5)
      assert(result.roundsUsed >= 0 && result.roundsUsed <= 5)
      assert(result.totalAcks >= 0 && result.totalAcks <= 15)
    }
  }
