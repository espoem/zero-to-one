import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  classifyMaster,
  exactPowerRecurrence,
  akraBazziP,
  insertionSortChecked,
} from './lib/recurrences-and-amortization.ts';

describe('Module 01 (deep): recurrences', () => {
  it('classifies the textbook recurrences', () => {
    assert.deepEqual(classifyMaster(2, 2, 1, 0), { kind: 'case2', exponent: 1, logPower: 1 }); // merge sort
    assert.deepEqual(classifyMaster(1, 2, 0, 0), { kind: 'case2', exponent: 0, logPower: 1 }); // binary search
    const kara = classifyMaster(3, 2, 1, 0);
    assert.equal(kara.kind, 'case1');
    assert.ok(Math.abs((kara as { exponent: number }).exponent - Math.log2(3)) < 1e-12);
    assert.equal(classifyMaster(7, 2, 2, 0).kind, 'case1'); // Strassen
    assert.deepEqual(classifyMaster(1, 2, 1, 0), { kind: 'case3', exponent: 1, logPower: 0 }); // T(n/2) + n
    assert.deepEqual(classifyMaster(2, 2, 1, 1), { kind: 'case2', exponent: 1, logPower: 2 }); // n log^2 n
  });

  it('refuses the gap case 2T(n/2) + n / log n instead of guessing', () => {
    const r = classifyMaster(2, 2, 1, -1);
    assert.equal(r.kind, 'gap');
  });

  it('matches the exact closed forms on powers of two', () => {
    // 2T(n/2) + n, T(1) = 1  =>  T(2^j) = 2^j (j + 1)
    const merge = exactPowerRecurrence(2, 1, (n) => n, 30);
    for (let j = 0; j <= 30; j++) assert.equal(merge[j], 2 ** j * (j + 1));
    // 3T(n/2) + n, T(1) = 1  =>  T(2^j) = 3^(j+1) - 2^(j+1)
    const kara = exactPowerRecurrence(3, 1, (n) => n, 25);
    for (let j = 0; j <= 25; j++) assert.equal(kara[j], 3 ** (j + 1) - 2 ** (j + 1));
  });

  it('negative test: the classic bogus substitution proof T(n) <= c n for merge sort fails numerically', () => {
    // 'Inductive step': T(n) <= 2 c (n/2) + n = c n + n, which is NOT <= c n. The ratio T(n)/n must be unbounded.
    const merge = exactPowerRecurrence(2, 1, (n) => n, 40);
    const ratios = merge.map((t, j) => t / 2 ** j);
    assert.equal(ratios[40], 41);
    assert.ok(
      ratios.every((r, j) => j === 0 || r > ratios[j - 1]!),
      'ratio T(n)/n strictly increases',
    );
  });

  it('subtracting a lower-order term repairs a stuck substitution: T(n) = 2T(n/2) + 1 is <= 2n - 1', () => {
    // Guess T(n) <= c n fails to close inductively (c n + 1 > c n) but the stronger T(n) <= c n - 1 closes.
    const t = exactPowerRecurrence(2, 1, () => 1, 30);
    for (let j = 0; j <= 30; j++) assert.equal(t[j], 2 ** (j + 1) - 1);
  });

  it('Akra-Bazzi exponent for T(n/3) + T(2n/3) + n is p = 1 and the floor/ceil recurrence is Theta(n log n)', () => {
    const p = akraBazziP([
      [1, 1 / 3],
      [1, 2 / 3],
    ]);
    assert.ok(Math.abs(p - 1) < 1e-9);
    const N = 20000;
    const T = new Float64Array(N + 1);
    T[1] = 1;
    for (let n = 2; n <= N; n++) T[n] = T[Math.floor(n / 3)]! + T[Math.ceil((2 * n) / 3)]! + n;
    let lo = Infinity;
    let hi = 0;
    for (let n = 100; n <= N; n++) {
      const r = T[n]! / (n * Math.log2(n));
      lo = Math.min(lo, r);
      hi = Math.max(hi, r);
    }
    assert.ok(lo > 0.5 && hi < 2.5, `ratio band [${lo}, ${hi}]`);
    // and T(n) / n is not bounded: Omega(n log n) is genuinely needed
    assert.ok(T[N]! / N > T[1000]! / 1000);
  });

  it('Akra-Bazzi exponent solves T(n) = T(n/2) + T(n/4) + n  (p < 1, so the root dominates)', () => {
    const p = akraBazziP([
      [1, 1 / 2],
      [1, 1 / 4],
    ]);
    // (1/2)^p + (1/4)^p = 1  =>  with x = 2^-p: x + x^2 = 1  =>  x = (sqrt 5 - 1) / 2
    assert.ok(Math.abs(2 ** -p - (Math.sqrt(5) - 1) / 2) < 1e-9);
    assert.ok(p < 1 && p > 0);
  });
});

describe('Module 01 (deep): asymptotic notation pitfalls', () => {
  it('2^(n+1) = O(2^n) but 2^(2n) is not O(2^n)', () => {
    for (let n = 1; n <= 40; n++) {
      assert.equal(2 ** (n + 1) / 2 ** n, 2);
    }
    const ratio = (n: number) => 4 ** n / 2 ** n;
    assert.ok(ratio(40) > ratio(20) * 1000);
  });

  it('logarithm bases differ by a constant factor only', () => {
    fc.assert(
      fc.property(fc.integer({ min: 2, max: 2 ** 40 }), (n) => {
        const r = Math.log2(n) / Math.log(n);
        return Math.abs(r - 1 / Math.LN2) < 1e-9;
      }),
      { seed: 1, numRuns: 200 },
    );
  });

  it("Number loses integer precision above 2^53: a Word-RAM 'unit cost' claim needs w-bit values", () => {
    assert.equal(2 ** 53 + 1, 2 ** 53);
    assert.equal(Number.MAX_SAFE_INTEGER, 2 ** 53 - 1);
    assert.equal(BigInt(2 ** 53) + 1n === BigInt(2 ** 53), false);
  });

  it('(lo + hi) >> 1 breaks past 2^31, (lo + hi) >>> 1 breaks past 2^32, lo + floor((hi-lo)/2) does not', () => {
    const lo = 1_500_000_000;
    const hi = 1_800_000_000;
    assert.ok((lo + hi) >> 1 < 0, 'int32 coercion makes the midpoint negative');
    assert.equal((lo + hi) >>> 1, 1_650_000_000);
    const lo2 = 2 ** 32;
    const hi2 = 2 ** 32 + 2;
    assert.notEqual((lo2 + hi2) >>> 1, lo2 + 1, 'uint32 coercion wraps');
    assert.equal(lo2 + Math.floor((hi2 - lo2) / 2), lo2 + 1);
  });
});

describe('Module 01 (deep): insertion sort invariant', () => {
  it('property: invariant holds at every iteration and output equals the library sort', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -50, max: 50 }), { maxLength: 40 }), (xs) => {
        const { sorted } = insertionSortChecked(xs);
        assert.deepEqual(
          sorted,
          xs.slice().sort((a, b) => a - b),
        );
      }),
      { seed: 7, numRuns: 150 },
    );
  });

  it('comparison counts: n-1 on sorted input, n(n-1)/2 on strictly reversed input', () => {
    for (const n of [2, 5, 17, 64]) {
      const asc = Array.from({ length: n }, (_, i) => i);
      const desc = asc.slice().reverse();
      assert.equal(insertionSortChecked(asc).comparisons, n - 1);
      assert.equal(insertionSortChecked(desc).comparisons, (n * (n - 1)) / 2);
    }
  });
});
