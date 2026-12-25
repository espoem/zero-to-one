package kafkatrack

import java.net.InetAddress
import java.util
import munit.ScalaCheckSuite
import org.apache.kafka.common.Uuid
import org.apache.kafka.common.acl.{AclOperation, AclPermissionType}
import org.apache.kafka.common.metrics.Metrics
import org.apache.kafka.common.metrics.internals.PluginMetricsImpl
import org.apache.kafka.common.protocol.ApiKeys
import org.apache.kafka.common.resource
import org.apache.kafka.common.security.auth.{KafkaPrincipal, SecurityProtocol}
import org.apache.kafka.metadata.authorizer.{StandardAcl, StandardAuthorizer}
import org.apache.kafka.server.authorizer.{
  Action,
  AuthorizableRequestContext,
  AuthorizationResult
}
import org.scalacheck.Gen
import org.scalacheck.Prop.forAll

class AclAuthorizerSuite extends ScalaCheckSuite:
  override def scalaCheckTestParameters =
    super.scalaCheckTestParameters.withMinSuccessfulTests(2000)

  private def acl(
      permission: Permission = Permission.Allow,
      principal: String = "User:anna",
      host: String = "*",
      operation: Operation = Operation.Read,
      resourceType: ResourceType = ResourceType.Topic,
      pattern: PatternType = PatternType.Literal,
      name: String = "orders"
  ): Acl = Acl(
    permission,
    principal,
    host,
    operation,
    resourceType,
    pattern,
    name
  )

  private def read(
      principal: String = "User:anna",
      host: String = "10.1.2.3",
      operation: Operation = Operation.Read,
      resourceType: ResourceType = ResourceType.Topic,
      name: String = "orders"
  ): AccessRequest = AccessRequest(
    principal,
    host,
    operation,
    resourceType,
    name
  )

  test("nothing is allowed without a rule, except for super users") {
    assertEquals(new AclAuthorizer(Seq.empty).allows(read()), false)
    assertEquals(
      new AclAuthorizer(
        Seq.empty,
        AuthorizerOptions(superUsers = Seq("User:anna"))
      ).allows(read()),
      true
    )
  }

  test("one Deny wins over every Allow") {
    val authorizer = new AclAuthorizer(
      Seq(
        acl(
          principal = "User:*",
          pattern = PatternType.Prefixed,
          name = "orders"
        ),
        acl(permission = Permission.Deny, name = "orders-secret"),
        acl(name = "orders-secret")
      )
    )
    assertEquals(authorizer.allows(read(name = "orders-eu")), true)
    assertEquals(authorizer.allows(read(name = "orders-secret")), false)
    assertEquals(
      authorizer.allows(read(name = "orders-secret", principal = "User:boris")),
      true
    )
  }

  test("a prefix also covers names that nobody thought of") {
    val authorizer = new AclAuthorizer(
      Seq(acl(pattern = PatternType.Prefixed, name = "order"))
    )
    assertEquals(authorizer.allows(read(name = "orders")), true)
    assertEquals(authorizer.allows(read(name = "order-salaries")), true)
  }

  test("an Allow for Read includes Describe, a Deny for Read does not") {
    val describe = read(operation = Operation.Describe)
    assertEquals(new AclAuthorizer(Seq(acl())).allows(describe), true)
    val denied = new AclAuthorizer(
      Seq(
        acl(permission = Permission.Deny),
        acl(principal = "User:*", operation = Operation.Describe)
      )
    )
    assertEquals(denied.allows(read()), false)
    assertEquals(denied.allows(describe), true, "the topic is still visible")
  }

  test("the first rule for a topic locks out everyone else") {
    val before = new AclAuthorizer(
      Seq.empty,
      AuthorizerOptions(allowIfNoAcl = true)
    )
    assertEquals(before.allows(read(principal = "User:boris")), true)
    val after = new AclAuthorizer(
      Seq(acl()),
      AuthorizerOptions(allowIfNoAcl = true)
    )
    assertEquals(after.allows(read()), true)
    assertEquals(after.allows(read(principal = "User:boris")), false)
  }

  test("a host rule can name an address or a range") {
    val authorizer = new AclAuthorizer(
      Seq(
        acl(host = "10.1.0.0/16"),
        acl(host = "2001:db8::/32")
      )
    )
    assertEquals(authorizer.allows(read(host = "10.1.255.9")), true)
    assertEquals(authorizer.allows(read(host = "10.2.0.1")), false)
    assertEquals(authorizer.allows(read(host = "2001:db8::7")), true)
  }

  private val genName = Gen.oneOf("a", "ab", "abc", "b", "*")
  private val genPrincipal = Gen.oneOf("User:anna", "User:boris")
  private val genHost = Gen.oneOf("10.1.2.3", "10.2.0.1")

  private val genAcl: Gen[Acl] =
    for
      permission <- Gen.oneOf(Permission.Allow, Permission.Deny)
      principal <- Gen.frequency(2 -> genPrincipal, 1 -> Gen.const("User:*"))
      host <- Gen.frequency(
        1 -> genHost,
        1 -> Gen.oneOf("*", "10.1.0.0/16")
      )
      operation <- Gen.oneOf(
        Operation.All,
        Operation.Read,
        Operation.Write,
        Operation.Delete,
        Operation.Alter,
        Operation.Describe,
        Operation.AlterConfigs
      )
      resourceType <- Gen.oneOf(ResourceType.Topic, ResourceType.Group)
      pattern <- Gen.oneOf(PatternType.Literal, PatternType.Prefixed)
      name <- genName
    yield Acl(
      permission,
      principal,
      host,
      operation,
      resourceType,
      pattern,
      name
    )

  private val genRequest: Gen[AccessRequest] =
    for
      principal <- genPrincipal
      host <- genHost
      operation <- Gen.oneOf(
        Operation.Read,
        Operation.Write,
        Operation.Describe,
        Operation.DescribeConfigs
      )
      resourceType <- Gen.oneOf(ResourceType.Topic, ResourceType.Group)
      name <- Gen.oneOf("a", "ab", "abc", "b")
    yield AccessRequest(principal, host, operation, resourceType, name)

  private val genAcls: Gen[List[Acl]] =
    for
      size <- Gen.choose(0, 6)
      rules <- Gen.listOfN(size, genAcl)
    yield rules

  property("the index gives the same answer as asking each rule alone") {
    forAll(genAcls, genRequest) { (acls, request) =>
      // A rule alone answers "allowed" or not. A Deny is recognised by asking
      // its Allow twin.
      def applies(rule: Acl): Boolean =
        if rule.permission == Permission.Allow then
          new AclAuthorizer(Seq(rule)).allows(request)
        else
          val sameOperation =
            rule.operation == Operation.All ||
              rule.operation == request.operation
          sameOperation &&
          new AclAuthorizer(Seq(rule.copy(permission = Permission.Allow)))
            .allows(request)

      val applied = acls.filter(applies)
      val expected =
        applied.exists(_.permission == Permission.Allow) &&
          !applied.exists(_.permission == Permission.Deny)
      assertEquals(new AclAuthorizer(acls).allows(request), expected)
    }
  }

  property("the real authorizer of Kafka gives the same answer") {
    forAll(genAcls, genRequest, Gen.oneOf(true, false)) {
      (acls, request, allowIfNoAcl) =>
        assertEquals(
          new AclAuthorizer(
            acls,
            AuthorizerOptions(allowIfNoAcl = allowIfNoAcl)
          )
            .allows(request),
          RealAuthorizer.allows(acls, request, allowIfNoAcl)
        )
    }
  }

/** Asks the class that a Kafka 4.4 broker uses. */
private object RealAuthorizer:
  def allows(
      acls: Seq[Acl],
      request: AccessRequest,
      allowIfNoAcl: Boolean
  ): Boolean =
    val authorizer = new StandardAuthorizer()
    authorizer.withPluginMetrics(
      new PluginMetricsImpl(new Metrics(), util.Map.of())
    )
    authorizer.configure(
      util.Map.of("allow.everyone.if.no.acl.found", allowIfNoAcl.toString)
    )
    for acl <- acls.distinct do
      authorizer.addAcl(Uuid.randomUuid(), standard(acl))
    authorizer.completeInitialLoad()
    val pattern = new resource.ResourcePattern(
      resourceType(request.resourceType),
      request.name,
      resource.PatternType.LITERAL
    )
    val action =
      new Action(operation(request.operation), pattern, 1, false, false)
    authorizer
      .authorize(context(request), util.List.of(action))
      .get(0) == AuthorizationResult.ALLOWED

  private def standard(acl: Acl) = new StandardAcl(
    resourceType(acl.resourceType),
    acl.name,
    acl.pattern match
      case PatternType.Literal  => resource.PatternType.LITERAL
      case PatternType.Prefixed => resource.PatternType.PREFIXED
    ,
    acl.principal,
    acl.host,
    operation(acl.operation),
    acl.permission match
      case Permission.Allow => AclPermissionType.ALLOW
      case Permission.Deny  => AclPermissionType.DENY
  )

  private def resourceType(value: ResourceType): resource.ResourceType =
    resource.ResourceType.fromString(value.toString)

  private def operation(value: Operation): AclOperation = value match
    case Operation.DescribeConfigs => AclOperation.DESCRIBE_CONFIGS
    case Operation.AlterConfigs    => AclOperation.ALTER_CONFIGS
    case other                     => AclOperation.fromString(other.toString)

  private def context(request: AccessRequest) =
    new AuthorizableRequestContext:
      def listenerName = "USERS"
      def securityProtocol = SecurityProtocol.SASL_SSL
      def principal = new KafkaPrincipal(
        KafkaPrincipal.USER_TYPE,
        request.principal.stripPrefix("User:")
      )
      def clientAddress = InetAddress.getByName(request.host)
      def requestType: Int = ApiKeys.METADATA.id
      def requestVersion = 0
      def clientId = "test"
      def correlationId = 0
