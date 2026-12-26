package dsa

import munit.ScalaCheckSuite
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

import scala.collection.mutable

class TreesAndHeapsSuite extends ScalaCheckSuite {
  private def buildBst(values: Seq[Int]): Option[TreeNode[Int]] = {
    var root: Option[TreeNode[Int]] = None
    for (value <- values) {
      if (root.isEmpty) root = Some(new TreeNode(value))
      else {
        var cur = root.get
        var placed = false
        while (!placed) {
          if (value < cur.value) {
            if (cur.left.isDefined) cur = cur.left.get
            else {
              cur.left = Some(new TreeNode(value))
              placed = true
            }
          } else if (cur.right.isDefined) cur = cur.right.get
          else {
            cur.right = Some(new TreeNode(value))
            placed = true
          }
        }
      }
    }
    root
  }

  private def collectNodes(root: Option[TreeNode[Int]]): Vector[TreeNode[Int]] = {
    val out = Vector.newBuilder[TreeNode[Int]]
    val stack = mutable.ArrayBuffer.empty[TreeNode[Int]]
    root.foreach(node => stack += node)
    while (stack.nonEmpty) {
      val node = stack.remove(stack.length - 1)
      out += node
      node.left.foreach(child => stack += child)
      node.right.foreach(child => stack += child)
    }
    out.result()
  }

  test("morrisInOrder traverses a BST in order, restores all threads and is repeatable") {
    val root = buildBst(Vector(4, 2, 6, 1, 3, 5, 7))
    val nodes = collectNodes(root)
    val before = nodes.map(node => (node.left, node.right))
    assertEquals(morrisInOrder(root), Vector(1, 2, 3, 4, 5, 6, 7))
    assertEquals(nodes.map(node => (node.left, node.right)), before)
    assertEquals(morrisInOrder(root), Vector(1, 2, 3, 4, 5, 6, 7))
    assertEquals(morrisInOrder(None), Vector.empty[Int])
  }

  property("morrisInOrder returns sorted values without leaving threads for random BSTs") {
    forAll(Gen.listOf(Gen.choose(-50, 50))) { raw =>
      val root = buildBst(raw)
      val nodes = collectNodes(root)
      val before = nodes.map(node => (node.left, node.right))
      val result = morrisInOrder(root)
      assertEquals(result, raw.sorted.toVector)
      assertEquals(nodes.map(node => (node.left, node.right)), before)
      true
    }
  }

  test("FenwickTree handles point updates, prefix/range sums and bounds checks") {
    val ft = new FenwickTree(5)
    val values = Vector(3, 2, 4, 1, 5)
    for ((value, index) <- values.zipWithIndex) ft.add(index, value.toLong)

    assertEquals(ft.prefixSum(0), 3L)
    assertEquals(ft.prefixSum(1), 5L)
    assertEquals(ft.prefixSum(2), 9L)
    assertEquals(ft.prefixSum(4), 15L)
    assertEquals(ft.prefixSum(-1), 0L)
    assertEquals(ft.rangeSum(0, 4), 15L)
    assertEquals(ft.rangeSum(1, 3), 7L)
    assertEquals(ft.rangeSum(2, 2), 4L)

    ft.add(2, -4L)
    assertEquals(ft.prefixSum(4), 11L)
    assertEquals(ft.rangeSum(2, 2), 0L)

    intercept[IllegalArgumentException] {
      ft.add(-1, 1L)
    }
    intercept[IllegalArgumentException] {
      ft.add(5, 1L)
    }
    intercept[IllegalArgumentException] {
      ft.prefixSum(5)
    }
    intercept[IllegalArgumentException] {
      new FenwickTree(-1)
    }
    assertEquals(new FenwickTree(0).prefixSum(-1), 0L)
  }

  property("FenwickTree point updates and prefix/range sums match prefix recomputation") {
    val genOp = for {
      kind <- Gen.oneOf(0, 1, 2)
      a <- Gen.choose(0, 19)
      b <- Gen.choose(0, 19)
      delta <- Gen.choose(-20, 20)
    } yield (kind, a, b, delta)
    val genOps = for {
      length <- Gen.choose(0, 60)
      ops <- Gen.listOfN(length, genOp)
    } yield ops

    forAll(Gen.choose(1, 20), genOps) { (size, ops) =>
      val ft = new FenwickTree(size)
      val model = Array.fill(size)(0)
      for ((kind, a, b, delta) <- ops) {
        kind match {
          case 0 =>
            val index = a % size
            ft.add(index, delta)
            model(index) += delta
            assertEquals(ft.prefixSum(index).toInt, model.take(index + 1).sum)
          case 1 =>
            val index = a % size
            assertEquals(ft.prefixSum(index).toInt, model.take(index + 1).sum)
          case _ =>
            val left = math.min(a % size, b % size)
            val right = math.max(a % size, b % size)
            assertEquals(ft.rangeSum(left, right).toInt, model.slice(left, right + 1).sum)
        }
      }
      var index = 0
      while (index < size) {
        assertEquals(ft.prefixSum(index).toInt, model.take(index + 1).sum)
        index += 1
      }
      true
    }
  }

  property("largestK equals the first k values of the sorted input") {
    forAll(Gen.listOf(Gen.choose(-20, 20)), Gen.choose(0, 12)) { (values, k) =>
      assertEquals(largestK(values.iterator, k), values.sorted.reverse.take(k).toVector)
      true
    }
  }

  test("largestK refuses a negative k") {
    intercept[IllegalArgumentException](largestK(Iterator(1), -1))
  }

  property("mergeSorted equals sorting all lists together") {
    forAll(Gen.listOf(Gen.listOf(Gen.choose(-20, 20)))) { raw =>
      val lists = raw.map(_.sorted.toVector).toVector
      assertEquals(mergeSorted(lists), raw.flatten.sorted.toVector)
      true
    }
  }
}
