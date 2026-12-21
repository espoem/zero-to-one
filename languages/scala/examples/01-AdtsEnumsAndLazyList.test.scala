package scalafp.examples

import scalafp.lib.{Expr, MyList, eval, firstDuplicate}

class AdtsEnumsAndLazyListSuite extends munit.FunSuite:

  test(
    "Scala 3 enum ADT supports @tailrec stack-safe transformations on 50,000 elements"
  ) {
    val n = 50_000
    var list: MyList[Int] = MyList.Nil
    var i = n
    while i > 0 do
      list = MyList.Cons(i, list)
      i -= 1

    val doubled = MyList.map(list)(_ * 2)
    assertEquals(doubled.headOption, Some(2))
    val sum = MyList.foldLeft(doubled, 0L)(_ + _)
    val expected = n.toLong * (n + 1).toLong
    assertEquals(sum, expected)
  }

  test(
    "GADT pattern matching refines existential and branch return types statically"
  ) {
    val program: Expr[Int] =
      Expr.If(
        Expr.Eq(Expr.Add(Expr.IntLit(2), Expr.IntLit(3)), Expr.IntLit(5)),
        Expr.Add(Expr.IntLit(10), Expr.IntLit(32)),
        Expr.IntLit(0)
      )
    assertEquals(eval(program), 42)
  }

  test(
    "LazyList is lazy in BOTH head and tail on construction (unlike Scala 2 Stream)"
  ) {
    var evaluatedHeads = 0
    var evaluatedTails = 0

    val ll: LazyList[Int] = LazyList.cons(
      { evaluatedHeads += 1; 10 }, {
        evaluatedTails += 1
        LazyList.cons(
          { evaluatedHeads += 1; 20 },
          LazyList.empty
        )
      }
    )

    // Constructing LazyList evaluates neither head nor tail
    assertEquals(evaluatedHeads, 0)
    assertEquals(evaluatedTails, 0)

    // Accessing head evaluates only the first head thunk, not the tail
    assertEquals(ll.head, 10)
    assertEquals(evaluatedHeads, 1)
    assertEquals(evaluatedTails, 0)

    // Accessing second element evaluates tail and second head, memoizing first head
    assertEquals(ll.tail.head, 20)
    assertEquals(evaluatedHeads, 2)
    assertEquals(evaluatedTails, 1)
    assertEquals(ll.head, 10)
    assertEquals(evaluatedHeads, 2)
  }

  test(
    "LazyList generated via def traverses 1,000,000 elements"
  ) {
    def naturalsFrom(n: Int): LazyList[Int] =
      n #:: naturalsFrom(n + 1)

    val millionth = naturalsFrom(1).drop(999_999).head
    assertEquals(millionth, 1_000_000)
  }

  test(
    "Scala 3 boundary/break provides typed structured early exit without stackless exceptions escaping"
  ) {
    assertEquals(firstDuplicate(List(1, 2, 3, 2, 4)), Right(2))
    assertEquals(firstDuplicate(List(1, 2, 3)), Left("no duplicate found"))
  }
