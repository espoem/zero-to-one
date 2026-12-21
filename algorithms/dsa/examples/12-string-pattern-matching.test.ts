import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  kmpSearch,
  zSearch,
  longestPalindromeManacher,
  buildSuffixArrayNaive,
  kasaiLCP,
} from './lib/12-string-pattern-matching.ts';

test('Module 12: String Algorithms and Pattern Matching', async (t) => {
  await t.test('KMP pattern search correctly finds all occurrences', () => {
    const text = 'ABABDABACDABABCABAB';
    const pattern = 'ABABCABAB';
    const matches = kmpSearch(text, pattern);
    assert.deepEqual(matches, [10]);

    const repetitiveText = 'AAAAABAAABA';
    const repPattern = 'AAAA';
    assert.deepEqual(kmpSearch(repetitiveText, repPattern), [0, 1]);
  });

  await t.test('Z-algorithm computes Z-array and finds pattern occurrences', () => {
    const text = 'GEEKS FOR GEEKS';
    const pattern = 'GEEKS';
    const matches = zSearch(text, pattern);
    assert.deepEqual(matches, [0, 10]);
  });

  await t.test("Manacher's algorithm finds longest palindromic substring in O(n)", () => {
    assert.equal(longestPalindromeManacher('babad'), 'bab'); // or 'aba'
    assert.equal(longestPalindromeManacher('cbbd'), 'bb');
    assert.equal(longestPalindromeManacher('racecar'), 'racecar');
    assert.equal(longestPalindromeManacher('a'), 'a');
  });

  await t.test("Kasai's algorithm constructs LCP array matching suffix prefixes", () => {
    const s = 'banana';
    const sa = buildSuffixArrayNaive(s);
    // Suffixes:
    // 5: a
    // 3: ana
    // 1: anana
    // 0: banana
    // 4: na
    // 2: nana
    const lcp = kasaiLCP(s, sa);
    // lcp[1] between 'a' and 'ana' is 1 ('a')
    // lcp[2] between 'ana' and 'anana' is 3 ('ana')
    // lcp[3] between 'anana' and 'banana' is 0
    // lcp[4] between 'banana' and 'na' is 0
    // lcp[5] between 'na' and 'nana' is 2 ('na')
    assert.equal(lcp[1], 1);
    assert.equal(lcp[2], 3);
    assert.equal(lcp[3], 0);
    assert.equal(lcp[4], 0);
    assert.equal(lcp[5], 2);
  });

  await t.test('Property test: KMP and Z-search match naive search oracle', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.string({ minLength: 1, maxLength: 5 }),
        (text, pattern) => {
          // Naive oracle
          const expected: number[] = [];
          let idx = text.indexOf(pattern, 0);
          while (idx !== -1) {
            expected.push(idx);
            idx = text.indexOf(pattern, idx + 1);
          }

          const kmpActual = kmpSearch(text, pattern);
          const zActual = zSearch(text, pattern);

          assert.deepEqual(kmpActual, expected);
          assert.deepEqual(zActual, expected);
          return true;
        },
      ),
      { seed: 42, numRuns: 100 },
    );
  });
});
