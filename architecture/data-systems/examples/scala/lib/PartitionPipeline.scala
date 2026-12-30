package datasys

import scala.annotation.tailrec
import scala.collection.mutable
import scala.util.{Failure, Success, Try}

/** One step. Its output depends only on the interval and on the output of its upstream tasks.
  */
final case class PipelineTask(
    name: String,
    upstream: Vector[String],
    run: (Int, Vector[String]) => Vector[String]
)

enum RunResult:
  case Published, AuditFailed, Failed

/** One table with one partition per data interval. `publish` is the only way to publish.
  */
class PartitionStore:
  private val published = mutable.Map.empty[Int, Vector[String]]
  private val staged = mutable.Map.empty[Int, Vector[String]]
  private val claimed = mutable.Set.empty[Int]

  /** False if another run holds the interval. */
  def claim(interval: Int): Boolean = claimed.add(interval)

  def release(interval: Int): Unit =
    claimed -= interval
    ()

  /** Replaces the staged output of the interval. No reader sees it. */
  def stage(interval: Int, rows: Vector[String]): Unit =
    staged(interval) = rows

  /** Audits the staged output and, if it passes, replaces the whole partition in one step.
    */
  def publish(interval: Int, audit: Vector[String] => Boolean): Boolean =
    staged.get(interval).filter(audit) match
      case Some(rows) =>
        published(interval) = rows
        staged -= interval
        true
      case None => false

  def read(interval: Int): Option[Vector[String]] = published.get(interval)

/** Hands out the intervals of [from, to), at most `limit` of them at a time. */
class Backfill(
    store: PartitionStore,
    from: Int,
    to: Int,
    limit: Int,
    newestFirst: Boolean = false
):
  require(limit >= 1, "the concurrency limit must be at least 1")

  private var queued =
    if newestFirst then Vector.range(from, to).reverse
    else Vector.range(from, to)
  private var active = Vector.empty[Int]

  def running: Vector[Int] = active

  /** Claims the next queued interval that no other run holds. */
  def start(): Option[Int] =
    val next = if active.size >= limit then None else queued.find(store.claim)
    next.foreach { interval =>
      queued = queued.filterNot(_ == interval)
      active :+= interval
    }
    next

  def finish(interval: Int): Unit =
    if active.contains(interval) then
      active = active.filterNot(_ == interval)
      store.release(interval)

object PartitionPipeline:

  /** The tasks in an order in which each one follows its upstream tasks. */
  def orderTasks(tasks: Vector[PipelineTask]): Vector[PipelineTask] =
    require(tasks.map(_.name).distinct.size == tasks.size, "task names must be unique")
    @tailrec
    def place(
        waiting: Vector[PipelineTask],
        ordered: Vector[PipelineTask],
        placed: Set[String]
    ): Vector[PipelineTask] =
      if waiting.isEmpty then ordered
      else
        val index = waiting.indexWhere(_.upstream.forall(placed.contains))
        if index < 0 then
          throw IllegalArgumentException(
            "the task graph has a cycle or an unknown upstream task"
          )
        val task = waiting(index)
        place(waiting.patch(index, Nil, 1), ordered :+ task, placed + task.name)
    place(tasks, Vector.empty, Set.empty)

  /** The output of the tasks that no other task reads, in the order of their declaration.
    */
  def computePartition(
      tasks: Vector[PipelineTask],
      interval: Int
  ): Vector[String] =
    val outputs = orderTasks(tasks).foldLeft(
      Map.empty[String, Vector[String]]
    ) { (done, task) =>
      done.updated(task.name, task.run(interval, task.upstream.flatMap(done)))
    }
    val read = tasks.flatMap(_.upstream).toSet
    tasks
      .filterNot(task => read.contains(task.name))
      .flatMap(task => outputs(task.name))

  /** Computes, stages, audits and publishes. A failed computation is repeated; a failed audit is
    * not.
    */
  def executeRun(
      store: PartitionStore,
      tasks: Vector[PipelineTask],
      audit: Vector[String] => Boolean,
      interval: Int,
      attempts: Int = 3
  ): RunResult =
    require(attempts >= 1, "at least 1 attempt is needed")
    orderTasks(
      tasks
    ) // a broken graph is an error of the program, not a failure to retry
    @tailrec
    def attempt(left: Int): RunResult =
      if left == 0 then RunResult.Failed
      else
        Try(computePartition(tasks, interval)) match
          case Failure(_) => attempt(left - 1)
          case Success(rows) =>
            store.stage(interval, rows)
            if store.publish(interval, audit) then RunResult.Published
            else RunResult.AuditFailed
    attempt(attempts)

  /** Runs a backfill to its end. `pick` chooses which running interval finishes next. An interval
    * that another run holds is skipped: the result has no entry for it. On an error, all running
    * intervals are released and the error is thrown again.
    */
  def runBackfill(
      store: PartitionStore,
      tasks: Vector[PipelineTask],
      audit: Vector[String] => Boolean,
      backfill: Backfill,
      pick: Vector[Int] => Int = _.head
  ): Map[Int, RunResult] =
    orderTasks(tasks)
    @tailrec
    def drive(results: Map[Int, RunResult]): Map[Int, RunResult] =
      while backfill.start().isDefined do ()
      if backfill.running.isEmpty then results
      else
        val interval = pick(backfill.running)
        require(backfill.running.contains(interval), s"interval $interval is not running")
        val result = executeRun(store, tasks, audit, interval)
        backfill.finish(interval)
        drive(results.updated(interval, result))
    try drive(Map.empty)
    finally backfill.running.foreach(backfill.finish) // empty unless an error stopped the run
