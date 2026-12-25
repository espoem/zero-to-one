from dataclasses import replace

from hypothesis import given
from hypothesis import strategies as st

from lib.acl_authorizer import (
    AccessRequest,
    Acl,
    AclAuthorizer,
    Operation,
    PatternType,
    Permission,
    RequestOperation,
    ResourceType,
)


def _acl(
    *,
    permission: Permission = "Allow",
    principal: str = "User:anna",
    host: str = "*",
    operation: Operation = "Read",
    resource_type: ResourceType = "Topic",
    pattern: PatternType = "Literal",
    name: str = "orders",
) -> Acl:
    return Acl(
        permission=permission,
        principal=principal,
        host=host,
        operation=operation,
        resource_type=resource_type,
        pattern=pattern,
        name=name,
    )


def _read(
    *,
    principal: str = "User:anna",
    host: str = "10.1.2.3",
    operation: RequestOperation = "Read",
    resource_type: ResourceType = "Topic",
    name: str = "orders",
) -> AccessRequest:
    return AccessRequest(
        principal=principal,
        host=host,
        operation=operation,
        resource_type=resource_type,
        name=name,
    )


def test_nothing_is_allowed_without_a_rule_except_for_super_users() -> None:
    assert AclAuthorizer([]).allows(_read()) is False
    assert AclAuthorizer([], super_users=["User:anna"]).allows(_read()) is True


def test_one_deny_wins_over_every_allow() -> None:
    authorizer = AclAuthorizer(
        [
            _acl(principal="User:*", pattern="Prefixed", name="orders"),
            _acl(permission="Deny", name="orders-secret"),
            _acl(name="orders-secret"),
        ]
    )
    assert authorizer.allows(_read(name="orders-eu")) is True
    assert authorizer.allows(_read(name="orders-secret")) is False
    assert authorizer.allows(_read(name="orders-secret", principal="User:boris")) is True


def test_a_prefix_also_covers_names_that_nobody_thought_of() -> None:
    authorizer = AclAuthorizer([_acl(pattern="Prefixed", name="order")])
    assert authorizer.allows(_read(name="orders")) is True
    assert authorizer.allows(_read(name="order-salaries")) is True


def test_an_allow_for_read_includes_describe_a_deny_for_read_does_not() -> None:
    describe = _read(operation="Describe")
    assert AclAuthorizer([_acl()]).allows(describe) is True
    denied = AclAuthorizer(
        [
            _acl(permission="Deny"),
            _acl(principal="User:*", operation="Describe"),
        ]
    )
    assert denied.allows(_read()) is False
    assert denied.allows(describe) is True, "the topic is still visible"


def test_the_first_rule_for_a_topic_locks_out_everyone_else() -> None:
    before = AclAuthorizer([], allow_if_no_acl=True)
    assert before.allows(_read(principal="User:boris")) is True
    after = AclAuthorizer([_acl()], allow_if_no_acl=True)
    assert after.allows(_read()) is True
    assert after.allows(_read(principal="User:boris")) is False


def test_the_name_star_covers_every_topic_and_a_prefix_may_be_the_whole_name() -> None:
    assert AclAuthorizer([_acl(name="*")]).allows(_read())
    assert AclAuthorizer([_acl(pattern="Prefixed", name="orders")]).allows(_read())


def test_delete_and_alter_include_describe_alter_configs_includes_describe_configs() -> None:
    def allows(operation: Operation, requested: RequestOperation) -> bool:
        return AclAuthorizer([_acl(operation=operation)]).allows(_read(operation=requested))

    implying: tuple[Operation, ...] = ("Read", "Write", "Delete", "Alter")
    for operation in implying:
        assert allows(operation, "Describe"), operation
    assert allows("AlterConfigs", "DescribeConfigs")


def test_a_host_rule_can_name_an_address_or_a_range() -> None:
    authorizer = AclAuthorizer(
        [
            _acl(host="10.1.0.0/16"),
            _acl(host="2001:db8::/32"),
        ]
    )
    assert authorizer.allows(_read(host="10.1.255.9")) is True
    assert authorizer.allows(_read(host="10.2.0.1")) is False
    assert authorizer.allows(_read(host="2001:db8::7")) is True


_NAMES = ("a", "ab", "abc", "b", "*")
_PRINCIPALS = ("User:anna", "User:boris")
_HOSTS = ("10.1.2.3", "10.2.0.1")
_PERMISSIONS: tuple[Permission, ...] = ("Allow", "Deny")
_ACL_OPERATIONS: tuple[Operation, ...] = ("All", "Read", "Write", "Describe", "AlterConfigs")
_REQUEST_OPERATIONS: tuple[RequestOperation, ...] = (
    "Read",
    "Write",
    "Describe",
    "DescribeConfigs",
)
_RESOURCE_TYPES: tuple[ResourceType, ...] = ("Topic", "Group")
_PATTERNS: tuple[PatternType, ...] = ("Literal", "Prefixed")

_any_acl = st.builds(
    Acl,
    permission=st.sampled_from(_PERMISSIONS),
    principal=st.one_of(st.sampled_from(_PRINCIPALS), st.just("User:*")),
    host=st.one_of(st.sampled_from(_HOSTS), st.sampled_from(("*", "10.1.0.0/16"))),
    operation=st.sampled_from(_ACL_OPERATIONS),
    resource_type=st.sampled_from(_RESOURCE_TYPES),
    pattern=st.sampled_from(_PATTERNS),
    name=st.sampled_from(_NAMES),
)
_any_request = st.builds(
    AccessRequest,
    principal=st.sampled_from(_PRINCIPALS),
    host=st.sampled_from(_HOSTS),
    operation=st.sampled_from(_REQUEST_OPERATIONS),
    resource_type=st.sampled_from(_RESOURCE_TYPES),
    name=st.sampled_from(("a", "ab", "abc", "b")),
)


@given(st.lists(_any_acl, max_size=6), _any_request)
def test_the_index_gives_the_same_answer_as_asking_each_rule_alone(
    acls: list[Acl],
    request: AccessRequest,
) -> None:
    # A rule alone answers "allowed" or not. A Deny is recognised by asking its Allow twin.
    def applies(rule: Acl) -> bool:
        if rule.permission == "Allow":
            return AclAuthorizer([rule]).allows(request)
        same_operation = rule.operation in ("All", request.operation)
        return same_operation and AclAuthorizer([replace(rule, permission="Allow")]).allows(request)

    applied = [rule for rule in acls if applies(rule)]
    expected = any(rule.permission == "Allow" for rule in applied) and not any(
        rule.permission == "Deny" for rule in applied
    )
    assert AclAuthorizer(acls).allows(request) is expected
