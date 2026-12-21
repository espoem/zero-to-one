// -----------------------------------------------------------------------------
// Module 01: Tail-Recursive Numeric Procedures (CLRS Pseudocode Companion)
// -----------------------------------------------------------------------------
export function factorialTail(n: number): bigint {
  let k = BigInt(n);
  let acc = 1n;
  while (k > 1n) {
    acc *= k;
    k -= 1n;
  }
  return acc;
}

// -----------------------------------------------------------------------------
// Module 07: Integer Binary-Search Shrinking & Sized Property Sweep
// -----------------------------------------------------------------------------
export function shrinkInt(target: number, n: number): number[] {
  const out: number[] = [];
  let cur = n;
  while (cur !== target) {
    const half = target + Math.trunc((cur - target) / 2);
    if (half === cur) {
      out.push(target);
      break;
    }
    out.push(half);
    cur = half;
  }
  return out;
}

export type PropResult =
  | { readonly tag: 'Passed' }
  | { readonly tag: 'Falsified'; readonly size: number; readonly sample: number };

export function forAllSizedInt(
  maxSize: number,
  casesPerSize: number,
  genAt: (size: number, trial: number) => number,
  predicate: (x: number) => boolean,
): PropResult {
  for (let size = 0; size <= maxSize; size++) {
    for (let trial = 0; trial < casesPerSize; trial++) {
      const x = genAt(size, trial);
      if (!predicate(x)) {
        return { tag: 'Falsified', size, sample: x };
      }
    }
  }
  return { tag: 'Passed' };
}
