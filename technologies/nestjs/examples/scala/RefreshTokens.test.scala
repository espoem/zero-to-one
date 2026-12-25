package nesttrack

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class RefreshTokensSuite extends ScalaCheckSuite:
  property("each token works once, and after a reuse none works"):
    forAll(Gen.listOf(Gen.choose(1, 6))) { tokens =>
      val (_, results) = tokens.foldLeft(
        (TokenFamily(), Vector.empty[(Int, RefreshResult)])
      ) { case ((family, results), token) =>
        val (next, result) = family.refresh(token)
        (next, results :+ (token -> result))
      }
      val renewed = results.collect { case (token, RefreshResult.Renewed) =>
        token
      }
      assertEquals(renewed, Vector.range(1, renewed.size + 1))
      val afterReuse = results.dropWhile(_._2 != RefreshResult.Reuse).drop(1)
      assert(afterReuse.forall(_._2 == RefreshResult.Refused))
    }

  test("a client that repeats a request after a lost answer is signed out"):
    val (family, _) = TokenFamily().refresh(1)
    val (revoked, result) = family.refresh(1)
    assertEquals(result, RefreshResult.Reuse)
    assertEquals(revoked.refresh(2)._2, RefreshResult.Refused)
