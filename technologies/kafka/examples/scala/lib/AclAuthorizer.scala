package kafkatrack

import java.net.InetAddress

enum Permission:
  case Allow, Deny

enum Operation:
  case All, Read, Write, Create, Delete, Alter, Describe, DescribeConfigs,
    AlterConfigs

enum ResourceType:
  case Topic, Group, Cluster, TransactionalId

enum PatternType:
  case Literal, Prefixed

final case class Acl(
    permission: Permission,
    // `User:*` means everyone.
    principal: String,
    // An IP address, a range such as `10.1.0.0/16`, or `*`.
    host: String,
    operation: Operation,
    resourceType: ResourceType,
    pattern: PatternType,
    // The literal name `*` means every resource of the type.
    name: String
)

final case class AccessRequest(
    principal: String,
    host: String,
    operation: Operation,
    resourceType: ResourceType,
    name: String
)

final case class AuthorizerOptions(
    superUsers: Seq[String] = Seq.empty,
    // The broker setting `allow.everyone.if.no.acl.found`.
    allowIfNoAcl: Boolean = false
)

/** An Allow for one of these operations also allows the operation in the key.
  */
private val impliedBy: Map[Operation, Set[Operation]] = Map(
  Operation.Describe -> Set(
    Operation.Read,
    Operation.Write,
    Operation.Delete,
    Operation.Alter
  ),
  Operation.DescribeConfigs -> Set(Operation.AlterConfigs)
)

/** Decides like the StandardAuthorizer of Kafka. */
class AclAuthorizer(
    acls: Seq[Acl],
    options: AuthorizerOptions = AuthorizerOptions()
):
  private val byPattern: Map[(ResourceType, PatternType, String), Seq[Acl]] =
    acls.groupBy(acl => (acl.resourceType, acl.pattern, acl.name))

  def allows(request: AccessRequest): Boolean =
    if options.superUsers.contains(request.principal) then true
    else
      val found = aclsFor(request)
      if found.isEmpty then options.allowIfNoAcl
      else
        val matching = found.filter(acl => ruleApplies(acl, request))
        matching.forall(_.permission == Permission.Allow) &&
        matching.exists(_.permission == Permission.Allow)

  /** All rules whose pattern covers the resource, whoever they are for. */
  private def aclsFor(request: AccessRequest): Seq[Acl] =
    val literals =
      if request.name == "*" then
        Vector((request.resourceType, PatternType.Literal, "*"))
      else
        Vector(
          (request.resourceType, PatternType.Literal, "*"),
          (request.resourceType, PatternType.Literal, request.name)
        )
    val prefixes = (1 to request.name.length).map { length =>
      (
        request.resourceType,
        PatternType.Prefixed,
        request.name.substring(0, length)
      )
    }
    (literals ++ prefixes).flatMap(key => byPattern.getOrElse(key, Seq.empty))

private def ruleApplies(acl: Acl, request: AccessRequest): Boolean =
  (acl.principal == request.principal || acl.principal == "User:*") &&
    hostMatches(acl.host, request.host) &&
    operationMatches(acl, request.operation)

private def hostMatches(rule: String, host: String): Boolean =
  if rule == "*" || rule == host then true
  else
    rule.split("/", -1) match
      case Array(network, prefixText) =>
        val prefixOpt = prefixText.toIntOption
        (parseLiteralIp(network), parseLiteralIp(host), prefixOpt) match
          case (Some(netBytes), Some(hostBytes), Some(prefix))
              if netBytes.length == hostBytes.length =>
            inSubnet(netBytes, hostBytes, prefix)
          case _ => false
      case _ => false

private def parseLiteralIp(text: String): Option[Array[Byte]] =
  if isIpLiteral(text) then
    try Some(InetAddress.getByName(text).getAddress)
    catch case _: java.net.UnknownHostException => None
  else None

private def isIpLiteral(text: String): Boolean =
  if text.contains(':') then
    text.forall(c =>
      (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') ||
        (c >= 'A' && c <= 'F') || c == ':' || c == '.'
    )
  else
    val parts = text.split("\\.", -1)
    parts.length == 4 && parts.forall { p =>
      p.nonEmpty && p.length <= 3 && p.forall(c => c >= '0' && c <= '9') &&
      p.toInt <= 255
    }

private def inSubnet(
    network: Array[Byte],
    host: Array[Byte],
    prefix: Int
): Boolean =
  val maxBits = network.length * 8
  if prefix < 0 || prefix > maxBits then false
  else
    val fullBytes = prefix / 8
    val remainingBits = prefix % 8
    val fullMatch = (0 until fullBytes).forall(i => network(i) == host(i))
    if !fullMatch || remainingBits == 0 then fullMatch
    else
      val mask = (0xff << (8 - remainingBits)) & 0xff
      (network(fullBytes) & mask) == (host(fullBytes) & mask)

private def operationMatches(acl: Acl, requested: Operation): Boolean =
  if acl.operation == Operation.All || acl.operation == requested then true
  else
    acl.permission == Permission.Allow &&
    impliedBy.getOrElse(requested, Set.empty).contains(acl.operation)
