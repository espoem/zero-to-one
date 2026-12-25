from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from ipaddress import ip_address, ip_network
from typing import Literal

type Operation = Literal[
    "All",
    "Read",
    "Write",
    "Create",
    "Delete",
    "Alter",
    "Describe",
    "DescribeConfigs",
    "AlterConfigs",
]
type RequestOperation = Literal[
    "Read",
    "Write",
    "Create",
    "Delete",
    "Alter",
    "Describe",
    "DescribeConfigs",
    "AlterConfigs",
]
type ResourceType = Literal["Topic", "Group", "Cluster", "TransactionalId"]
type Permission = Literal["Allow", "Deny"]
type PatternType = Literal["Literal", "Prefixed"]


@dataclass(frozen=True, slots=True)
class Acl:
    permission: Permission
    # `User:*` means everyone.
    principal: str
    # An IP address, a range such as `10.1.0.0/16`, or `*`.
    host: str
    operation: Operation
    resource_type: ResourceType
    pattern: PatternType
    # The literal name `*` means every resource of the type.
    name: str


@dataclass(frozen=True, slots=True)
class AccessRequest:
    principal: str
    host: str
    operation: RequestOperation
    resource_type: ResourceType
    name: str


# An Allow for one of these operations also allows the operation in the key.
_IMPLIED_BY: dict[Operation, tuple[Operation, ...]] = {
    "Describe": ("Read", "Write", "Delete", "Alter"),
    "DescribeConfigs": ("AlterConfigs",),
}


class AclAuthorizer:
    """Decides like the StandardAuthorizer of Kafka."""

    def __init__(
        self,
        acls: Sequence[Acl],
        *,
        super_users: Sequence[str] = (),
        allow_if_no_acl: bool = False,
    ) -> None:
        by_pattern: defaultdict[tuple[ResourceType, PatternType, str], list[Acl]] = defaultdict(
            list
        )
        for acl in acls:
            by_pattern[(acl.resource_type, acl.pattern, acl.name)].append(acl)
        self._by_pattern: dict[tuple[ResourceType, PatternType, str], tuple[Acl, ...]] = {
            key: tuple(rules) for key, rules in by_pattern.items()
        }
        self._super_users = tuple(super_users)
        self._allow_if_no_acl = allow_if_no_acl

    def allows(self, request: AccessRequest) -> bool:
        if request.principal in self._super_users:
            return True
        found = self._acls_for(request)
        if not found:
            return self._allow_if_no_acl
        matching = [acl for acl in found if _matches(acl, request)]
        return all(acl.permission == "Allow" for acl in matching) and any(
            acl.permission == "Allow" for acl in matching
        )

    def _acls_for(self, request: AccessRequest) -> list[Acl]:
        """All rules whose pattern covers the resource, whoever they are for."""
        resource_type = request.resource_type
        name = request.name
        keys: list[tuple[ResourceType, PatternType, str]] = [(resource_type, "Literal", "*")]
        if name != "*":
            keys.append((resource_type, "Literal", name))
        for length in range(1, len(name) + 1):
            keys.append((resource_type, "Prefixed", name[:length]))
        found: list[Acl] = []
        for key in keys:
            found.extend(self._by_pattern.get(key, ()))
        return found


def _matches(acl: Acl, request: AccessRequest) -> bool:
    return (
        (acl.principal == request.principal or acl.principal == "User:*")
        and _host_matches(acl.host, request.host)
        and _operation_matches(acl, request.operation)
    )


def _host_matches(rule: str, host: str) -> bool:
    if rule in ("*", host):
        return True
    if "/" not in rule:
        return False
    try:
        address = ip_address(host)
        network = ip_network(rule, strict=False)
    except ValueError:
        return False
    return address.version == network.version and address in network


def _operation_matches(acl: Acl, requested: Operation) -> bool:
    if acl.operation in ("All", requested):
        return True
    return acl.permission == "Allow" and acl.operation in _IMPLIED_BY.get(requested, ())
