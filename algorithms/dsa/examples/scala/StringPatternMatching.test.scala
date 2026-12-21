package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class StringPatternMatchingSuite extends ScalaCheckSuite {
  test(
    "kmpSearch finds overlaps and handles empty, longer and absent patterns"
  ) {
    assertEquals(kmpSearch("ABABDABACDABABCABAB", "ABABCABAB"), Vector(10))
    assertEquals(kmpSearch("AAAAABAAABA", "AAAA"), Vector(0, 1))
    assertEquals(kmpSearch("aaa", "aa"), Vector(0, 1))
    assertEquals(kmpSearch("abc", ""), Vector.empty)
    assertEquals(kmpSearch("", "a"), Vector.empty)
    assertEquals(kmpSearch("abc", "abcd"), Vector.empty)
    assertEquals(kmpSearch("abcabc", "abc"), Vector(0, 3))
  }

  test("zSearch finds overlapping occurrences and handles empty strings") {
    assertEquals(zSearch("GEEKS FOR GEEKS", "GEEKS"), Vector(0, 10))
    assertEquals(zSearch("aaa", "aa"), Vector(0, 1))
    assertEquals(zSearch("a$b$a", "a$"), Vector(0))
    assertEquals(zSearch("a$b$a", "$a"), Vector(3))
    assertEquals(zSearch("abc", ""), Vector.empty)
    assertEquals(zSearch("", "a"), Vector.empty)
    assertEquals(zSearch("abc", "abcd"), Vector.empty)
  }

  test(
    "longestPalindromeManacher handles canonical, tie, repeated and tiny strings"
  ) {
    assertEquals(longestPalindromeManacher("babad"), "bab")
    assertEquals(longestPalindromeManacher("cbbd"), "bb")
    assertEquals(longestPalindromeManacher("racecar"), "racecar")
    assertEquals(longestPalindromeManacher("aaaa"), "aaaa")
    assertEquals(longestPalindromeManacher("a"), "a")
    assertEquals(longestPalindromeManacher(""), "")
    assertEquals(longestPalindromeManacher("ab"), "a")
    assertEquals(longestPalindromeManacher("bananas"), "anana")
  }

  property("kmpSearch and zSearch match the naive overlapping search oracle") {
    val genChar = Gen.oneOf('a', 'b', 'c', '$')
    val genText = for {
      count <- Gen.choose(0, 40)
      chars <- Gen.listOfN(count, genChar)
    } yield chars.mkString
    val genPattern = for {
      count <- Gen.choose(0, 5)
      chars <- Gen.listOfN(count, genChar)
    } yield chars.mkString

    forAll(genText, genPattern) { (text, pattern) =>
      val expected =
        if pattern.isEmpty then Vector.empty
        else {
          val builder = Vector.newBuilder[Int]
          var idx = text.indexOf(pattern)
          while idx >= 0 do {
            builder += idx
            idx = text.indexOf(pattern, idx + 1)
          }
          builder.result()
        }
      assertEquals(kmpSearch(text, pattern), expected)
      assertEquals(zSearch(text, pattern), expected)
      true
    }
  }

  property(
    "longestPalindromeManacher returns a longest palindromic substring"
  ) {
    val genString = for {
      count <- Gen.choose(0, 14)
      chars <- Gen.listOfN(count, Gen.oneOf('a', 'b', 'c'))
    } yield chars.mkString

    forAll(genString) { s =>
      val actual = longestPalindromeManacher(s)
      assertEquals(actual, actual.reverse)
      assert(s.contains(actual))
      var bestLength = 0
      var i = 0
      while i < s.length do {
        var j = i
        while j < s.length do {
          val candidate = s.substring(i, j + 1)
          if candidate == candidate.reverse then bestLength = math.max(bestLength, candidate.length)
          j += 1
        }
        i += 1
      }
      assertEquals(actual.length, bestLength)
      true
    }
  }
}
