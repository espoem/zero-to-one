package backstagetrack

import backstagetrack.PruneOnDelete.pruneOnDelete
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PruneOnDeleteTest extends munit.ScalaCheckSuite:

  test("two entities that emit each other do not keep themselves alive") {
    val edges = Set(Edge("provider:x", "a"), Edge("a", "b"), Edge("b", "a"))
    assertEquals(pruneOnDelete(edges, "provider:x", "a"), Set("a", "b"))
  }

  test("an entity with a second way to a provider stays") {
    val edges =
      Set(Edge("provider:x", "a"), Edge("a", "c"), Edge("provider:y", "b"), Edge("b", "c"))
    assertEquals(pruneOnDelete(edges, "provider:x", "a"), Set("a"))
  }

  property("no other provider names a removed entity") {
    val name = Gen.oneOf("a", "b", "c", "d")
    val source = Gen.oneOf(name, Gen.oneOf("provider:x", "provider:y"))
    val edges = Gen.listOf(Gen.zip(source, name).map(Edge(_, _))).map(_.take(12).toSet)
    forAll(edges, name) { (graph, removed) =>
      val gone = pruneOnDelete(graph, "provider:x", removed)
      (graph - Edge("provider:x", removed))
        .filter(_.source.startsWith("provider:"))
        .forall(edge => !gone(edge.target))
    }
  }
