package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll
import scala.collection.mutable
import scala.concurrent.{Await, Future, Promise}
import scala.concurrent.ExecutionContext.Implicits.global
import scala.concurrent.duration.*
import scala.util.Try

class CachingAndDeadlocksTest extends munit.ScalaCheckSuite:

  test("Write-Around avoids cold-write cache pollution while incurring first-read misses") {
    val wtDb = mutable.LinkedHashMap.empty[String, String]
    val waDb = mutable.LinkedHashMap.empty[String, String]
    val hotKeys = Vector("hot:0", "hot:1", "hot:2", "hot:3")
    hotKeys.foreach { key =>
      wtDb(key) = s"v:$key"
      waDb(key) = s"v:$key"
    }

    val wt = new BoundedPolicyCache(4, wtDb, WritePolicy.WriteThrough)
    val wa = new BoundedPolicyCache(4, waDb, WritePolicy.WriteAround)

    hotKeys.foreach { key =>
      assertEquals(wt.read(key), Some(s"v:$key"))
      assertEquals(wa.read(key), Some(s"v:$key"))
    }
    wt.cacheHits = 0
    wt.cacheMisses = 0
    wa.cacheHits = 0
    wa.cacheMisses = 0

    for i <- 0 until 50 do
      wt.write(s"cold:$i", s"payload:$i")
      wa.write(s"cold:$i", s"payload:$i")

    hotKeys.foreach { key =>
      assertEquals(wt.read(key), Some(s"v:$key"))
      assertEquals(wa.read(key), Some(s"v:$key"))
    }
    assertEquals(wt.cacheMisses, 4)
    assertEquals(wa.cacheMisses, 0)
    assertEquals(wa.cacheHits, 4)
    assertEquals(wt.dbWrites, 50)
    assertEquals(wa.dbWrites, 50)

    wa.write("item:99", "fresh")
    assertEquals(wa.read("item:99"), Some("fresh"))
    assertEquals(wa.cacheMisses, 1)
    assertEquals(wa.read("item:99"), Some("fresh"))
    assertEquals(wa.cacheHits, 5)

    wa.write("item:99", "updated")
    assertEquals(wa.read("item:99"), Some("updated"))
    assertEquals(wa.cacheMisses, 2)
  }

  test("promotes reads to MRU and evicts the least recently used entry") {
    val db = mutable.LinkedHashMap("a" -> "A", "b" -> "B", "c" -> "C")
    val cache = new BoundedPolicyCache(2, db, WritePolicy.WriteAround)

    assertEquals(cache.read("a"), Some("A"))
    assertEquals(cache.read("b"), Some("B"))
    assertEquals(cache.read("a"), Some("A"))
    assertEquals(cache.read("c"), Some("C"))
    assert(cache.has("a") && cache.has("c"))
    assert(!cache.has("b"))
    assertEquals(cache.cacheHits, 1)
    assertEquals(cache.cacheMisses, 3)
    assertEquals(cache.dbReads, 3)
  }

  test(
    "edge and negative cases: peek is non-mutating, missing reads, capacity zero, and write-through updates"
  ) {
    val db = mutable.LinkedHashMap("a" -> "A", "b" -> "B", "c" -> "C")
    val cache = new BoundedPolicyCache(2, db, WritePolicy.WriteAround)

    assertEquals(cache.read("a"), Some("A"))
    assertEquals(cache.read("b"), Some("B"))
    assertEquals(cache.peek("a"), Some("A"))
    assertEquals(cache.size, 2)
    assertEquals(cache.read("c"), Some("C"))
    assert(!cache.has("a"))
    assert(cache.has("b") && cache.has("c"))
    assertEquals(cache.dbReads, 3)
    assertEquals(cache.cacheMisses, 3)
    assertEquals(cache.cacheHits, 0)

    val hitsBefore = cache.cacheHits
    val missesBefore = cache.cacheMisses
    val readsBefore = cache.dbReads
    assertEquals(cache.peek("b"), Some("B"))
    assertEquals(cache.cacheHits, hitsBefore)
    assertEquals(cache.cacheMisses, missesBefore)
    assertEquals(cache.dbReads, readsBefore)

    assertEquals(cache.read("missing"), None)
    assertEquals(cache.cacheMisses, missesBefore + 1)
    assertEquals(cache.dbReads, readsBefore + 1)
    assert(!cache.has("missing"))

    val zeroDb = mutable.LinkedHashMap("z" -> "Z")
    val zero = new BoundedPolicyCache(0, zeroDb, WritePolicy.WriteThrough)
    zero.write("w", "W")
    assertEquals(zero.size, 0)
    assertEquals(zero.peek("w"), None)
    assertEquals(zero.read("w"), Some("W"))
    assertEquals(zero.size, 0)

    val wtDb = mutable.LinkedHashMap.empty[String, String]
    val wt = new BoundedPolicyCache(1, wtDb, WritePolicy.WriteThrough)
    wt.write("x", "1")
    assertEquals(wt.peek("x"), Some("1"))
    assertEquals(wt.read("x"), Some("1"))
    assertEquals(wt.cacheHits, 1)
    wt.write("x", "2")
    assertEquals(wt.peek("x"), Some("2"))
    assertEquals(wtDb("x"), "2")
    assertEquals(wt.dbWrites, 2)

    val waDb = mutable.LinkedHashMap.empty[String, String]
    val wa = new BoundedPolicyCache(2, waDb, WritePolicy.WriteAround)
    wa.write("k", "v1")
    assertEquals(wa.size, 0)
    assertEquals(wa.read("k"), Some("v1"))
    assertEquals(wa.size, 1)
    wa.write("k", "v2")
    assertEquals(wa.size, 0)
    assertEquals(wa.read("k"), Some("v2"))
    assertEquals(wa.cacheMisses, 2)
  }

  test("write-around invalidates a cached copy on update and write-through inserts at MRU") {
    val db = mutable.LinkedHashMap("a" -> "1", "b" -> "2")
    val wa = new BoundedPolicyCache(2, db, WritePolicy.WriteAround)
    assertEquals(wa.read("a"), Some("1"))
    assertEquals(wa.read("b"), Some("2"))
    wa.write("a", "10")
    assert(!wa.has("a"))
    assertEquals(wa.read("a"), Some("10"))
    assert(wa.has("a") && wa.has("b"))

    val wtDb = mutable.LinkedHashMap.empty[String, String]
    val wt = new BoundedPolicyCache(2, wtDb, WritePolicy.WriteThrough)
    wt.read("a")
    wt.write("a", "1")
    wt.write("b", "2")
    assertEquals(wt.peek("a"), Some("1"))
    assertEquals(wt.peek("b"), Some("2"))
    wt.write("c", "3")
    assert(!wt.has("a"))
    assert(wt.has("b") && wt.has("c"))
  }

  private val genOp: Gen[(Int, String, String)] =
    for
      kind <- Gen.choose(0, 3)
      key <- Gen.oneOf("a", "b", "c")
      value <- Gen.oneOf("v1", "v2", "v3")
    yield (kind, key, value)

  private val genOps: Gen[List[(Int, String, String)]] =
    for
      count <- Gen.choose(5, 40)
      ops <- Gen.listOfN(count, genOp)
    yield ops

  property("random reads, writes, peeks, and has checks match a reference LRU model") {
    forAll(genOps, Gen.choose(0, 3), Gen.oneOf(WritePolicy.WriteThrough, WritePolicy.WriteAround)) {
      case (operations, capacity, policy) =>
        val actualDb = mutable.LinkedHashMap.empty[String, String]
        val modelDb = mutable.LinkedHashMap.empty[String, String]
        val cache = new BoundedPolicyCache(capacity, actualDb, policy)
        val modelEntries = mutable.LinkedHashMap.empty[String, String]
        var modelHits = 0
        var modelMisses = 0
        var modelReads = 0
        var modelWrites = 0

        def modelTouch(key: String, value: String): Unit =
          modelEntries.remove(key)
          modelEntries(key) = value
          if modelEntries.size > capacity then
            val oldest = modelEntries.head._1
            modelEntries.remove(oldest)

        def modelRead(key: String): Option[String] =
          modelEntries.get(key) match
            case Some(cached) =>
              modelHits += 1
              modelTouch(key, cached)
              Some(cached)
            case None =>
              modelMisses += 1
              modelReads += 1
              modelDb.get(key) match
                case Some(fromDb) =>
                  modelTouch(key, fromDb)
                  Some(fromDb)
                case None => None

        operations.foreach { case (kind, key, value) =>
          kind match
            case 0 => assertEquals(cache.read(key), modelRead(key))
            case 1 =>
              cache.write(key, value)
              modelWrites += 1
              modelDb(key) = value
              if policy == WritePolicy.WriteThrough then modelTouch(key, value)
              else modelEntries.remove(key)
            case 2 => assertEquals(cache.peek(key), modelEntries.get(key))
            case _ => assertEquals(cache.has(key), modelEntries.contains(key))

          assertEquals(cache.size, modelEntries.size)
          assert(cache.size <= math.max(0, capacity))
          assertEquals(cache.cacheHits, modelHits)
          assertEquals(cache.cacheMisses, modelMisses)
          assertEquals(cache.dbReads, modelReads)
          assertEquals(cache.dbWrites, modelWrites)
          assertEquals(actualDb.toMap, modelDb.toMap)
          assertEquals(cache.peek("a"), modelEntries.get("a"))
          assertEquals(cache.peek("b"), modelEntries.get("b"))
          assertEquals(cache.peek("c"), modelEntries.get("c"))
        }
    }
  }

  test("collapses concurrent misses into one load and serves the cached result afterwards") {
    val cache = new SingleFlightCache[String]()
    val gate = Promise[Unit]()
    var loaderCalls = 0
    val concurrency = 50

    val futures = Vector.fill(concurrency) {
      cache.get(
        "product:42",
        key => {
          loaderCalls += 1
          gate.future.map(_ => s"loaded:$key")
        }
      )
    }

    assertEquals(loaderCalls, 1)
    assertEquals(cache.dbLoads, 1)

    gate.success(())
    val results = Await.result(Future.sequence(futures), 5.seconds)
    assertEquals(results, Vector.fill(concurrency)("loaded:product:42"))
    assertEquals(cache.dbLoads, 1)

    val cached = Await.result(
      cache.get(
        "product:42",
        _ => {
          loaderCalls += 1
          Future.failed(new RuntimeException("should not load"))
        }
      ),
      5.seconds
    )
    assertEquals(cached, "loaded:product:42")
    assertEquals(loaderCalls, 1)
    assertEquals(cache.dbLoads, 1)
  }

  test("loads distinct keys independently, clears inflight after failures, and recovers on retry") {
    val cache = new SingleFlightCache[String]()
    val p1 = Promise[String]()
    val p2 = Promise[String]()
    var calls = 0

    val f1 = cache.get("k1", _ => { calls += 1; p1.future })
    val f2 = cache.get("k2", _ => { calls += 1; p2.future })
    assertEquals(calls, 2)
    assertEquals(cache.dbLoads, 2)
    p1.success("k1")
    p2.success("k2")
    assertEquals(Await.result(f1, 5.seconds), "k1")
    assertEquals(Await.result(f2, 5.seconds), "k2")

    val failGate = Promise[String]()
    var attempts = 0
    val waiters = Vector.fill(10)(
      cache.get(
        "flaky:1",
        _ => {
          attempts += 1
          failGate.future
        }
      )
    )
    assertEquals(attempts, 1)
    assertEquals(cache.dbLoads, 3)
    failGate.failure(new RuntimeException("transient_db_timeout"))

    val outcomes = waiters.map(future => Try(Await.result(future, 5.seconds)))
    assert(outcomes.forall(_.isFailure))
    assert(outcomes.forall(_.failed.get.getMessage == "transient_db_timeout"))
    assertEquals(cache.dbLoads, 3)

    val recovered = Await.result(
      cache.get("flaky:1", _ => Future.successful("recovered")),
      5.seconds
    )
    assertEquals(recovered, "recovered")
    assertEquals(cache.dbLoads, 4)

    val hit = Await.result(
      cache.get("flaky:1", _ => Future.failed(new RuntimeException("should hit"))),
      5.seconds
    )
    assertEquals(hit, "recovered")
    assertEquals(cache.dbLoads, 4)
  }

  test("synchronous loader exceptions propagate as failed futures and clear inflight state") {
    val cache = new SingleFlightCache[String]()
    val failed = Try(
      Await.result(
        cache.get("sync", _ => throw new RuntimeException("boom")),
        5.seconds
      )
    )
    assert(failed.isFailure)
    assertEquals(failed.failed.get.getMessage, "boom")
    assertEquals(cache.dbLoads, 1)

    val recovered = Await.result(
      cache.get("sync", _ => Future.successful("ok")),
      5.seconds
    )
    assertEquals(recovered, "ok")
    assertEquals(cache.dbLoads, 2)
  }

  private val genKey: Gen[String] = Gen.oneOf("a", "b", "c", "d")

  private val genKeys: Gen[List[String]] =
    for
      count <- Gen.choose(1, 20)
      keys <- Gen.listOfN(count, genKey)
    yield keys

  property("concurrent callers coalesce per distinct key and later calls hit the cache") {
    forAll(genKeys) { keys =>
      val cache = new SingleFlightCache[String]()
      val gate = Promise[Unit]()
      val loadCounts = mutable.Map.empty[String, Int].withDefaultValue(0)

      val futures = keys.map { key =>
        cache.get(
          key,
          k => {
            loadCounts(k) = loadCounts(k) + 1
            gate.future.map(_ => s"loaded:$k")
          }
        )
      }

      val distinct = keys.distinct
      assertEquals(cache.dbLoads, distinct.length)
      assertEquals(loadCounts.toMap, distinct.map(key => key -> 1).toMap)

      gate.success(())
      val results = Await.result(Future.sequence(futures), 5.seconds)
      assertEquals(results, keys.map(key => s"loaded:$key"))

      val repeated = keys.map { key =>
        cache.get(key, _ => Future.failed(new RuntimeException("should hit")))
      }
      val repeatedResults = Await.result(Future.sequence(repeated), 5.seconds)
      assertEquals(repeatedResults, keys.map(key => s"loaded:$key"))
      assertEquals(cache.dbLoads, distinct.length)
    }
  }

  test("detects a two-node deadlock cycle and aborting the victim unblocks the waiter") {
    val lm = new WaitForLockManager()
    assertEquals(lm.acquire("T1", "row:A"), true)
    assertEquals(lm.acquire("T2", "row:B"), true)
    assertEquals(lm.acquire("T1", "row:B"), false)
    assertEquals(lm.detectCycle(), None)
    assertEquals(lm.acquire("T2", "row:A"), false)

    val cycle = lm.detectCycle()
    assert(cycle.isDefined)
    val path = cycle.get
    assertEquals(path.head, path.last)
    assert(path.contains("T1") && path.contains("T2"))

    lm.abort("T2")
    assertEquals(lm.detectCycle(), None)
    assertEquals(lm.acquire("T1", "row:B"), true)
  }

  test("detects a three-node deadlock cycle in deterministic DFS order") {
    val lm = new WaitForLockManager()
    assertEquals(lm.acquire("T1", "r1"), true)
    assertEquals(lm.acquire("T2", "r2"), true)
    assertEquals(lm.acquire("T3", "r3"), true)
    assertEquals(lm.acquire("T1", "r2"), false)
    assertEquals(lm.acquire("T2", "r3"), false)
    assertEquals(lm.acquire("T3", "r1"), false)

    assertEquals(lm.detectCycle(), Some(Vector("T1", "T2", "T3", "T1")))
  }

  test("canonical lock ordering prevents circular waits across interleaved multi-key requests") {
    val lm = new WaitForLockManager()
    final class Queue(val txn: String, val keys: Vector[String]):
      var idx: Int = 0
      var done: Boolean = false

    val workloads = Vector(
      ("T1", Vector("row:B", "row:A")),
      ("T2", Vector("row:A", "row:B")),
      ("T3", Vector("row:C", "row:B"))
    )
    val queues = workloads.map { case (txn, keys) => new Queue(txn, keys.sorted) }

    var rounds = 0
    while queues.exists(!_.done) do
      rounds += 1
      assert(rounds <= 20, "canonical lock ordering must make progress without deadlock")
      queues.foreach { queue =>
        if !queue.done then
          val nextKey = queue.keys(queue.idx)
          val acquired = lm.acquire(queue.txn, nextKey)
          assertEquals(lm.detectCycle(), None)
          if acquired then
            queue.idx += 1
            if queue.idx == queue.keys.length then
              lm.abort(queue.txn)
              queue.done = true
      }
    assert(queues.forall(_.done))
    assertEquals(lm.detectCycle(), None)
  }

  test(
    "edge and negative cases: reentrant acquire, abort cleanup, acyclic chains, and unknown transactions"
  ) {
    val lm = new WaitForLockManager()
    assertEquals(lm.acquire("T1", "r1"), true)
    assertEquals(lm.acquire("T1", "r1"), true)
    lm.abort("unknown")
    assertEquals(lm.detectCycle(), None)

    assertEquals(lm.acquire("T2", "r1"), false)
    assertEquals(lm.acquire("T3", "r2"), true)
    assertEquals(lm.acquire("T1", "r2"), false)
    assertEquals(lm.acquire("T4", "r2"), false)
    lm.abort("T1")

    assertEquals(lm.detectCycle(), None)
    assertEquals(lm.acquire("T2", "r1"), true)
    assertEquals(lm.acquire("T3", "r2"), true)
    assertEquals(lm.detectCycle(), None)
  }

  private val genLockOp: Gen[(Int, String, String)] =
    for
      kind <- Gen.choose(0, 1)
      txn <- Gen.oneOf("T1", "T2", "T3", "T4")
      resource <- Gen.oneOf("r1", "r2", "r3", "r4")
    yield (kind, txn, resource)

  private val genLockOps: Gen[List[(Int, String, String)]] =
    for
      count <- Gen.choose(10, 40)
      ops <- Gen.listOfN(count, genLockOp)
    yield ops

  property("random acquire and abort operations match a wait-for graph oracle") {
    forAll(genLockOps) { operations =>
      val lm = new WaitForLockManager()
      val modelHolders = mutable.Map.empty[String, String]
      val modelWaiting = mutable.Map.empty[String, mutable.LinkedHashSet[String]]

      def modelAcquire(txn: String, resource: String): Boolean =
        modelHolders.get(resource) match
          case None =>
            modelHolders(resource) = txn
            true
          case Some(owner) if owner == txn => true
          case Some(owner) =>
            modelWaiting.getOrElseUpdate(txn, mutable.LinkedHashSet.empty) += owner
            false

      def modelAbort(txn: String): Unit =
        val held = modelHolders.collect {
          case (resource, owner) if owner == txn => resource
        }.toVector
        held.foreach(modelHolders.remove)
        modelWaiting.remove(txn)
        modelWaiting.values.foreach(_.remove(txn))

      def hasPath(from: String, target: String, seen: Set[String]): Boolean =
        modelWaiting.get(from).exists { neighbors =>
          neighbors.exists { next =>
            next == target || (!seen.contains(next) && hasPath(next, target, seen + next))
          }
        }

      def modelHasCycle(): Boolean =
        val nodes = modelWaiting.keys.toSet ++ modelWaiting.values.flatMap(_.toSet)
        nodes.exists(node => hasPath(node, node, Set(node)))

      operations.foreach { case (kind, txn, resource) =>
        if kind == 0 then assertEquals(lm.acquire(txn, resource), modelAcquire(txn, resource))
        else
          lm.abort(txn)
          modelAbort(txn)

        val cycle = lm.detectCycle()
        val expectedCycle = modelHasCycle()
        assertEquals(cycle.isDefined, expectedCycle)
        cycle.foreach { path =>
          assert(path.length >= 2)
          assertEquals(path.head, path.last)
          path.sliding(2).foreach {
            case Vector(from, to) =>
              assert(
                modelWaiting.get(from).exists(_.contains(to)),
                s"Returned cycle edge $from -> $to does not exist in the graph"
              )
            case _ => ()
          }
        }
      }
    }
  }
