package valkeytrack

import scala.annotation.tailrec
import scala.collection.mutable

enum Answer:
  case Done
  case MovedTo(server: Int)

/** The servers of a cluster. Each slot belongs to one of them, and only this
  * one accepts writes.
  */
final class SlotServers:
  private final case class Migration(
      to: Int,
      copy: Vector[String],
      changes: Vector[String] = Vector.empty
  )

  private val owners = mutable.HashMap.empty[Int, Int]

  /** The writes that a server has, by server and slot. */
  private val stored = mutable.HashMap.empty[(Int, Int), Vector[String]]
  private val migrations = mutable.HashMap.empty[Int, Migration]

  def assign(slot: Int, server: Int): Unit = owners(slot) = server

  def dataOf(slot: Int): Vector[String] =
    stored.getOrElse((owners(slot), slot), Vector.empty)

  def write(server: Int, slot: Int, value: String): Answer =
    val owner = owners(slot)
    if server != owner then Answer.MovedTo(owner)
    else
      stored((server, slot)) = dataOf(slot) :+ value
      migrations.updateWith(slot):
        _.map(running => running.copy(changes = running.changes :+ value))
      Answer.Done

  /** Copies the slot in the background. The old owner goes on serving it. */
  def startMigration(slot: Int, to: Int): Unit =
    if to != owners(slot) then migrations(slot) = Migration(to, dataOf(slot))

  /** Sends the changes since the copy and hands the slot over in one step. */
  def finishMigration(slot: Int): Unit =
    migrations
      .remove(slot)
      .foreach: migration =>
        stored.remove((owners(slot), slot))
        stored((migration.to, slot)) = migration.copy ++ migration.changes
        owners(slot) = migration.to

  /** The old owner still has everything, so nothing has to be repaired. */
  def cancelMigration(slot: Int): Unit = migrations.remove(slot)

/** Remembers which server has which slot, and learns from the answer MOVED. */
final class ClusterClient(servers: SlotServers, firstServer: Int):
  private val known = mutable.HashMap.empty[Int, Int]
  private var moved = 0

  def redirections: Int = moved

  @tailrec
  def write(slot: Int, value: String): Unit =
    servers.write(known.getOrElse(slot, firstServer), slot, value) match
      case Answer.Done            => ()
      case Answer.MovedTo(server) =>
        moved += 1
        known(slot) = server
        write(slot, value)
