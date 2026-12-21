"""Module 12: string pattern matching Python equivalents.

Mirrors ``kmpSearch``, ``zSearch``, and ``longestPalindromeManacher`` (plus
their LPS and Z-array helpers) from
``examples/lib/string-pattern-matching.ts``.
"""


def compute_lps(pattern: str) -> list[int]:
    """Compute the longest proper prefix that is also a suffix for each index."""
    m = len(pattern)
    lps = [0] * m
    length = 0
    i = 1

    while i < m:
        if pattern[i] == pattern[length]:
            length += 1
            lps[i] = length
            i += 1
        elif length != 0:
            length = lps[length - 1]
        else:
            lps[i] = 0
            i += 1
    return lps


def kmp_search(text: str, pattern: str) -> list[int]:
    """Return all 0-indexed start offsets where pattern occurs in text."""
    if not pattern:
        return []
    n = len(text)
    m = len(pattern)
    lps = compute_lps(pattern)
    matches: list[int] = []

    i = 0
    j = 0
    while i < n:
        if text[i] == pattern[j]:
            i += 1
            j += 1

        if j == m:
            matches.append(i - j)
            j = lps[j - 1]
        elif i < n and text[i] != pattern[j]:
            if j != 0:
                j = lps[j - 1]
            else:
                i += 1
    return matches


def compute_z_array(s: str, max_match: int | None = None) -> list[int]:
    """Compute the Z-array, capping each extension at ``max_match``."""
    n = len(s)
    limit = n if max_match is None else max_match
    z = [0] * n
    left = 0
    right = 0

    for i in range(1, n):
        if i <= right:
            z[i] = min(right - i + 1, z[i - left])
        while i + z[i] < n and z[i] < limit and s[z[i]] == s[i + z[i]]:
            z[i] += 1
        if i + z[i] - 1 > right:
            left = i
            right = i + z[i] - 1
    return z


def z_search(text: str, pattern: str) -> list[int]:
    """Return all pattern occurrences via the Z-algorithm on pattern + '$' + text."""
    if not pattern or not text:
        return []
    concat = pattern + "$" + text
    m = len(pattern)
    z = compute_z_array(concat, m)
    matches: list[int] = []
    for i in range(m + 1, len(concat)):
        if z[i] == m:
            matches.append(i - m - 1)
    return matches


def longest_palindrome_manacher(s: str) -> str:
    """Return the longest palindromic substring (Manacher's O(n) algorithm)."""
    if len(s) <= 1:
        return s

    t = "^#" + "#".join(s) + "#$"
    n = len(t)
    p = [0] * n
    center = 0
    right = 0

    max_len = 0
    center_index = 0

    for i in range(1, n - 1):
        i_mirror = 2 * center - i
        if right > i:
            p[i] = min(right - i, p[i_mirror])
        else:
            p[i] = 0

        # Explicit bounds mirror JavaScript's out-of-range undefined stops.
        while i - 1 - p[i] >= 0 and i + 1 + p[i] < n and t[i + 1 + p[i]] == t[i - 1 - p[i]]:
            p[i] += 1

        if i + p[i] > right:
            center = i
            right = i + p[i]

        if p[i] > max_len:
            max_len = p[i]
            center_index = i

    start = (center_index - max_len) // 2
    return s[start : start + max_len]
