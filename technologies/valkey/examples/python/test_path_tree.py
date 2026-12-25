from hypothesis import given
from hypothesis import strategies as st

from lib.path_tree import Match, PathTree

path_strategy = st.text(alphabet=st.sampled_from(["a", "b", "/"]), max_size=6)


def test_a_prefix_is_compared_by_bytes_not_by_path_segments() -> None:
    routes: PathTree[str] = PathTree()
    routes.set("app", "main")
    routes.set("app/api", "api")
    assert routes.longest_prefix("app/api/v1") == Match("app/api", "api")
    assert routes.longest_prefix("apple") == Match("app", "main")
    assert routes.longest_prefix("ap") is None


@given(st.lists(path_strategy), path_strategy)
def test_the_tree_finds_the_same_prefixes_as_a_search_through_all_paths(
    paths: list[str], query: str
) -> None:
    tree: PathTree[int] = PathTree()
    for index, each in enumerate(paths):
        tree.set(each, index)
    expected = sorted({each for each in paths if query.startswith(each)}, key=len, reverse=True)
    assert [match.path for match in tree.prefixes(query)] == expected
