package datasys

/** `left -> right`: two rows that agree on `left` also agree on `right`. */
final case class Dependency(left: Vector[String], right: Vector[String])

enum NormalForm:
  case First, Second, Third, BoyceCodd

/** All results list attributes in the order in which the relation declares them. Lists of attribute
  * sets have a fixed order too, so every language returns the same value.
  */
object NormalForms:

  private def check(
      attributes: Vector[String],
      dependencies: Vector[Dependency],
      others: Vector[String] = Vector.empty
  ): Unit =
    require(attributes.nonEmpty, "the relation has no attributes")
    require(attributes.distinct.size == attributes.size, "attribute names must be unique")
    require(
      dependencies.forall(d => d.left.nonEmpty && d.right.nonEmpty),
      "a dependency needs attributes on both sides"
    )
    val used = dependencies.flatMap(d => d.left ++ d.right) ++ others
    used.find(name => !attributes.contains(name)).foreach { name =>
      throw IllegalArgumentException(s"unknown attribute: $name")
    }

  /** All subsets, smallest first, and by position within one size. */
  private def subsets(items: Vector[String]): Iterator[Vector[String]] =
    Iterator.range(0, items.size + 1).flatMap(items.combinations)

  private def closureOf(dependencies: Vector[Dependency], start: Vector[String]): Set[String] =
    @scala.annotation.tailrec
    def grow(closure: Set[String], waiting: Vector[Dependency]): Set[String] =
      val (ready, later) = waiting.partition(_.left.forall(closure.contains))
      if ready.isEmpty then closure else grow(closure ++ ready.flatMap(_.right), later)
    grow(start.toSet, dependencies)

  private def isSuperkey(
      attributes: Vector[String],
      dependencies: Vector[Dependency],
      subset: Vector[String]
  ): Boolean =
    val closure = closureOf(dependencies, subset)
    attributes.forall(closure.contains)

  /** X+: every attribute that follows from `start`. */
  def attributeClosure(
      attributes: Vector[String],
      dependencies: Vector[Dependency],
      start: Vector[String]
  ): Vector[String] =
    check(attributes, dependencies, start)
    attributes.filter(closureOf(dependencies, start).contains)

  /** All minimal sets whose closure is the whole relation. Exponential in the worst case. */
  def candidateKeys(
      attributes: Vector[String],
      dependencies: Vector[Dependency]
  ): Vector[Vector[String]] =
    check(attributes, dependencies)
    val determined = dependencies.flatMap(_.right).toSet
    // An attribute on no right side follows from nothing else, so every key has it.
    subsets(attributes.filter(determined.contains)).foldLeft(Vector.empty[Vector[String]]) {
      (keys, extra) =>
        val subset = attributes.filter(name => !determined.contains(name) || extra.contains(name))
        if keys.exists(_.forall(subset.contains)) || !isSuperkey(attributes, dependencies, subset)
        then keys
        else keys :+ subset
    }

  /** The highest normal form up to BCNF. The values are taken to be atomic (1NF). */
  def highestNormalForm(
      attributes: Vector[String],
      dependencies: Vector[Dependency]
  ): NormalForm =
    val keys = candidateKeys(attributes, dependencies)
    val prime = keys.flatten.toSet
    // For the whole relation it is enough to test the listed dependencies.
    val violations = dependencies.filter(d =>
      !d.right.forall(d.left.contains) && !isSuperkey(attributes, dependencies, d.left)
    )
    def partial = keys.exists(key =>
      subsets(key).exists(part =>
        part.size < key.size && !closureOf(dependencies, part).subsetOf(prime)
      )
    )
    if violations.isEmpty then NormalForm.BoyceCodd
    else if violations.forall(d => d.right.forall(a => d.left.contains(a) || prime.contains(a)))
    then NormalForm.Third
    else if partial then NormalForm.First
    else NormalForm.Second

  private def withoutContained(parts: Vector[Vector[String]]): Vector[Vector[String]] =
    parts.zipWithIndex.collect {
      case (part, i) if !parts.zipWithIndex.exists { (other, j) =>
            i != j && part.forall(other.contains) && (part.size < other.size || j < i)
          } =>
        part
    }

  /** Splits until each part is in BCNF. Lossless; it can lose dependencies. */
  def decomposeBcnf(
      attributes: Vector[String],
      dependencies: Vector[Dependency]
  ): Vector[Vector[String]] =
    check(attributes, dependencies)
    def split(part: Vector[String]): Vector[Vector[String]] =
      // The closure under all of F, cut to the part, covers the projected dependencies.
      subsets(part)
        .map(left => (left, closureOf(dependencies, left)))
        .find { (left, closure) =>
          val determined = part.count(closure.contains)
          determined > left.size && determined < part.size
        } match
        case Some((left, closure)) =>
          split(part.filter(closure.contains)) ++
            split(part.filter(name => left.contains(name) || !closure.contains(name)))
        case None => Vector(part)
    withoutContained(split(attributes))

  /** An equivalent set with single right sides and nothing that can be removed. */
  private def minimalCover(
      attributes: Vector[String],
      dependencies: Vector[Dependency]
  ): Vector[Dependency] =
    import scala.math.Ordering.Implicits.seqOrdering
    def order(unit: Dependency) =
      (unit.left.size, unit.left.map(attributes.indexOf), attributes.indexOf(unit.right.head))
    def implies(units: Vector[Dependency], left: Vector[String], right: Vector[String]) =
      closureOf(units, left).contains(right.head)

    val units = for
      d <- dependencies
      name <- d.right if !d.left.contains(name)
    yield Dependency(attributes.filter(d.left.contains), Vector(name))
    val sorted = units.sortBy(order)

    val reduced = sorted.indices.foldLeft(sorted) { (cover, index) =>
      cover(index).left.foldLeft(cover) { (current, name) =>
        val unit = current(index)
        val smaller = unit.left.filterNot(_ == name)
        if implies(current, smaller, unit.right) then
          current.updated(index, unit.copy(left = smaller))
        else current
      }
    }

    @scala.annotation.tailrec
    def prune(cover: Vector[Dependency], index: Int): Vector[Dependency] =
      if index >= cover.size then cover
      else
        val others = cover.patch(index, Nil, 1)
        if implies(others, cover(index).left, cover(index).right) then prune(others, index)
        else prune(cover, index + 1)
    prune(reduced.sortBy(order), 0)

  /** 3NF synthesis. Lossless and keeps every dependency. */
  def synthesize3nf(
      attributes: Vector[String],
      dependencies: Vector[Dependency]
  ): Vector[Vector[String]] =
    check(attributes, dependencies)
    val cover = minimalCover(attributes, dependencies)
    val grouped = cover.map(_.left).distinct.map { left =>
      val group = left ++ cover.filter(_.left == left).flatMap(_.right)
      attributes.filter(group.contains)
    }
    val parts =
      if grouped.exists(isSuperkey(attributes, dependencies, _)) then grouped
      else grouped :+ candidateKeys(attributes, dependencies).head
    withoutContained(parts)
