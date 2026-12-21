package distsys

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class LinearizabilityCheckerTest extends ScalaCheckSuite:

  private def naiveLinearizable(
      history: Seq[Operation],
      initialVal: Int
  ): Boolean =
    if history.isEmpty then true
    else
      history.toList.permutations.exists { perm =>
        val respectsRealTime = perm.indices.forall { i =>
          ((i + 1) until perm.length).forall { j =>
            !(perm(j).res < perm(i).inv)
          }
        }
        val validSequential =
          var state = initialVal
          var ok = true
          for op <- perm do
            if ok then
              op.opType match
                case OpType.Write => state = op.value
                case OpType.Read  => if state != op.value then ok = false
          ok
        respectsRealTime && validSequential
      }

  test("verifies a valid concurrent linearizable history") {
    val history = Seq(
      Operation(1, OpType.Write, 100, inv = 1, res = 10),
      Operation(2, OpType.Read, 100, inv = 5, res = 15),
      Operation(3, OpType.Read, 100, inv = 12, res = 20)
    )
    assertEquals(checkLinearizability(history, 0), true)
  }

  test("catches a stale read after a completed write") {
    val history = Seq(
      Operation(1, OpType.Write, 100, inv = 1, res = 10),
      Operation(2, OpType.Read, 0, inv = 12, res = 18)
    )
    assertEquals(checkLinearizability(history, 0), false)
  }

  test("catches new-then-old anomaly across concurrent readers") {
    val staleHistory = Seq(
      Operation(1, OpType.Write, 1, inv = 1, res = 20),
      Operation(2, OpType.Read, 1, inv = 5, res = 10),
      Operation(3, OpType.Read, 0, inv = 12, res = 15)
    )
    assertEquals(checkLinearizability(staleHistory, 0), false)
  }

  test(
    "edge cases: empty history, initial value, single read, concurrent ties"
  ) {
    assertEquals(checkLinearizability(Seq.empty, 0), true)
    assertEquals(checkLinearizability(Seq.empty, 7), true)
    assertEquals(
      checkLinearizability(Seq(Operation(1, OpType.Read, 0, 0, 5)), 0),
      true
    )
    assertEquals(
      checkLinearizability(Seq(Operation(1, OpType.Read, 1, 0, 5)), 0),
      false
    )
    assertEquals(
      checkLinearizability(Seq(Operation(1, OpType.Read, 7, 0, 5)), 7),
      true
    )
    assertEquals(
      checkLinearizability(Seq(Operation(1, OpType.Read, 0, 0, 5)), 7),
      false
    )
    // Concurrent inv=res=1: read of old value can linearize before the write.
    val concurrent = Seq(
      Operation(1, OpType.Write, 1, 1, 1),
      Operation(2, OpType.Read, 0, 1, 1)
    )
    assertEquals(checkLinearizability(concurrent, 0), true)
    // Same-time operations in reversed input order remain accepted.
    assertEquals(checkLinearizability(concurrent.reverse, 0), true)
    // RegisterModel read never mutates state; write always valid.
    assertEquals(
      RegisterModel.step(3, Operation(1, OpType.Write, 9, 0, 1)),
      StepResult(true, 9)
    )
    assertEquals(
      RegisterModel.step(3, Operation(1, OpType.Read, 3, 0, 1)),
      StepResult(true, 3)
    )
    assertEquals(
      RegisterModel.step(3, Operation(1, OpType.Read, 4, 0, 1)),
      StepResult(false, 3)
    )
  }

  property("checkLinearizability matches brute-force permutation oracle") {
    val genOp =
      for
        inv <- Gen.choose(0, 6)
        res <- Gen.choose(inv, 8)
        opType <- Gen.oneOf(OpType.Read, OpType.Write)
        value <- Gen.choose(0, 2)
      yield (inv, res, opType, value)
    val genHistory =
      for
        k <- Gen.choose(0, 4)
        raw <- Gen.listOfN(k, genOp)
        initial <- Gen.choose(0, 2)
      yield
        val history = raw.zipWithIndex.map { case ((inv, res, opType, value), i) =>
          Operation(i + 1, opType, value, inv, res)
        }
        (history, initial)
    forAll(genHistory) { case (history, initial) =>
      assertEquals(
        checkLinearizability(history, initial),
        naiveLinearizable(history, initial),
        s"history=$history initial=$initial"
      )
    }
  }

  property(
    "checkLinearizability is invariant under reordering the input history"
  ) {
    val genOp =
      for
        inv <- Gen.choose(0, 6)
        res <- Gen.choose(inv, 8)
        opType <- Gen.oneOf(OpType.Read, OpType.Write)
        value <- Gen.choose(0, 2)
      yield (inv, res, opType, value)
    forAll(Gen.choose(0, 4).flatMap(k => Gen.listOfN(k, genOp))) { raw =>
      val history = raw.zipWithIndex.map { case ((inv, res, opType, value), i) =>
        Operation(i + 1, opType, value, inv, res)
      }
      assertEquals(
        checkLinearizability(history, 0),
        checkLinearizability(history.reverse, 0)
      )
    }
  }
