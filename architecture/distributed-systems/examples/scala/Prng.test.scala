package distsys

import munit.ScalaCheckSuite

class PrngTest extends ScalaCheckSuite {
  test("Prng matches the TypeScript sequence for seed 42") {
    val prng = new Prng(42)
    val values = Vector(prng.next(), prng.next(), prng.next())
    assertEquals(values, Vector(0.6011037519201636, 0.44829055899754167, 0.8524657934904099))
    val bounded = new Prng(42)
    assertEquals(bounded.int(-5, 5), 1)
    assertEquals(bounded.int(0, 100), 45)
  }

  test("Prng pick, shuffle and empty guard") {
    assertEquals(new Prng(1).shuffle(Vector(1, 2, 3, 4, 5)), Vector(5, 3, 2, 1, 4))
    val exception = intercept[IllegalArgumentException] {
      new Prng(1).pick(Vector.empty[Int])
    }
    assert(exception.getMessage.contains("empty"), exception.getMessage)
  }
}
