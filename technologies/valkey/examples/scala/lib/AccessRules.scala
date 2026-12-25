package valkeytrack

import scala.annotation.tailrec

enum Access:
  case Read, Write

final case class CommandInfo(categories: Set[String], access: Access)

/** The rules of one user or role, in the words of ACL SETUSER: `~app:* +@read
  * -keys`.
  */
final class Permissions(rules: String):
  import Permissions.*

  private val (commands, keys) =
    rules
      .split(' ')
      .toList
      .filter(_.nonEmpty)
      .partitionMap:
        case rule if rule.startsWith("+") || rule.startsWith("-") => Left(rule)
        case Limited(access, pattern) => Right(KeyRule(access, pattern))
        case s"~$pattern"             => Right(KeyRule("RW", pattern))
        case rule                     =>
          throw IllegalArgumentException(s"unknown rule $rule")

  def allows(name: String, info: CommandInfo, used: Seq[String]): Boolean =
    val letter = if info.access == Access.Read then 'R' else 'W'
    allowsCommand(name, info) && used.forall: key =>
      keys.exists: rule =>
        rule.access.contains(letter) && matches(rule.pattern, key)

  /** The last rule that names the command or one of its categories decides. */
  private def allowsCommand(name: String, info: CommandInfo): Boolean =
    val names = info.categories.map("@" + _) ++ Set(name, "@all")
    commands
      .findLast(rule => names(rule.drop(1)))
      .exists(_.startsWith("+"))

object Permissions:
  private final case class KeyRule(access: String, pattern: String)
  private val Limited = "%(R|W|RW)~(.*)".r

  /** A user may do what its own rules or one of its roles allow. Parts of two
    * do not add up.
    */
  def isAllowed(
      sets: Seq[Permissions],
      name: String,
      info: CommandInfo,
      keys: Seq[String]
  ): Boolean = sets.exists(_.allows(name, info, keys))

  /** `*` stands for any text, `?` for one character. */
  def matches(pattern: String, text: String): Boolean =
    /** `star` and `retry`: where the last star is, and where its text ends. */
    @tailrec
    def go(p: Int, t: Int, star: Int, retry: Int): Boolean =
      // invariant: pattern[0, p) matches text[0, t)
      if t == text.length then pattern.drop(p).forall(_ == '*')
      else
        pattern.lift(p) match
          case Some('*')                           => go(p + 1, t, p, t)
          case Some(c) if c == '?' || c == text(t) =>
            go(p + 1, t + 1, star, retry)
          case _ if star >= 0 => go(star + 1, retry + 1, star, retry + 1)
          case _              => false
    go(0, 0, -1, 0)
