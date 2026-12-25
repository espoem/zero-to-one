import re

from hypothesis import given
from hypothesis import strategies as st

from lib.access_rules import CommandInfo, Permissions, is_allowed, matches

GET = CommandInfo(("read", "string", "fast"), "R")
SET = CommandInfo(("write", "string", "slow"), "W")
KEYS = CommandInfo(("read", "keyspace", "slow", "dangerous"), "R")


def test_the_last_matching_rule_decides_about_a_command() -> None:
    def allowed(rules: str) -> bool:
        return Permissions(rules).allows("keys", KEYS, [])

    assert allowed("+@read")
    assert not allowed("+@read -@dangerous")
    assert allowed("+@read -@dangerous +keys")
    assert allowed("-@dangerous +@read"), "the order matters"
    assert not allowed(""), "a new user may do nothing"


def test_rules_of_two_roles_do_not_add_up_for_one_command() -> None:
    both = [Permissions("~shop:* +@read"), Permissions("~cart:* +@write")]
    assert is_allowed(both, "get", GET, ["shop:1"])
    assert is_allowed(both, "set", SET, ["cart:1"])
    assert not is_allowed(both, "set", SET, ["shop:1"])


def test_a_rule_can_allow_only_reading_of_a_key() -> None:
    user = [Permissions("%R~price:* ~cart:* +@all")]
    assert is_allowed(user, "get", GET, ["price:1"])
    assert not is_allowed(user, "set", SET, ["price:1"])
    assert is_allowed(user, "set", SET, ["cart:1"])
    assert not is_allowed(user, "mget", GET, ["cart:1", "secret"]), "every key counts"


RULES = ["~a*", "~b?", "%R~*", "+@read", "-@slow", "+set", "-get", "+@all"]
permissions = st.lists(st.sampled_from(RULES)).map(lambda rules: Permissions(" ".join(rules)))


@given(st.lists(permissions), permissions)
def test_one_more_role_never_takes_a_permission_away(
    sets: list[Permissions], extra: Permissions
) -> None:
    for name, info in (("get", GET), ("set", SET), ("keys", KEYS)):
        for key in ("a", "b1", "c"):
            if is_allowed(sets, name, info, [key]):
                assert is_allowed([*sets, extra], name, info, [key])


@given(st.text("ab:*?", max_size=8), st.text("ab:", max_size=8))
def test_the_matcher_agrees_with_a_regular_expression(pattern: str, text: str) -> None:
    expected = re.fullmatch(pattern.replace("*", ".*").replace("?", "."), text)
    assert matches(pattern, text) == (expected is not None)
