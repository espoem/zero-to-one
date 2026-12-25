package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class ReplicationSuite extends ScalaCheckSuite:
  import SyncKind.*

  private def pair(backlog: Int = 10): (ReplicatedLog, ReplicatedLog) =
    val primary = ReplicatedLog("h1", backlog)
    val replica = ReplicatedLog("none", backlog)
    assertEquals(replica.syncFrom(primary), Full)
    (primary, replica)

  test("a short interruption needs only the missing part"):
    val (primary, replica) = pair(3)
    List("a", "b", "c").foreach(primary.write)
    assertEquals(replica.syncFrom(primary), Partial)
    List("d", "e", "f", "g").foreach(primary.write)
    assertEquals(replica.syncFrom(primary), Full, "the backlog holds three")
    assertEquals(replica.data, primary.data)

  test("a failover loses writes that the replica has not received"):
    val (old, replica) = pair()
    old.write("sent")
    replica.syncFrom(old)
    old.write("confirmed, but not sent")
    replica.promote("h2")
    assertEquals(replica.data, Vector("sent"))
    assertEquals(old.syncFrom(replica), Full, "the old primary knows more")
    assertEquals(old.data, Vector("sent"))

  test("after a failover the other replicas do not need a full copy"):
    val (old, first) = pair()
    val second = ReplicatedLog("none", 10)
    second.syncFrom(old)
    old.write("a")
    first.syncFrom(old)
    first.promote("h2")
    first.write("b")
    assertEquals(second.syncFrom(first), Partial)
    assertEquals(second.data, Vector("a", "b"))

  private val step = Gen.zip(
    Gen.oneOf("write", "sync", "promote"),
    Gen.choose(0, 2),
    Gen.choose(1, 2)
  )

  property(
    "after a sync both servers have the same data, whatever happened before"
  ):
    forAll(Gen.listOf(step), Gen.choose(0, 4)): (steps, backlog) =>
      val nodes = Vector.fill(3)(ReplicatedLog("h0", backlog))
      steps.zipWithIndex.foreach: (action, i) =>
        val (kind, node, distance) = action
        val server = nodes(node)
        if kind == "sync" then
          val source = nodes((node + distance) % 3)
          server.syncFrom(source)
          assertEquals(server.data, source.data)
        else
          // Only a primary accepts writes, and each new one starts a history.
          server.promote(s"h${i + 1}")
          if kind == "write" then server.write(s"w$i")
