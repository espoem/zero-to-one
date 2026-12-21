package dsa

/** Computes the Longest Prefix which is also Suffix (LPS / pi) array. Time: O(m), Space: O(m).
  */
def computeLPS(pattern: String): Array[Int] =
  val m = pattern.length
  val lps = Array.fill[Int](m)(0)
  var len = 0
  var i = 1
  while i < m do
    if pattern.charAt(i) == pattern.charAt(len) then
      len += 1
      lps(i) = len
      i += 1
    else if len != 0 then len = lps(len - 1)
    else
      lps(i) = 0
      i += 1
  lps

/** Knuth-Morris-Pratt (KMP) exact pattern search. Returns all 0-indexed start indices of pattern
  * occurrences in text. Time: O(n + m), Space: O(m).
  */
def kmpSearch(text: String, pattern: String): Vector[Int] =
  if pattern.isEmpty then Vector.empty
  else
    val n = text.length
    val m = pattern.length
    val lps = computeLPS(pattern)
    val matches = Vector.newBuilder[Int]
    var i = 0 // index for text
    var j = 0 // index for pattern
    while i < n do
      if text.charAt(i) == pattern.charAt(j) then
        i += 1
        j += 1
      if j == m then
        matches += (i - j)
        j = lps(j - 1)
      else if i < n && text.charAt(i) != pattern.charAt(j) then
        if j != 0 then j = lps(j - 1)
        else i += 1
    matches.result()

/** Computes Z-array for string S, capped at maxMatch. Z[i] is the length of the longest common
  * prefix between S and suffix S[i...]. Time: O(N), Space: O(N).
  */
def computeZArray(s: String, maxMatch: Int): Array[Int] =
  val n = s.length
  val z = Array.fill[Int](n)(0)
  var l = 0
  var r = 0
  var i = 1
  while i < n do
    if i <= r then z(i) = math.min(r - i + 1, z(i - l))
    // Cap extension at maxMatch so pattern search stops scanning past the pattern length.
    while i + z(i) < n && z(i) < maxMatch && s.charAt(z(i)) == s.charAt(
        i + z(i)
      )
    do z(i) += 1
    if i + z(i) - 1 > r then
      l = i
      r = i + z(i) - 1
    i += 1
  z

def computeZArray(s: String): Array[Int] = computeZArray(s, s.length)

/** Exact pattern matching using Z-Algorithm. Concatenates pattern + "$" + text. Time: O(n + m),
  * Space: O(n + m).
  */
def zSearch(text: String, pattern: String): Vector[Int] =
  if pattern.isEmpty || text.isEmpty then Vector.empty
  else
    val concat = pattern + "$" + text
    val m = pattern.length
    val z = computeZArray(concat, m)
    val matches = Vector.newBuilder[Int]
    var i = m + 1
    while i < concat.length do
      if z(i) == m then matches += (i - m - 1)
      i += 1
    matches.result()

/** Manacher's Algorithm for Longest Palindromic Substring. Time: O(n), Space: O(n).
  */
def longestPalindromeManacher(s: String): String =
  if s.length <= 1 then s
  else
    // Preprocess: "aba" -> "^#a#b#a#$"
    val t = "^#" + s.toList.mkString("#") + "#$"
    val n = t.length
    val p = Array.fill[Int](n)(0)
    var c = 0
    var r = 0
    var maxLen = 0
    var centerIndex = 0
    var i = 1
    while i < n - 1 do
      val iMirror = 2 * c - i
      if r > i then p(i) = math.min(r - i, p(iMirror))
      else p(i) = 0
      // Expand palindrome centered at i.
      while t.charAt(i + 1 + p(i)) == t.charAt(i - 1 - p(i)) do p(i) += 1
      // Update center and right boundary if palindrome extends past r.
      if i + p(i) > r then
        c = i
        r = i + p(i)
      if p(i) > maxLen then
        maxLen = p(i)
        centerIndex = i
      i += 1
    val start = (centerIndex - maxLen) / 2
    s.substring(start, start + maxLen)
