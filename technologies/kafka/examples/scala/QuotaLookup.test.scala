package kafkatrack

import java.util.Optional
import munit.ScalaCheckSuite
import org.apache.kafka.common.metrics.{Metrics, Quota}
import org.apache.kafka.common.utils.Time
import org.apache.kafka.server.config.ClientQuotaManagerConfig
import org.apache.kafka.server.quota.ClientQuotaEntity.ConfigEntity
import org.apache.kafka.server.quota.{ClientQuotaManager, QuotaType}
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class QuotaLookupSuite extends ScalaCheckSuite:
  test("the most exact quota wins, and a user beats a client ID") {
    val rules = Seq(
      QuotaRule(clientId = Level.Named("report"), bytesPerSecond = 1),
      QuotaRule(user = Level.Default, bytesPerSecond = 2),
      QuotaRule(user = Level.Named("anna"), bytesPerSecond = 3),
      QuotaRule(
        user = Level.Named("anna"),
        clientId = Level.Default,
        bytesPerSecond = 4
      )
    )
    assertEquals(
      quotaFor(rules, "anna", "report").map(_.bytesPerSecond),
      Some(4.0)
    )
    assertEquals(
      quotaFor(rules, "boris", "report").map(_.bytesPerSecond),
      Some(2.0)
    )
    assertEquals(
      quotaFor(rules.take(1), "boris", "report").map(_.bytesPerSecond),
      Some(1.0)
    )
    assertEquals(
      quotaFor(Seq.empty, "boris", "report"),
      None,
      "no rule means no limit"
    )
  }

  property("the broker's own code finds the same quota") {
    val names = Gen.oneOf(
      Level.Absent,
      Level.Default,
      Level.Named("anna"),
      Level.Named("boris")
    )
    val rule = for
      user <- names
      clientId <- names
      if user != Level.Absent || clientId != Level.Absent
      limit <- Gen.choose(1, 1000)
    yield QuotaRule(user, clientId, limit)
    val caller = Gen.oneOf("anna", "boris", "carl")
    forAll(Gen.listOf(rule), caller, caller) { (drawn, user, clientId) =>
      val rules = drawn.distinctBy(rule => (rule.user, rule.clientId))
      val expected = quotaFor(rules, user, clientId).map(_.bytesPerSecond)
      assertEquals(
        kafkaQuota(rules, user, clientId),
        expected.getOrElse(Long.MaxValue.toDouble)
      )
    }
  }

  private def kafkaQuota(
      rules: Seq[QuotaRule],
      user: String,
      clientId: String
  ): Double =
    val metrics = new Metrics()
    val manager = new ClientQuotaManager(
      new ClientQuotaManagerConfig(),
      metrics,
      QuotaType.PRODUCE,
      Time.SYSTEM,
      ""
    )
    try
      for rule <- rules do
        manager.updateQuota(
          entity(
            rule.user,
            ClientQuotaManager.DEFAULT_USER_ENTITY,
            new ClientQuotaManager.UserEntity(_)
          ),
          entity(
            rule.clientId,
            ClientQuotaManager.DEFAULT_USER_CLIENT_ID,
            new ClientQuotaManager.ClientIdEntity(_)
          ),
          Optional.of(new Quota(rule.bytesPerSecond, true))
        )
      manager.quota(user, clientId).bound()
    finally
      manager.shutdown()
      metrics.close()

  private def entity(
      level: Level,
      default: ConfigEntity,
      named: String => ConfigEntity
  ): Optional[ConfigEntity] = level match
    case Level.Named(name) => Optional.of(named(name))
    case Level.Default     => Optional.of(default)
    case Level.Absent      => Optional.empty()
