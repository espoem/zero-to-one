package datasys

import datasys.PartitionPipeline.*
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class PartitionPipelineTest extends munit.ScalaCheckSuite:

  private def passes(rows: Vector[String]): Boolean =
    !rows.exists(_.contains("bad"))

  private def step(name: String, upstream: String*): PipelineTask =
    PipelineTask(
      name,
      upstream.toVector,
      (_, rows) => rows.map(row => s"$row>$name")
    )

  private val orders = PipelineTask(
    "orders",
    Vector.empty,
    (day, _) => Vector(s"$day:a", s"$day:b")
  )

  /** Reachability by brute force: a graph has a cycle if a task reaches itself.
    */
  private def isRunnable(tasks: Vector[PipelineTask]): Boolean =
    val upstreamOf = tasks.map(task => task.name -> task.upstream).toMap
    def reaches(from: String, to: String, depth: Int): Boolean =
      depth <= tasks.size &&
        upstreamOf(from).exists(name => name == to || reaches(name, to, depth + 1))
    !tasks.exists(task => reaches(task.name, task.name, 0))

  private val graphs: Gen[Vector[PipelineTask]] =
    Gen.choose(1, 5).flatMap { size =>
      val names = Vector.tabulate(size)(index => s"t$index")
      Gen
        .listOfN(size, Gen.someOf(names))
        .map(edges => names.zip(edges).map((name, upstream) => step(name, upstream.toSeq*)))
    }

  test(
    "a second run of an interval replaces the partition and changes nothing"
  ) {
    val store = PartitionStore()
    executeRun(store, Vector(orders), passes, 1)
    executeRun(store, Vector(orders), passes, 1)
    assertEquals(store.read(1), Some(Vector("1:a", "1:b")))
  }

  test("a failed audit leaves the published partition visible") {
    val store = PartitionStore()
    executeRun(store, Vector(orders), passes, 1)
    val broken = PipelineTask("orders", Vector.empty, (_, _) => Vector("bad"))
    assertEquals(
      executeRun(store, Vector(broken), passes, 1),
      RunResult.AuditFailed
    )
    assertEquals(store.read(1), Some(Vector("1:a", "1:b")))
  }

  test("staged output is not readable") {
    val store = PartitionStore()
    store.stage(1, Vector("1:a"))
    assertEquals(store.read(1), None)
    assert(!store.publish(1, _ => false))
    assertEquals(store.read(1), None)
  }

  test(
    "a retry repeats a failed computation and stops after the last attempt"
  ) {
    var failures = 2
    val flaky = PipelineTask(
      "orders",
      Vector.empty,
      (_, _) =>
        if failures > 0 then
          failures -= 1
          throw java.io.IOException("source is away")
        Vector("a")
    )
    val store = PartitionStore()
    assertEquals(
      executeRun(store, Vector(flaky), passes, 1, 2),
      RunResult.Failed
    )
    assertEquals(store.read(1), None)
    assertEquals(
      executeRun(store, Vector(flaky), passes, 1, 1),
      RunResult.Published
    )
  }

  test("a cycle and an unknown upstream task are refused") {
    intercept[IllegalArgumentException](
      orderTasks(Vector(step("a", "b"), step("b", "a")))
    )
    intercept[IllegalArgumentException](orderTasks(Vector(step("a", "gone"))))
  }

  test("a repeated task name is refused") {
    intercept[IllegalArgumentException](orderTasks(Vector(step("a"), step("a"))))
  }

  test("a run with fewer than one attempt is refused") {
    List(0, -1).foreach { attempts =>
      intercept[IllegalArgumentException](
        executeRun(PartitionStore(), Vector(orders), passes, 1, attempts)
      )
    }
  }

  test("a pick of an interval that is not running is refused") {
    val store = PartitionStore()
    val backfill = Backfill(store, 1, 3, 2)
    intercept[IllegalArgumentException](
      runBackfill(store, Vector(orders), passes, backfill, _ => 9)
    )
    assertEquals(backfill.running, Vector.empty[Int])
  }

  test("an error releases all running intervals") {
    val store = PartitionStore()
    val broken: Vector[String] => Boolean = _ => throw java.io.IOException("audit is away")
    intercept[java.io.IOException](
      runBackfill(store, Vector(orders), broken, Backfill(store, 1, 3, 2))
    )
    assertEquals(List(store.claim(1), store.claim(2)), List(true, true))
  }

  test("a backfill skips an interval that another run holds") {
    val store = PartitionStore()
    store.claim(2)
    val results = runBackfill(store, Vector(orders), passes, Backfill(store, 1, 4, 2))
    assertEquals(results.keySet, Set(1, 3))
    assertEquals(store.read(2), None)
  }

  test("the list of running intervals is a copy") {
    val backfill = Backfill(PartitionStore(), 1, 3, 2)
    backfill.start()
    val before = backfill.running
    backfill.start()
    assertEquals(before, Vector(1))
  }

  test(
    "a backfill holds at most its limit and takes the newest interval first on request"
  ) {
    val backfill = Backfill(PartitionStore(), 1, 5, 2, newestFirst = true)
    assertEquals(List.fill(3)(backfill.start()), List(Some(4), Some(3), None))
    backfill.finish(4)
    assertEquals(backfill.start(), Some(2))
  }

  test("two backfills never run the same interval at the same time") {
    val store = PartitionStore()
    val first = Backfill(store, 1, 3, 1)
    val second = Backfill(store, 1, 3, 1)
    assertEquals(List(first.start(), second.start()), List(Some(1), Some(2)))
  }

  property("a task graph is ordered if and only if no task reaches itself") {
    forAll(graphs) { tasks =>
      if isRunnable(tasks) then
        val ordered = orderTasks(tasks)
        assertEquals(ordered.size, tasks.size)
        ordered.zipWithIndex.foreach { (task, index) =>
          assert(task.upstream.forall(ordered.take(index).map(_.name).contains))
        }
      else
        intercept[IllegalArgumentException](orderTasks(tasks))
        ()
    }
  }

  property("two backfills in any order give the state of one run per interval") {
    forAll(
      Gen.choose(0, 6),
      Gen.choose(1, 4),
      Gen.oneOf(true, false),
      Gen.listOfN(6, Gen.choose(0, 3)),
      Gen.someOf(0 to 5),
      Gen.someOf(0 to 5)
    ) { (days, limit, newestFirst, choices, badDays, oldDays) =>
      val load = PipelineTask(
        "load",
        Vector.empty,
        (day, _) => Vector(if badDays.contains(day) then "bad" else s"$day")
      )
      val tasks = Vector(load, step("clean", "load"))
      val store = PartitionStore()
      oldDays.foreach { day =>
        store.stage(day, Vector("old"))
        store.publish(day, passes)
      }
      val turns = Iterator.continually(choices).flatten
      val pick = (running: Vector[Int]) =>
        assert(running.size <= limit)
        running(turns.next() % running.size)
      (1 to 2).foreach { _ =>
        val backfill = Backfill(store, 0, days, limit, newestFirst)
        runBackfill(store, tasks, passes, backfill, pick)
        (0 until days).foreach { day =>
          val kept = Option.when(oldDays.contains(day))(Vector("old"))
          val fresh = Some(Vector(s"$day>clean"))
          assertEquals(store.read(day), if badDays.contains(day) then kept else fresh)
        }
      }
    }
  }
