// N-Queens solver with O(1) bitmask pruning
export function totalNQueens(n: number): number {
  let count = 0;
  const done = (1 << n) - 1; // Mask of n bits set to 1

  function backtrack(cols: number, diag1: number, diag2: number): void {
    if (cols === done) {
      count++;
      return;
    }

    // Available positions are 0-bits in (cols | diag1 | diag2) within n bits
    let available = done & ~(cols | diag1 | diag2);

    while (available > 0) {
      const bit = available & -available; // Extract lowest set bit
      available -= bit;

      backtrack(cols | bit, (diag1 | bit) << 1, (diag2 | bit) >> 1);
    }
  }

  backtrack(0, 0, 0);
  return count;
}

// Meet-in-the-Middle: Closest Subset Sum to Target
export function minSubsetSumDiff(nums: number[], target: number): number {
  const n = nums.length;
  const mid = Math.floor(n / 2);

  const left = nums.slice(0, mid);
  const right = nums.slice(mid);

  function getSubsetSums(arr: number[]): number[] {
    const sums: number[] = [0];
    for (const num of arr) {
      const len = sums.length;
      for (let i = 0; i < len; i++) {
        sums.push(sums[i]! + num);
      }
    }
    return sums;
  }

  const leftSums = getSubsetSums(left);
  const rightSums = getSubsetSums(right).sort((a, b) => a - b);

  let closestDiff = Infinity;

  for (const s1 of leftSums) {
    const needed = target - s1;

    // Binary search for closest value in rightSums
    let low = 0;
    let high = rightSums.length - 1;

    while (low <= high) {
      const m = low + Math.floor((high - low) / 2);
      const val = rightSums[m]!;
      closestDiff = Math.min(closestDiff, Math.abs(target - (s1 + val)));

      if (val < needed) {
        low = m + 1;
      } else if (val > needed) {
        high = m - 1;
      } else {
        return 0; // Exact match found!
      }
    }
  }

  return closestDiff;
}

// Closest Pair of Points (divide-and-conquer with a 7-point strip packing bound)
export function closestPairDistance(points: readonly (readonly [number, number])[]): number {
  if (points.length < 2) return Infinity;
  const pointsByX = points
    .map(([x, y]) => [x, y] as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const pointsByY = pointsByX.slice().sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  const dist = (a: [number, number], b: [number, number]): number =>
    Math.hypot(a[0] - b[0], a[1] - b[1]);

  const solve = (px: [number, number][], py: [number, number][]): number => {
    const n = px.length;
    if (n <= 3) {
      let best = Infinity;
      for (let i = 0; i < n; i++) {
        for (let j = i + 1; j < n; j++) {
          best = Math.min(best, dist(px[i]!, px[j]!));
        }
      }
      return best;
    }
    const mid = Math.floor(n / 2);
    const midX = px[mid]![0];
    const leftPx = px.slice(0, mid);
    const rightPx = px.slice(mid);
    const leftSet = new Set(leftPx);
    const leftPy: [number, number][] = [];
    const rightPy: [number, number][] = [];
    for (const p of py) {
      if (leftSet.has(p)) leftPy.push(p);
      else rightPy.push(p);
    }
    let delta = Math.min(solve(leftPx, leftPy), solve(rightPx, rightPy));
    // py is already y-sorted, so filtering it preserves the strip's y order.
    const strip = py.filter((p) => Math.abs(p[0] - midX) < delta);
    for (let i = 0; i < strip.length; i++) {
      const limit = Math.min(strip.length, i + 8);
      for (let j = i + 1; j < limit; j++) {
        if (strip[j]![1] - strip[i]![1] >= delta) break;
        delta = Math.min(delta, dist(strip[i]!, strip[j]!));
      }
    }
    return delta;
  };

  return solve(pointsByX, pointsByY);
}

// Karatsuba Integer Multiplication (BigInt strings)
export function karatsubaMultiply(x: bigint, y: bigint): bigint {
  if (x < 10n || y < 10n) {
    return x * y;
  }

  const strX = x.toString();
  const strY = y.toString();
  const n = Math.max(strX.length, strY.length);
  const m = Math.floor(n / 2);
  const base = 10n ** BigInt(m);

  const x1 = x / base;
  const x0 = x % base;
  const y1 = y / base;
  const y0 = y % base;

  const z2 = karatsubaMultiply(x1, y1);
  const z0 = karatsubaMultiply(x0, y0);
  const z1 = karatsubaMultiply(x1 + x0, y1 + y0) - z2 - z0;

  return z2 * 10n ** BigInt(2 * m) + z1 * base + z0;
}
