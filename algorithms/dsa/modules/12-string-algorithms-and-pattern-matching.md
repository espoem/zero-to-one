# Module 12 — String Algorithms and Pattern Matching

String processing is central to compilers, search engines, bioinformatics, and distributed systems. Naive string algorithms frequently degrade to quadratic $O(n \cdot m)$ worst-case running times. This module establishes the formal theory and linear-time mechanics of exact single-pattern matching (Knuth-Morris-Pratt and the Z-Algorithm), multi-pattern matching (Aho-Corasick), compressed indexing (Suffix Arrays and LCP), and Manacher's linear palindrome algorithm.

---

## 1. String Fundamentals and Encodings

Formally, a string $S$ of length $n$ is an ordered sequence over a finite alphabet $\Sigma$: $S = s_0 s_1 \dots s_{n-1}$, where $s_i \in \Sigma$.

- **Prefix**: $S[0 \dots k]$ where $0 \le k < n$. A _proper prefix_ requires $k < n - 1$.
- **Suffix**: $S[k \dots n-1]$ where $0 \le k < n$. A _proper suffix_ requires $k > 0$.
- **Subsegment / Substring**: $S[i \dots j]$ where $0 \le i \le j < n$.

### Runtime Gotcha: Unicode and JavaScript Strings

In JavaScript/V8:

- Standard `.length` and index access (`s[i]`, `s.charCodeAt(i)`) operate on **UTF-16 code units** (16-bit blocks), not Unicode code points.
- Characters outside the Basic Multilingual Plane (BMP, code points $> \text{0xFFFF}$ such as emojis or historical scripts) consume two UTF-16 code units (surrogate pairs).
- Iterating with `for (const char of s)` or `Array.from(s)` correctly segments Unicode code points.

---

## 2. Knuth-Morris-Pratt (KMP) Algorithm

Given text $T$ of length $n$ and pattern $P$ of length $m$, KMP finds all occurrences of $P$ in $T$ in strictly linear $O(n + m)$ time.

```mermaid
flowchart TD
    subgraph KMP_Workflow["KMP Execution Pipeline"]
        direction TD
        Input["Text T (len n) & Pattern P (len m)"] --> Pre["1. Precompute LPS / pi Table on Pattern P in O(m)"]
        Pre --> Match["2. Scan Text T sequentially using LPS transitions in O(n)"]
        Match --> Found["Matches reported without ever decrementing the text index!"]
    end
```

### The $\pi$ (LPS) Array

The array $\pi[i]$ (or `lps[i]`) stores the length of the longest proper prefix of $P[0 \dots i]$ that is also a suffix of $P[0 \dots i]$. $$\pi[i] = \max \{ k : 0 \le k < i \land P[0 \dots k-1] = P[i-k+1 \dots i] \}$$

```typescript
export function computeLPS(pattern: string): number[] {
  const m = pattern.length;
  const lps = new Array<number>(m).fill(0);
  let len = 0; // length of previous longest prefix suffix
  let i = 1;

  while (i < m) {
    if (pattern[i] === pattern[len]) {
      len++;
      lps[i] = len;
      i++;
    } else {
      if (len !== 0) {
        // Fall back to the previous known prefix suffix
        len = lps[len - 1]!;
      } else {
        lps[i] = 0;
        i++;
      }
    }
  }
  return lps;
}
```

### Matching Mechanics & $O(n + m)$ Amortized Proof

During matching, if mismatch occurs after matching $j$ characters, the text pointer $i$ **never decrements**. Instead, the pattern pointer retreats to $j = \pi[j - 1]$.

- In each step of the outer loop, text pointer $i$ increments by 1.
- The pattern pointer $j$ either increments (at most $n$ times) or decrements along $\pi$ transitions.
- Since $j$ cannot decrement more times than it increments and $j \ge 0$, the total number of decrements is bounded by $n$.
- Total time is strictly $O(n + m)$ with $O(m)$ auxiliary space.

<!-- algorithm: KMP_SEARCH lib=../examples/lib/string-pattern-matching.ts#kmpSearch -->

```text
KMP_SEARCH(T, P)
1  n = length(T); m = length(P)
2  if m == 0  return []
3  lps = COMPUTE_LPS(P)
4  i = 0; j = 0; matches = []
5  while i < n
6      // invariant: P[0 : j-1] == T[i-j : i-1] and no alignment ending before i matches P
7      if T[i] == P[j]
8          i = i + 1; j = j + 1
9          if j == m
10             APPEND(matches, i - m)
11             j = lps[j - 1]
12     else if j > 0
13         j = lps[j - 1]
14     else
15         i = i + 1
16 return matches
```

**Complexity:** $\Theta(n + m)$ worst-case time and $\Theta(m)$ auxiliary space.

**Optimizations:** Resetting `j = lps[j - 1]` on full match finds overlapping occurrences without decrementing `i`; storing the strict mismatch-avoiding fallback (`next[j]`) skips chained redundant comparisons on repeating prefixes like `"AAAA"`, trading one extra preprocessing branch for fewer text comparisons.

**Implementation:** [`string-pattern-matching.ts`](../examples/lib/string-pattern-matching.ts) (`kmpSearch`). Python: [`kmp_search`](../examples/python/lib/string_pattern_matching.py); Scala: [`kmpSearch`](../examples/scala/lib/StringPatternMatching.scala).

![KMP Failure Table and Zero-Backtrack Scan](../assets/12-kmp-failure-table-animated.svg)

_Animated trace of KMP scanning $T = \text{"ABABCABABD"}$ with pattern $P = \text{"ABABD"}$: text pointer $i$ never backtracks while mismatches retreat pattern pointer $j = \pi[j - 1]$ using the precomputed LPS table._

---

## 3. The Z-Algorithm

The **Z-Algorithm** finds matches by computing the $Z$-array for the concatenated string $S = P + \text{\textdollar} + T$, where `$` is a delimiter character not present in $P$ or $T$.

```mermaid
flowchart LR
    direction LR
    Concat["S = P + '$' + T"] --> Calc["Compute Z[i] in O(|S|)"]
    Calc --> Scan["Find indices i where Z[i] == |P|"]
    Scan --> Matches["Occurrence at index: i - |P| - 1"]
```

### Definition of the $Z$-box

For string $S$ of length $N$: $Z[i]$ is the length of the longest common prefix (LCP) between $S$ and the suffix of $S$ starting at $i$: $$Z[i] = \max \{ k : S[0 \dots k-1] = S[i \dots i+k-1] \}$$

The algorithm maintains a **$Z$-box** $[L, R]$, which is the interval with maximal $R$ such that $S[L \dots R] = S[0 \dots R - L]$:

1. If $i > R$, compute $Z[i]$ naively by comparing characters starting from $S[0]$ and $S[i]$, then update $[L, R] = [i, i + Z[i] - 1]$.
2. If $i \le R$, let $k = i - L$.
   - If $Z[k] < R - i + 1$, then $Z[i] = Z[k]$ immediately!
   - If $Z[k] \ge R - i + 1$, characters beyond $R$ might still match. Extend naively starting from $R + 1$, then update $[L, R]$.

Both $L$ and $R$ move strictly to the right, guaranteeing $O(N)$ running time.

<!-- algorithm: Z_SEARCH lib=../examples/lib/string-pattern-matching.ts#zSearch -->

```text
Z_SEARCH(T, P)
1  if length(P) == 0  return []
2  S = P + sentinel + T
3  Z = [0]*length(S); L = 0; R = 0
4  for i = 1 to length(S) - 1
5      // invariant: [L, R] is the rightmost known Z-box with S[L : R] == S[0 : R-L]
6      if i <= R  Z[i] = min(R - i + 1, Z[i - L])
7      while i + Z[i] < length(S) and Z[i] < length(P) and S[Z[i]] == S[i + Z[i]]
8          Z[i] = Z[i] + 1
9      if i + Z[i] - 1 > R
10         L = i; R = i + Z[i] - 1
11 return [i - length(P) - 1 for i in [length(P)+1, length(S)) where Z[i] == length(P)]
```

**Complexity:** $\Theta(n + m)$ worst-case time and $\Theta(n + m)$ auxiliary space (for `S` and `Z`).

**Optimizations:** Reusing `min(R - i + 1, Z[i - L])` caps character comparisons inside known Z-boxes to $O(1)$, and terminating extension early once `Z[i] == length(P)` prevents scanning past the pattern length; unlike KMP, Z-search requires a sentinel character guaranteed absent from both `P` and `T` (and allocates $O(n + m)$ space unless streaming).

**Implementation:** [`string-pattern-matching.ts`](../examples/lib/string-pattern-matching.ts) (`zSearch`). Python: [`z_search`](../examples/python/lib/string_pattern_matching.py); Scala: [`zSearch`](../examples/scala/lib/StringPatternMatching.scala).

![Z-Algorithm Active Z-Box Window](../assets/12-z-algorithm-zbox-animated.svg)

_Animated Z-Algorithm on $S = P + \text{\textdollar} + T = \text{"ABA\$ABABABA"}$: tracks the active $[L, R]$ Z-box, copies mirrored $Z[i - L]$ values in $O(1)$ when bounded by $R$, extends beyond $R$ on potential suffixes, and flags exact occurrences where $Z[i] = |P|$._

---

## 4. Multi-Pattern Matching: The Aho-Corasick Automaton

When searching for a set of $k$ dictionary patterns $\{P_1, P_2, \dots, P_k\}$ inside text $T$, running KMP independently takes $O(k \cdot |T|)$. The **Aho-Corasick algorithm** solves this simultaneously in $O(|T| + \sum |P_i| + \text{matches})$.

```mermaid
flowchart TD
    subgraph AhoCorasick["Aho-Corasick Structure"]
        Trie["1. Keyword Trie of all dictionary patterns"]
        Fail["2. Failure Links (BFS fallback to longest proper suffix in trie)"]
        Dict["3. Output / Dictionary Links (Direct hops to matched words)"]
        Trie --> Fail
        Fail --> Dict
    end
```

### Construction

1. Build a Trie over all patterns.
2. Using **Breadth-First Search (BFS)**, construct **failure links** $\text{fail}(u)$ for every node:
   - For root children, $\text{fail}(u) = \text{root}$.
   - For child $v$ of node $u$ with character $c$: traverse $\text{fail}(u)$ until a node with transition $c$ is found; that target is $\text{fail}(v)$.
3. Construct **dictionary links** pointing directly to the nearest ancestor node representing a complete dictionary word.
4. Stream text characters one-by-one through the state machine. Every character processes in amortized $O(1)$ time!

![Aho-Corasick Multi-Pattern Automaton](../assets/12-aho-corasick-automaton-animated.svg)

_Animated Aho-Corasick automaton for $\{"he", "she", "his", "hers"\}$ scanning $T = \text{"ushers"}$ in a single $O(n + z)$ pass using solid trie goto edges, dashed BFS failure fallback links, and dictionary output links firing simultaneous hits._

---

## 5. Suffix Arrays and the LCP Array

A **Suffix Array** $SA$ of string $S$ is a sorted array of integers representing the starting indices of all suffixes of $S$ in lexicographical order.

```mermaid
flowchart LR
    direction LR
    Text["String: 'banana$'"] --> Suffixes["Suffixes at 0..6"]
    Suffixes --> Sort["Lexicographical Sort"]
    Sort --> SA["Suffix Array: [6, 5, 3, 1, 0, 4, 2]"]
    SA --> Kasai["Kasai's Algorithm in O(n)"]
    Kasai --> LCP["LCP Array: [0, 1, 3, 0, 0, 2]"]
```

### Kasai's Algorithm for $O(n)$ LCP Array

The Longest Common Prefix (LCP) array stores the length of the common prefix between adjacent suffixes in the sorted Suffix Array: $$\text{LCP}[i] = \text{lcp}(S[SA[i] \dots], \ S[SA[i+1] \dots])$$

**Kasai's Invariant**: If the suffix starting at index $i$ has LCP $h > 0$ with its predecessor in the Suffix Array, then the suffix starting at $i + 1$ has LCP at least $h - 1$ with its predecessor! Because $h$ decrements at most $n$ times and cannot exceed $n$, Kasai's algorithm constructs the full LCP array in strictly linear $O(n)$ time.

---

## 6. Manacher's Algorithm: Linear-Time Palindromic Substrings

Finding the longest palindromic substring naively takes $O(n^2)$. **Manacher's Algorithm** achieves strictly linear $O(n)$ time and $O(n)$ space.

```mermaid
flowchart TD
    Transform["1. Preprocess: Insert '#' between characters and '^', '$' boundaries\n'aba' -> '^#a#b#a#$'"]
    Transform --> Center["2. Maintain Center C and Right Boundary R of current maximal palindrome"]
    Center --> Mirror["3. For index i, look up mirror i' = 2*C - i"]
    Mirror --> Branch{"Is i within R?"}
    Branch -->|"Yes"| MinBound["P[i] = min(R - i, P[i'])"]
    Branch -->|"No"| ZeroBound["P[i] = 0"]
    MinBound --> Expand["Expand outwards while S[i - 1 - P[i]] == S[i + 1 + P[i]]"]
    ZeroBound --> Expand
    Expand --> Update["If i + P[i] > R: update C = i, R = i + P[i]"]
```

### Preprocessing Trick

To eliminate the distinction between odd-length (`"aba"`) and even-length (`"abba"`) palindromes:

- Pad every character boundary with `#`: `"aba"` $\to$ `"#a#b#a#"`.
- Prepend `^` and append `$` as sentinel bounds to avoid boundary condition checks.
- If $P[i]$ is the palindromic radius at index $i$ in the transformed string, $P[i]$ equals the **exact length** of the palindrome in the original string!

### Complexity Analysis

The inner `while` loop only increments characters that extend beyond the current right boundary $R$. Whenever a character is successfully matched, $R$ increases by at least 1. Since $R \le 2n + 2$, the total number of character comparisons is at most $2n + 2 = O(n)$.

<!-- algorithm: MANACHER_PALINDROME lib=../examples/lib/string-pattern-matching.ts#longestPalindromeManacher -->

```text
MANACHER_PALINDROME(s)
1  t = "^#" + join(s, "#") + "#$"
2  p = [0]*length(t); C = 0; R = 0
3  for i = 1 to length(t) - 2
4      // invariant: [2C - R, R] is the rightmost palindrome centered at C seen so far
5      mirror = 2 * C - i
6      if i < R  p[i] = min(R - i, p[mirror])
7      while t[i + 1 + p[i]] == t[i - 1 - p[i]]
8          p[i] = p[i] + 1
9      if i + p[i] > R
10         C = i; R = i + p[i]
11 center = argmax(p); radius = p[center]
12 start = floor((center - radius) / 2)
13 return s[start : start + radius - 1]
```

**Complexity:** $\Theta(n)$ worst-case time and $\Theta(n)$ auxiliary space.

**Optimizations:** Distinct sentinels `^` and `$` eliminate inner-loop bounds checks while `#` padding merges odd and even centers into one loop; operating on an implicit index map avoids allocating `t` if memory is tight at the cost of extra parity branches.

**Implementation:** [`string-pattern-matching.ts`](../examples/lib/string-pattern-matching.ts) (`longestPalindromeManacher`). Python: [`longest_palindrome_manacher`](../examples/python/lib/string_pattern_matching.py); Scala: [`longestPalindromeManacher`](../examples/scala/lib/StringPatternMatching.scala).

![Suffix Array Kasai LCP and Manacher Palindrome Mirror](../assets/12-suffix-array-kasai-manacher-animated.svg)

_Side-by-side linear string indexing animations: Suffix Array $SA = [6, 5, 3, 1, 0, 4, 2]$ on $\text{"banana\$"}$ with Kasai's $O(n)$ LCP decrement $h = \max(0, h - 1)$ (left), paired with Manacher's `#`-padded palindrome mirror $[C, R]$ expanding radius $P[i]$ (right)._

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Z-Algorithm sentinel collision corrupting matches across arbitrary user input**

- **Naive assumption / failure mode:** Concatenating `P + '$' + T` with a printable ASCII separator like `'$'` or `'#'` when searching free-form text, logs, or source code.
- **Mechanism and observable signal:** If `'$'` appears inside `T` or `P`, a match can bridge across the separator boundary (or fail to halt at `length(P)`), causing false Z-values or missed matches in `zSearch`.
- **Production practice and trade-off:** Use an out-of-band sentinel (such as code unit `\0` only if validated absent, or integer-array representation with `-1` as sentinel) or prefer KMP/Aho-Corasick when inputs span the full Unicode alphabet, trading Z-algorithm's compact code for sentinel-free safety.

**Case 2: UTF-16 surrogate-pair splitting corrupting string indexing and palindromes**

- **Naive assumption / failure mode:** Running character-by-character KMP, Manacher, or reversal algorithms directly on JavaScript `s[i]` indices when inputs contain emojis or non-BMP scripts (`> U+FFFF`).
- **Mechanism and observable signal:** Non-BMP code points occupy two UTF-16 code units (high + low surrogate); Manacher splits surrogate pairs and returns unpaired lone surrogates (`\uD83D`), breaking JSON/UTF-8 encoders or reporting wrong substring lengths (`"😀".length === 2`).
- **Production practice and trade-off:** Convert inputs via `Array.from(s)` when code-point semantics matter (or `Intl.Segmenter` for grapheme clusters), trading $O(n)$ array allocation for correct Unicode boundaries; stay on UTF-16 units only for byte/code-unit protocols.

## Expert and Niche Boundary Cases

- **Overlapping pattern matches in repetitive text — Trigger:** Searching `"AAAA"` inside `"AAAAABAAABA"` with KMP and resetting `j = 0` instead of `j = lps[j - 1]` after finding index `0`. **Observable signal:** Resetting `j = 0` skips the overlapping occurrence at index `1`, returning `[0]` instead of `[0, 1]`. **Blast radius:** Missed overlapping signatures in log scanners, bioinformatics motifs, and lexical tokenizers. **Decision/containment rule:** Always fall back to `j = lps[j - 1]` on full match so the longest proper border stays aligned. Proof: [`../examples/string-pattern-matching.test.ts`](../examples/string-pattern-matching.test.ts) › `"Module 12: String Algorithms and Pattern Matching"` — asserts `kmpSearch('AAAAABAAABA', 'AAAA')` returns `[0, 1]` and matches `String.prototype.indexOf` across 100 random strings.
- **Kasai LCP adjacent-suffix indexing and boundary slot — Trigger:** Indexing `lcp[i]` between sorted suffix `sa[i]` and `sa[i - 1]` on `"banana"` (`sa = [5, 3, 1, 0, 4, 2]`) and forgetting to clamp `h = Math.max(0, h - 1)` when advancing in text order. **Observable signal:** Negative `h` causes out-of-bounds prefix checks or incorrect values instead of `[0, 1, 3, 0, 0, 2]` (`'a'/'ana' -> 1`, `'ana'/'anana' -> 3`, `'na'/'nana' -> 2`). **Blast radius:** Wrong distinct-substring counts or repeated-substring queries over large corpora. **Decision/containment rule:** Process suffixes in original text order, decrement `h` only if `h > 0`, and treat `lcp[0]` as undefined/sentinel `0`. Proof: [`../examples/string-pattern-matching.test.ts`](../examples/string-pattern-matching.test.ts) › `"Module 12: String Algorithms and Pattern Matching"` — asserts `lcp[1] === 1`, `lcp[2] === 3`, `lcp[3] === 0`, `lcp[4] === 0`, and `lcp[5] === 2` on `'banana'`.
- **Aho-Corasick quadratic output reporting on nested dictionary words — Trigger:** Walking `fail` pointers to emit every matching pattern at every text position when a dictionary contains nested suffixes like `{"a", "aa", "aaa", ..., "a^k"}`. **Observable signal:** Per-character emission walks $O(k)$ failure links even on positions with few hits unless compressed via dictionary/output links (`dict[u]`), degrading scan latency toward $O(n \cdot k)$. **Blast radius:** Event-loop stalls during WAF, DLP, or keyword-filter scanning with attacker-influenced pattern sets. **Decision/containment rule:** Precompute shortcut dictionary links pointing strictly to the nearest suffix node with `isEnd === true` so each step only visits actual matches ($O(n + \sum |P_i| + \text{matches})$). Proof: non-executable — Aho-Corasick is taught in §4 without a runtime implementation in the test suite; see [§4](#4-multi-pattern-matching-the-aho-corasick-automaton).

## Continuity

- **Previous module:** [Module 11: Greedy Algorithms and Exchange Arguments](11-greedy-algorithms-and-exchange-arguments.md) completes the classical design paradigms before specialized string indexing.
- **Next module:** [Module 13: Probabilistic Data Structures, Caches, and Randomized Algorithms](13-probabilistic-data-structures-and-randomized-algorithms.md) trades exact determinism for sub-linear streaming memory, $O(1)$ eviction caches, consistent hashing, and max-flow.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#mastery-ladder) places Module 12 at stop 12 of the ordered curriculum route (linear string matching, automata, suffix arrays, and palindromes).
- **Cross-track ownership:** [javascript · Module 13 §2: Regular-expression denial of service (ReDoS)](../../../languages/javascript/modules/13-correctness-security-pitfalls.md#2-regular-expression-denial-of-service-redos) owns backtracking-regex catastrophic complexity in JS; this track owns linear-time deterministic string matching and indexing algorithms.

## Interview Drill

<details><summary>1. In KMP, why does the text pointer i never backtrack when a mismatch occurs?</summary>

The precomputed $\pi$ (LPS) table identifies the longest proper prefix of the pattern that is identical to the suffix of the currently matched segment. When a mismatch occurs at pattern index $j$, we already know that the preceding characters match. Sliding the pattern forward to align prefix $\pi[j-1]$ with that matched suffix preserves all potential matching alignments without ever re-reading characters from the text.
</details>

<details><summary>2. What is the Z-algorithm and how does it differ conceptually from KMP?</summary>

While KMP computes the longest prefix-suffix table of the pattern and matches it against text sequentially, the Z-algorithm computes the Longest Common Prefix ($Z[i]$) between the entire string and every suffix starting at index $i$. By concatenating $P + \text{\textdollar} + T$, any index where $Z[i] = |P|$ represents an exact occurrence of $P$ in $T$. The Z-algorithm maintains an explicit window $[L, R]$ of the farthest reach so far.
</details>

<details><summary>3. Why is Kasai's LCP algorithm O(n) rather than O(n^2)?</summary>

Kasai's algorithm processes suffixes in order of their original text positions ($i = 0, 1, \dots, n-1$) rather than their sorted suffix array positions. When moving from suffix $i$ to suffix $i + 1$, stripping the first character can reduce the common prefix length by at most 1 ($h \ge h_{\text{prev}} - 1$). Since $h$ decrements at most $n$ times across the entire loop and $h \le n$, the total number of increments is at most $2n$, proving $O(n)$ complexity.
</details>

<details><summary>4. How does Manacher's algorithm avoid separate logic for even-length palindromes?</summary>

It inserts a delimiter (such as `#`) between every adjacent character pair and around the ends of the string. Every even-length palindrome in the original string becomes an odd-length palindrome centered on a `#` delimiter, while every odd-length palindrome remains centered on an original character. This unifies both cases into a single mathematical framework.
</details>

<details><summary>5. When should you use Aho-Corasick instead of running KMP multiple times?</summary>

When searching for multiple patterns $\{P_1, \dots, P_k\}$ simultaneously in a long text. Running KMP $k$ times costs $O(k \cdot |T| + \sum |P_i|)$. If $k = 10,000$ and $|T| = 1,000,000$, KMP would scan $10^{10}$ characters. Aho-Corasick constructs a trie with failure transitions and scans the text in a single pass taking $O(|T| + \sum |P_i| + \text{matches})$, processing the same query in fractions of a second.
</details>
