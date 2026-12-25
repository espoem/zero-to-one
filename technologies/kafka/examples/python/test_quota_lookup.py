from lib.quota_lookup import MISSING, Missing, QuotaRule, quota_for


def test_the_most_exact_quota_wins_and_a_user_beats_a_client_id() -> None:
    rules = [
        QuotaRule(client_id="report", bytes_per_second=1),
        QuotaRule(user=None, bytes_per_second=2),
        QuotaRule(user="anna", bytes_per_second=3),
        QuotaRule(user="anna", client_id=None, bytes_per_second=4),
    ]
    anna_rule = quota_for(rules, "anna", "report")
    assert anna_rule is not None
    assert anna_rule.bytes_per_second == 4
    boris_rule = quota_for(rules, "boris", "report")
    assert boris_rule is not None
    assert boris_rule.bytes_per_second == 2
    client_rule = quota_for(rules[:1], "boris", "report")
    assert client_rule is not None
    assert client_rule.bytes_per_second == 1
    assert quota_for([], "boris", "report") is None, "no rule means no limit"


def test_each_of_the_eight_levels_wins_over_all_levels_below_it() -> None:
    levels: list[tuple[str | None | Missing, str | None | Missing]] = [
        ("anna", "report"),
        ("anna", None),
        ("anna", MISSING),
        (None, "report"),
        (None, None),
        (None, MISSING),
        (MISSING, "report"),
        (MISSING, None),
    ]
    rules = [
        QuotaRule(bytes_per_second=rank, user=user, client_id=client_id)
        for rank, (user, client_id) in enumerate(levels)
    ]
    for first in range(len(rules)):
        found = quota_for(rules[first:][::-1], "anna", "report")
        assert found is not None and found.bytes_per_second == first
