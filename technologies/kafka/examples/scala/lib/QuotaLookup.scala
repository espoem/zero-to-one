package kafkatrack

/** A level in a quota rule: a named entity, the default entity, or absent. */
enum Level:
  case Named(name: String)
  case Default
  case Absent

/** `Default` is the default entity; `Absent` means that the rule does not name
  * this level.
  */
final case class QuotaRule(
    user: Level = Level.Absent,
    clientId: Level = Level.Absent,
    bytesPerSecond: Double
)

/** Finds the rule for a connection. The first level that has a rule wins. */
def quotaFor(
    rules: Seq[QuotaRule],
    user: String,
    clientId: String
): Option[QuotaRule] =
  val levels: Seq[(Level, Level)] = Seq(
    (Level.Named(user), Level.Named(clientId)),
    (Level.Named(user), Level.Default),
    (Level.Named(user), Level.Absent),
    (Level.Default, Level.Named(clientId)),
    (Level.Default, Level.Default),
    (Level.Default, Level.Absent),
    (Level.Absent, Level.Named(clientId)),
    (Level.Absent, Level.Default)
  )
  levels.iterator
    .flatMap((u, c) =>
      rules.find(candidate => candidate.user == u && candidate.clientId == c)
    )
    .nextOption()
