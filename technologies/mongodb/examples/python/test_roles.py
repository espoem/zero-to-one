"""Tests for rights through roles."""

from lib.roles import Privilege, Role, allowed

ROLES = {
    "orderReader": Role([Privilege("shop", "orders", frozenset({"find"}))]),
    "orderWriter": Role([Privilege("shop", "orders", frozenset({"insert"}))], ["orderReader"]),
    "readAll": Role([Privilege("", "", frozenset({"find"}))]),
    "circle": Role([], ["circle", "orderReader"]),
}


def test_without_a_role_nothing_is_allowed() -> None:
    assert not allowed(ROLES, [], "find", "shop", "orders")


def test_a_role_allows_only_its_actions_in_its_place() -> None:
    assert allowed(ROLES, ["orderReader"], "find", "shop", "orders")
    assert not allowed(ROLES, ["orderReader"], "remove", "shop", "orders")
    assert not allowed(ROLES, ["orderReader"], "find", "shop", "users")


def test_a_role_has_the_rights_of_the_roles_that_it_inherits() -> None:
    assert allowed(ROLES, ["orderWriter"], "find", "shop", "orders")
    assert allowed(ROLES, ["circle"], "find", "shop", "orders")


def test_a_narrow_role_does_not_limit_a_wide_one() -> None:
    assert allowed(ROLES, ["orderReader", "readAll"], "find", "shop", "users")
