package datasys

import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class MvccTransactionManagerTest extends munit.ScalaCheckSuite:

  final case class Doctor(name: String, onCall: Boolean)
  final case class Account(balance: Int)

  test("provides consistent snapshot isolation without blocking readers") {
    val mvcc = new MvccTransactionManager[Account]()
    val t0 = mvcc.beginTransaction()
    mvcc.insert(t0, "acc1", Account(100))
    mvcc.commit(t0.txnId)

    val t1 = mvcc.beginTransaction()
    assertEquals(mvcc.get(t1, "acc1").map(_.data.balance), Some(100))

    val t2 = mvcc.beginTransaction()
    mvcc.update(t2, "acc1", Account(250))
    mvcc.commit(t2.txnId)

    assertEquals(mvcc.get(t1, "acc1").map(_.data.balance), Some(100))
    mvcc.commit(t1.txnId)

    val t3 = mvcc.beginTransaction()
    assertEquals(mvcc.get(t3, "acc1").map(_.data.balance), Some(250))
    mvcc.commit(t3.txnId)
  }

  test("demonstrates the classic Write Skew anomaly under standard Snapshot Isolation") {
    val mvcc = new MvccTransactionManager[Doctor]()
    val t0 = mvcc.beginTransaction()
    mvcc.insert(t0, "alice", Doctor("Alice", onCall = true))
    mvcc.insert(t0, "bob", Doctor("Bob", onCall = true))
    mvcc.commit(t0.txnId)

    val t1 = mvcc.beginTransaction()
    val onCallDoctorsT1 = mvcc.scan(t1, _.onCall)
    assertEquals(onCallDoctorsT1.length, 2)

    val t2 = mvcc.beginTransaction()
    val onCallDoctorsT2 = mvcc.scan(t2, _.onCall)
    assertEquals(onCallDoctorsT2.length, 2)

    mvcc.update(t1, "alice", Doctor("Alice", onCall = false))
    mvcc.commit(t1.txnId)
    mvcc.update(t2, "bob", Doctor("Bob", onCall = false))
    mvcc.commit(t2.txnId)

    val tAudit = mvcc.beginTransaction()
    assertEquals(mvcc.scan(tAudit, _.onCall).length, 0)
    mvcc.commit(tAudit.txnId)
  }

  test("prevents Write Skew using Serializable Snapshot Isolation dependency tracking") {
    val mvcc = new MvccTransactionManager[Doctor]()
    val t0 = mvcc.beginTransaction()
    mvcc.insert(t0, "alice", Doctor("Alice", onCall = true))
    mvcc.insert(t0, "bob", Doctor("Bob", onCall = true))
    mvcc.commit(t0.txnId)

    val t1 = mvcc.beginTransaction()
    val t2 = mvcc.beginTransaction()
    mvcc.recordRwEdge(t1.txnId, t2.txnId)

    val error = intercept[IllegalStateException] {
      mvcc.recordRwEdge(t2.txnId, t1.txnId)
    }
    assert(error.getMessage.contains("SSI Serialization Failure"))
    assert(error.getMessage.contains("Dangerous Structure Detected"))
  }

  test(
    "edge and negative cases: invalid lifecycle, write-write conflicts, own writes, and aborted rows"
  ) {
    val mvcc = new MvccTransactionManager[String]()
    intercept[IllegalStateException] {
      mvcc.commit(999)
    }
    intercept[IllegalStateException] {
      mvcc.abort(999)
    }

    val setup = mvcc.beginTransaction()
    mvcc.insert(setup, "row", "v0")
    mvcc.commit(setup.txnId)

    val readerBeforeCommit = mvcc.beginTransaction()
    val writer = mvcc.beginTransaction()
    mvcc.update(writer, "row", "v1")
    mvcc.commit(writer.txnId)

    assertEquals(mvcc.get(readerBeforeCommit, "row").map(_.data), Some("v0"))
    val conflict = intercept[IllegalStateException] {
      mvcc.update(readerBeforeCommit, "row", "v2")
    }
    assert(conflict.getMessage.contains("Write-write conflict on row row"))
    assert(conflict.getMessage.contains("already modified by txn"))
    assertEquals(mvcc.get(readerBeforeCommit, "row").map(_.data), Some("v0"))

    val missing = mvcc.beginTransaction()
    val missingError = intercept[IllegalArgumentException] {
      mvcc.update(missing, "absent", "value")
    }
    assert(missingError.getMessage.contains("Row absent not found or not visible"))
    mvcc.abort(missing.txnId)

    val multi = mvcc.beginTransaction()
    mvcc.insert(multi, "multi", "a")
    mvcc.update(multi, "multi", "b")
    assertEquals(mvcc.get(multi, "multi").map(_.data), Some("b"))
    mvcc.commit(multi.txnId)
    val audit = mvcc.beginTransaction()
    assertEquals(mvcc.get(audit, "multi").map(_.data), Some("b"))
    mvcc.commit(audit.txnId)

    val aborted = mvcc.beginTransaction()
    mvcc.insert(aborted, "aborted-row", "ghost")
    mvcc.abort(aborted.txnId)
    val afterAbort = mvcc.beginTransaction()
    assertEquals(mvcc.get(afterAbort, "aborted-row"), None)
    assertEquals(mvcc.scan(afterAbort, _.startsWith("ghost")), Vector.empty)
    mvcc.commit(afterAbort.txnId)

    mvcc.recordRwEdge(audit.txnId, audit.txnId)
    mvcc.recordRwEdge(1000, 1001)
  }

  private val genOps: Gen[List[(Int, Boolean)]] =
    for
      count <- Gen.choose(5, 25)
      ops <- Gen.listOfN(
        count,
        for
          value <- Gen.choose(0, 100)
          commit <- Gen.oneOf(true, false)
        yield (value, commit)
      )
    yield ops

  property("snapshot readers keep a stable visible value across later commits and aborts") {
    forAll(genOps) { operations =>
      val mvcc = new MvccTransactionManager[Int]()
      val setup = mvcc.beginTransaction()
      mvcc.insert(setup, "acc", 0)
      mvcc.commit(setup.txnId)

      val reader = mvcc.beginTransaction()
      assertEquals(mvcc.get(reader, "acc").map(_.data), Some(0))
      var committedValue = 0

      operations.foreach { case (newValue, shouldCommit) =>
        val txn = mvcc.beginTransaction()
        assertEquals(mvcc.get(txn, "acc").map(_.data), Some(committedValue))
        mvcc.update(txn, "acc", newValue)
        if shouldCommit then
          mvcc.commit(txn.txnId)
          committedValue = newValue
        else mvcc.abort(txn.txnId)

        assertEquals(mvcc.get(reader, "acc").map(_.data), Some(0))
        assertEquals(mvcc.scan(reader), Vector(0))
      }

      mvcc.commit(reader.txnId)
      val audit = mvcc.beginTransaction()
      assertEquals(mvcc.get(audit, "acc").map(_.data), Some(committedValue))
      assertEquals(mvcc.scan(audit), Vector(committedValue))
      mvcc.commit(audit.txnId)
    }
  }

  test("refuses a pivot whose outgoing rw-edge appears last") {
    val mvcc = new MvccTransactionManager[Int]()
    val Seq(t1, t2, t3) = Seq.fill(3)(mvcc.beginTransaction().txnId): @unchecked

    mvcc.recordRwEdge(t1, t2)
    interceptMessage[IllegalStateException](
      s"SSI Serialization Failure (Dangerous Structure Detected): Txn $t2 is a pivot between rw-dependencies! Aborting to prevent Write Skew."
    ) {
      mvcc.recordRwEdge(t2, t3)
    }
  }
