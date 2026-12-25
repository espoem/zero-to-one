package gittrack

import gittrack.ObjectId.*

class ObjectIdTest extends munit.FunSuite:

  test("a blob has the id that Git computes for the same text") {
    assertEquals(
      objectId("blob", "hello\n".getBytes),
      "ce013625030ba8dba906f756967f9e9ca394464a"
    )
  }

  test("the empty tree has its known id") {
    assertEquals(
      objectId("tree", treeContent(Seq.empty)),
      "4b825dc642cb6eb9a060e54bf8d69288fbee4904"
    )
  }

  test("a folder is sorted as if it ended with a slash") {
    val blob = objectId("blob", Array.empty)
    val content =
      treeContent(Seq(TreeEntry("40000", "lib", blob), TreeEntry("100644", "lib.txt", blob)))
    assert(String(content, "ISO-8859-1").startsWith("100644 lib.txt"))
  }
