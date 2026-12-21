"""Tests for Module 12 Python equivalents."""

from hypothesis import given, settings
from hypothesis import strategies as st

from lib.string_pattern_matching import (
    compute_lps,
    compute_z_array,
    kmp_search,
    longest_palindrome_manacher,
    z_search,
)


def test_kmp_search_deterministic() -> None:
    assert kmp_search("ABABDABACDABABCABAB", "ABABCABAB") == [10]
    assert kmp_search("AAAAABAAABA", "AAAA") == [0, 1]
    assert kmp_search("aaaa", "aa") == [0, 1, 2]
    assert kmp_search("abc", "") == []
    assert kmp_search("", "abc") == []
    assert kmp_search("abc", "abcd") == []
    assert kmp_search("αβαβα", "βα") == [1, 3]
    assert compute_lps("ABABCABAB") == [0, 0, 1, 2, 0, 1, 2, 3, 4]


def test_z_search_and_z_array_deterministic() -> None:
    assert z_search("GEEKS FOR GEEKS", "GEEKS") == [0, 10]
    assert z_search("", "a") == []
    assert z_search("abc", "") == []
    assert z_search("x$a$a", "$a") == [1, 3]
    assert compute_z_array("aabxaab") == [0, 1, 0, 0, 3, 1, 0]
    assert compute_z_array("aaaa", 2) == [0, 2, 2, 1]


def test_longest_palindrome_manacher_deterministic() -> None:
    assert longest_palindrome_manacher("babad") == "bab"
    assert longest_palindrome_manacher("cbbd") == "bb"
    assert longest_palindrome_manacher("racecar") == "racecar"
    assert longest_palindrome_manacher("a") == "a"
    assert longest_palindrome_manacher("") == ""
    assert longest_palindrome_manacher("a#a") == "a#a"


def _naive_search(text: str, pattern: str) -> list[int]:
    if not pattern:
        return []
    matches: list[int] = []
    for i in range(len(text) - len(pattern) + 1):
        if text[i : i + len(pattern)] == pattern:
            matches.append(i)
    return matches


@given(
    st.text(alphabet="ab$#", max_size=30),
    st.text(alphabet="ab$#", max_size=5),
)
@settings(max_examples=100, derandomize=True)
def test_kmp_and_z_match_naive_oracle_property(text: str, pattern: str) -> None:
    expected = _naive_search(text, pattern)
    assert kmp_search(text, pattern) == expected
    assert z_search(text, pattern) == expected


def _brute_longest_palindrome_length(s: str) -> int:
    best = 0
    for i in range(len(s)):
        for j in range(i + 1, len(s) + 1):
            if j - i > best and s[i:j] == s[i:j][::-1]:
                best = j - i
    return best


@given(st.text(alphabet="abc", max_size=12))
@settings(max_examples=100, derandomize=True)
def test_longest_palindrome_matches_brute_force_property(s: str) -> None:
    result = longest_palindrome_manacher(s)
    assert result in s
    assert result == result[::-1]
    assert len(result) == _brute_longest_palindrome_length(s)
