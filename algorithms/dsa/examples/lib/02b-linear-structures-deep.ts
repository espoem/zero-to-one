import assert from 'node:assert/strict';

// ---------------------------------------------------------------------------
// 1. Growth factor g: total element copies < n * g / (g - 1)
// ---------------------------------------------------------------------------
export function simulateGrowth(
  n: number,
  grow: (cap: number) => number,
): { copies: number; finalCap: number } {
  let cap = 1;
  let copies = 0;
  for (let size = 0; size < n; size++) {
    if (size === cap) {
      copies += size;
      const next = grow(cap);
      assert.ok(next > cap, 'growth policy must strictly increase capacity');
      cap = next;
    }
  }
  return { copies, finalCap: cap };
}

// V8: JSObject::NewElementsCapacity(old) = old + (old >> 1) + kMinAddedElementsCapacity (16 at time of writing)
export const v8Grow = (cap: number) => cap + (cap >> 1) + 16;

// ---------------------------------------------------------------------------
// 5. Linked lists: reversal invariant and Floyd cycle detection
// ---------------------------------------------------------------------------
export interface LNode {
  val: number;
  next: LNode | null;
}

export function buildRho(mu: number, lambda: number): { head: LNode | null; nodes: LNode[] } {
  // mu tail nodes followed by a cycle of lambda nodes; lambda = 0 means acyclic with mu nodes.
  const total = mu + lambda;
  const nodes: LNode[] = Array.from({ length: total }, (_, i) => ({ val: i, next: null }));
  for (let i = 0; i + 1 < total; i++) nodes[i]!.next = nodes[i + 1]!;
  if (lambda > 0) nodes[total - 1]!.next = nodes[mu]!;
  return { head: nodes[0] ?? null, nodes };
}

export function floyd(
  head: LNode | null,
): { meetStep: number; mu: number; lambda: number; meetNode: LNode } | null {
  let slow = head;
  let fast = head;
  let steps = 0;
  while (fast !== null && fast.next !== null) {
    slow = slow!.next;
    fast = fast.next.next;
    steps++;
    if (slow === fast) {
      let mu = 0;
      let a = head!;
      let b = slow!;
      while (a !== b) {
        a = a.next!;
        b = b.next!;
        mu++;
      }
      let lambda = 1;
      let c = a.next!;
      while (c !== a) {
        c = c.next!;
        lambda++;
      }
      return { meetStep: steps, mu, lambda, meetNode: slow! };
    }
  }
  return null;
}

export function reverseList(
  head: LNode | null,
  check: (prev: LNode | null, curr: LNode | null) => void,
): LNode | null {
  let prev: LNode | null = null;
  let curr = head;
  while (curr !== null) {
    check(prev, curr); // invariant: prev heads the reversed prefix, curr heads the untouched suffix
    const next: LNode | null = curr.next;
    curr.next = prev;
    prev = curr;
    curr = next;
  }
  return prev;
}

// ---------------------------------------------------------------------------
// 6. Bit tricks with proofs
// ---------------------------------------------------------------------------
export function popcountSwar(x: number): number {
  let v = x >>> 0;
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  v = (v + (v >>> 4)) & 0x0f0f0f0f;
  return Math.imul(v, 0x01010101) >>> 24;
}

export function popcountNaive(x: number): number {
  let c = 0;
  for (let v = x >>> 0; v !== 0; v >>>= 1) c += v & 1;
  return c;
}

export function* submasks(mask: number): Generator<number> {
  for (let s = mask; s > 0; s = (s - 1) & mask) yield s;
}

export function* gosper(n: number, k: number): Generator<number> {
  if (k === 0) {
    yield 0;
    return;
  }
  let x = (1 << k) - 1;
  const limit = 1 << n;
  while (x < limit) {
    yield x;
    const c = x & -x;
    const r = x + c;
    x = (((r ^ x) >>> 2) / c) | r;
  }
}
