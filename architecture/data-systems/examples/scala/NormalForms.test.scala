package datasys

import datasys.NormalForms.*
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class NormalFormsTest extends munit.ScalaCheckSuite:

  override def scalaCheckTestParameters =
    super.scalaCheckTestParameters.withMinSuccessfulTests(300)

  private type Row = Map[String, Int]

  private def attrs(names: String): Vector[String] = names.map(_.toString).toVector

  private def fd(left: String, right: String): Dependency = Dependency(attrs(left), attrs(right))

  private def sets(parts: String*): Vector[Vector[String]] = parts.toVector.map(attrs)

  private def powerSet(items: Vector[String]): Vector[Vector[String]] =
    items.foldLeft(Vector(Vector.empty[String]))((all, item) => all ++ all.map(_ :+ item))

  /** Oracle: X+ is the intersection of all sets that contain X and are closed under F. */
  private class Oracle(attributes: Vector[String], dependencies: Vector[Dependency]):
    private val closed = powerSet(attributes).filter(set =>
      dependencies.forall(d => !d.left.forall(set.contains) || d.right.forall(set.contains))
    )

    def closure(start: Vector[String]): Vector[String] =
      val above = closed.filter(set => start.forall(set.contains))
      attributes.filter(name => above.forall(_.contains(name)))

    /** Candidate keys of a part under the dependencies projected from F+. */
    def keys(part: Vector[String]): Vector[Vector[String]] =
      val superkeys = powerSet(part).filter(x => part.forall(closure(x).contains))
      superkeys.filterNot(x => superkeys.exists(y => y.size < x.size && y.forall(x.contains)))

    /** The determined attributes of each BCNF violation in the part. */
    private def violations(part: Vector[String]): Vector[String] =
      for
        left <- powerSet(part)
        if !part.forall(closure(left).contains)
        name <- closure(left) if part.contains(name) && !left.contains(name)
      yield name

    def isBcnf(part: Vector[String]): Boolean = violations(part).isEmpty

    def is3nf(part: Vector[String]): Boolean =
      val prime = keys(part).flatten
      violations(part).forall(prime.contains)

    def is2nf(part: Vector[String]): Boolean =
      val prime = keys(part).flatten
      keys(part).forall(key =>
        powerSet(key)
          .filter(_.size < key.size)
          .forall(set => closure(set).forall(a => prime.contains(a) || !part.contains(a)))
      )

  /** Do the dependencies projected on the parts still imply every dependency of F? */
  private def preserves(
      attributes: Vector[String],
      dependencies: Vector[Dependency],
      parts: Vector[Vector[String]]
  ): Boolean =
    val truth = Oracle(attributes, dependencies)
    val projected = for
      part <- parts
      left <- powerSet(part)
    yield Dependency(left, truth.closure(left).filter(part.contains))
    val kept = Oracle(attributes, projected)
    dependencies.forall(d => d.right.forall(kept.closure(d.left).contains))

  /** Makes rows satisfy F: two values that must be equal become one in the whole column. */
  private def repair(rows: Vector[Row], dependencies: Vector[Dependency]): Vector[Row] =
    val clash = for
      d <- dependencies.iterator
      first <- rows.iterator
      second <- rows.iterator if d.left.forall(a => first(a) == second(a))
      name <- d.right.iterator if first(name) != second(name)
    yield (name, second(name), first(name))
    clash.nextOption() match
      case Some((name, from, to)) =>
        repair(
          rows.map(row => if row(name) == from then row.updated(name, to) else row),
          dependencies
        )
      case None => rows

  /** The natural join of the projections of the rows on the parts. */
  private def joinOfProjections(rows: Vector[Row], parts: Vector[Vector[String]]): Set[Row] =
    parts
      .foldLeft(Vector(Map.empty[String, Int])) { (joined, part) =>
        val projection = rows.map(row => part.map(a => a -> row(a)).toMap).distinct
        for
          left <- joined
          right <- projection if part.forall(a => left.get(a).forall(_ == right(a)))
        yield left ++ right
      }
      .toSet

  private val schemas: Gen[(Vector[String], Vector[Dependency], Vector[Row])] =
    for
      size <- Gen.choose(1, 5)
      attributes = attrs("abcde".take(size))
      side = Gen.atLeastOne(attributes).map(_.toVector)
      count <- Gen.choose(0, 5)
      dependencies <- Gen.listOfN(count, Gen.zip(side, side).map(Dependency(_, _)))
      rowCount <- Gen.choose(0, 6)
      rows <- Gen.listOfN(
        rowCount,
        Gen.listOfN(size, Gen.choose(0, 2)).map(values => attributes.zip(values).toMap)
      )
    yield (attributes, dependencies.toVector, rows.toVector)

  private val lesson = Vector("room", "slot", "course", "teacher", "phone")
  private val lessonRules = Vector(
    Dependency(Vector("room", "slot"), Vector("course")),
    Dependency(Vector("course"), Vector("teacher", "phone")),
    Dependency(Vector("teacher"), Vector("phone"))
  )

  test("the lesson table of the module splits into three tables") {
    assertEquals(
      attributeClosure(lesson, lessonRules, Vector("course")),
      Vector("course", "teacher", "phone")
    )
    assertEquals(candidateKeys(lesson, lessonRules), Vector(Vector("room", "slot")))
    assertEquals(highestNormalForm(lesson, lessonRules), NormalForm.Second)
    assertEquals(
      decomposeBcnf(lesson, lessonRules),
      Vector(
        Vector("teacher", "phone"),
        Vector("course", "teacher"),
        Vector("room", "slot", "course")
      )
    )
    assertEquals(
      synthesize3nf(lesson, lessonRules),
      Vector(
        Vector("course", "teacher"),
        Vector("teacher", "phone"),
        Vector("room", "slot", "course")
      )
    )
  }

  test("BCNF loses a dependency of the student, course and teacher table") {
    val table = Vector("student", "course", "teacher")
    val rules = Vector(
      Dependency(Vector("student", "course"), Vector("teacher")),
      Dependency(Vector("teacher"), Vector("course"))
    )
    assertEquals(highestNormalForm(table, rules), NormalForm.Third)
    assertEquals(
      candidateKeys(table, rules),
      Vector(Vector("student", "course"), Vector("student", "teacher"))
    )
    val parts = decomposeBcnf(table, rules)
    assertEquals(parts, Vector(Vector("course", "teacher"), Vector("student", "teacher")))
    assert(!preserves(table, rules, parts))
    assertEquals(synthesize3nf(table, rules), Vector(table))
  }

  test("a projected dependency that F does not list breaks BCNF") {
    val rules = Vector(fd("a", "b"), fd("bc", "d"))
    assertEquals(highestNormalForm(attrs("acde"), Vector.empty), NormalForm.BoyceCodd)
    assertEquals(attributeClosure(attrs("abcde"), rules, attrs("ac")), attrs("abcd"))
    assertEquals(highestNormalForm(attrs("acde"), Vector(fd("ac", "d"))), NormalForm.First)
    assertEquals(decomposeBcnf(attrs("abcde"), rules), sets("ab", "acd", "ace"))
    assertEquals(synthesize3nf(attrs("abcde"), rules), sets("ab", "bcd", "ace"))
  }

  test("a split on columns that are no key adds rows that were never there") {
    val rows = Vector(Map("a" -> 0, "b" -> 0, "c" -> 0), Map("a" -> 1, "b" -> 0, "c" -> 1))
    assertEquals(joinOfProjections(rows, sets("ab", "bc")).size, 4)
  }

  test("equal tables are kept once and no dependencies give one table") {
    assertEquals(synthesize3nf(attrs("ab"), Vector(fd("a", "b"), fd("b", "a"))), sets("ab"))
    assertEquals(synthesize3nf(attrs("ab"), Vector.empty), sets("ab"))
    assertEquals(decomposeBcnf(attrs("a"), Vector.empty), sets("a"))
  }

  test("bad input is refused") {
    def refused(message: String)(body: => Any): Unit =
      val error = intercept[IllegalArgumentException] { body; () }
      assert(error.getMessage.contains(message), error.getMessage)
    refused("no attributes")(candidateKeys(Vector.empty, Vector.empty))
    refused("unique")(candidateKeys(attrs("aa"), Vector.empty))
    refused("unknown attribute: z")(decomposeBcnf(attrs("a"), Vector(fd("a", "z"))))
    refused("both sides")(synthesize3nf(attrs("a"), Vector(fd("", "a"))))
    refused("both sides")(highestNormalForm(attrs("a"), Vector(fd("a", ""))))
    refused("unknown attribute: z")(attributeClosure(attrs("a"), Vector.empty, attrs("z")))
  }

  property("closure, keys and normal form agree with brute force") {
    forAll(schemas) { (attributes, dependencies, _) =>
      val truth = Oracle(attributes, dependencies)
      powerSet(attributes).foreach { start =>
        assertEquals(attributeClosure(attributes, dependencies, start), truth.closure(start))
      }
      assertEquals(
        candidateKeys(attributes, dependencies).map(_.mkString).sorted,
        truth.keys(attributes).map(_.mkString).sorted
      )
      val expected =
        if truth.isBcnf(attributes) then NormalForm.BoyceCodd
        else if truth.is3nf(attributes) then NormalForm.Third
        else if truth.is2nf(attributes) then NormalForm.Second
        else NormalForm.First
      assertEquals(highestNormalForm(attributes, dependencies), expected)
    }
  }

  property("every BCNF part is in BCNF and the join gives back the rows") {
    forAll(schemas) { (attributes, dependencies, rows) =>
      val parts = decomposeBcnf(attributes, dependencies)
      val truth = Oracle(attributes, dependencies)
      assert(parts.forall(truth.isBcnf))
      assertEquals(parts.flatten.toSet, attributes.toSet)
      val table = repair(rows, dependencies)
      assertEquals(joinOfProjections(table, parts), table.toSet)
    }
  }

  property("3NF synthesis keeps dependencies, is lossless and gives 3NF parts") {
    forAll(schemas) { (attributes, dependencies, rows) =>
      val parts = synthesize3nf(attributes, dependencies)
      val truth = Oracle(attributes, dependencies)
      assert(parts.forall(truth.is3nf))
      assert(preserves(attributes, dependencies, parts))
      val table = repair(rows, dependencies)
      assertEquals(joinOfProjections(table, parts), table.toSet)
      assertEquals(synthesize3nf(attributes, dependencies.reverse), parts)
    }
  }
