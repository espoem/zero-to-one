import munit.ScalaCheckSuite
import org.scalacheck.Prop.forAll
import scala.compiletime.testing.typeChecks
import mastery.{*, given}

class TrampolineAndSTSuite extends ScalaCheckSuite:

  test("TailRec trampoline survives 100,000 chained flatMaps without StackOverflowError"):
    val n = 100_000
    val prog = (0 until n).foldLeft(TailRec.Return(0): TailRec[Int]) { (acc, _) =>
      acc.flatMap(x => TailRec.Suspend(() => TailRec.Return(x + 1)))
    }
    assertEquals(TailRec.run(prog), n)

  property("Pure ST in-place Quicksort is referentially transparent and matches List.sorted"):
    forAll: (xs: List[Int]) =>
      assertEquals(PureQuicksort.sort(xs), xs.sorted)

  test("STRef.read observes subsequent writes when the same ST action is reused"):
    val pair = ST.runST(
      [S] =>
        () =>
          for
            ref <- STRef[S, Int](10)
            readRef = ref.read
            before <- readRef
            _ <- ref.write(99)
            after <- readRef
          yield (before, after)
    )
    assertEquals(pair, (10, 99))

  test("Negative compile-time proof: STRef[S, Int] cannot escape rank-2 ST.runST"):
    val escapesRef = typeChecks(
      """
      val leaked = ST.runST([S] => () => STRef[S, Int](0))
      """
    )
    assert(!escapesRef, "STRef[S, Int] must not escape rank-2 quantified S")

    val escapesArray = typeChecks(
      """
      val leaked = ST.runST([S] => () => STArray.fromList[S, Int](List(1, 2, 3)))
      """
    )
    assert(!escapesArray, "STArray[S, Int] must not escape rank-2 quantified S")
