package valkeytrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class SlotRoutingSuite extends ScalaCheckSuite:
  test("a client asks the wrong server only once for each slot"):
    val servers = SlotServers()
    servers.assign(5, 1)
    val client = ClusterClient(servers, 0)
    (0 until 10).foreach(i => client.write(5, s"w$i"))
    assertEquals(client.redirections, 1)
    servers.startMigration(5, 2)
    client.write(5, "during")
    servers.finishMigration(5)
    client.write(5, "after")
    assertEquals(client.redirections, 2)
    assertEquals(servers.dataOf(5).takeRight(2), Vector("during", "after"))

  private val step = Gen.zip(
    Gen.oneOf("write", "start", "finish", "cancel"),
    Gen.choose(0, 1),
    Gen.choose(0, 2)
  )

  property("no confirmed write is lost or doubled while slots move"):
    forAll(Gen.listOf(step)): steps =>
      val servers = SlotServers()
      servers.assign(0, 0)
      servers.assign(1, 1)
      val clients = Vector(ClusterClient(servers, 0), ClusterClient(servers, 1))
      val written = Array.fill(2)(Vector.empty[String])
      steps.zipWithIndex.foreach: (action, i) =>
        val (kind, slot, server) = action
        kind match
          case "write" =>
            clients(i % 2).write(slot, s"w$i")
            written(slot) :+= s"w$i"
          case "start"  => servers.startMigration(slot, server)
          case "finish" => servers.finishMigration(slot)
          case _        => servers.cancelMigration(slot)
        assertEquals(servers.dataOf(slot), written(slot))
