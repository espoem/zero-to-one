"""Tests for groups that are calculated on several shards."""

from hypothesis import given
from hypothesis import strategies as st

from lib.partial_group import group_part, merge_groups


def test_the_average_of_averages_is_wrong_the_merged_sum_and_count_are_right() -> None:
    parts = [group_part([("Brno", 10)] * 3), group_part([("Brno", 50)])]
    assert sum(part["Brno"].average for part in parts) / 2 == 30
    assert merge_groups(parts)["Brno"].average == 20


def test_a_group_that_exists_on_one_shard_only_is_kept() -> None:
    assert list(merge_groups([group_part([("Brno", 1)]), group_part([("Praha", 2)])])) == [
        "Brno",
        "Praha",
    ]


ROWS = st.lists(st.tuples(st.sampled_from("abc"), st.integers(-100, 100)))


@given(st.lists(ROWS, max_size=5))
def test_any_split_into_shards_gives_the_result_of_one_server(
    shards: list[list[tuple[str, int]]],
) -> None:
    together = [row for rows in shards for row in rows]
    assert merge_groups(map(group_part, shards)) == group_part(together)
