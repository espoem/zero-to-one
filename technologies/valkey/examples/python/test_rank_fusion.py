from lib.rank_fusion import fuse


def test_a_document_in_both_lists_beats_the_winner_of_one_list() -> None:
    first, second, *_ = fuse([["a", "both", "c"], ["x", "both", "z"]])
    assert first == ("both", 2 / 62)
    assert second == ("a", 1 / 61)


def test_fusion_depends_on_the_ranks_only_and_on_the_window() -> None:
    assert fuse([["a", "b"]], constant=0) == [("a", 1.0), ("b", 0.5)]
    words = [f"w-{i}" for i in range(30)]
    assert dict(fuse([words, ["w-25"]], window=20))["w-25"] == 1 / 61
