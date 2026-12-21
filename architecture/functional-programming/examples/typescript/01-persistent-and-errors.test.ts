import test from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type List,
  Nil,
  Cons,
  listOf,
  toArray,
  tail,
  setHead,
  foldRightUnsafe,
  foldLeft,
  reverse,
  foldRightSafe,
  append,
  Leaf,
  Branch,
  foldTree,
  None,
  Some,
  mapOption,
  flatMapOption,
  getOrElse,
  sequenceOption,
  type Either,
  Left,
  Right,
  map2Either,
  type Validated,
  Invalid,
  Valid,
  map2Validated,
} from '../lib/01-persistent-and-errors.ts';

// =============================================================================
// Tests
// =============================================================================

test('Module 02: structural sharing reuses tail node references in O(1)', () => {
  const xs = listOf(1, 2, 3, 4);
  const ys = Cons(0, xs);
  const zs = setHead(xs, 99);
  const dropped = tail(xs);

  assert.strictEqual(ys.tag, 'Cons');
  if (ys.tag === 'Cons') {
    // Exact object identity preserved — no defensive copy of tail
    assert.strictEqual(ys.tail, xs);
  }
  if (zs.tag === 'Cons' && xs.tag === 'Cons') {
    assert.strictEqual(zs.tail, xs.tail);
    assert.strictEqual(dropped, xs.tail);
  }
  assert.deepEqual(toArray(xs), [1, 2, 3, 4]);
  assert.deepEqual(toArray(zs), [99, 2, 3, 4]);
});

test('Module 02: append shares the second list tail without copying it', () => {
  const xs = listOf(1, 2);
  const ys = listOf(3, 4);
  const joined = append(xs, ys);
  assert.deepEqual(toArray(joined), [1, 2, 3, 4]);
  // Stepping 2 nodes into joined must reach exact reference ys
  if (joined.tag === 'Cons' && joined.tail.tag === 'Cons') {
    assert.strictEqual(joined.tail.tail, ys);
  } else {
    assert.fail('Expected at least two Cons cells');
  }
});

test('Module 02 negative test: naive recursive foldRight overflows call stack while foldLeft/foldRightSafe succeed', () => {
  const n = 25_000;
  let big: List<number> = Nil;
  for (let i = n; i >= 1; i--) {
    big = Cons(i, big);
  }

  assert.throws(
    () => foldRightUnsafe(big, 0, (a, b) => a + b),
    (err: unknown) => err instanceof RangeError,
  );

  const expectedSum = (n * (n + 1)) / 2;
  assert.strictEqual(
    foldLeft(big, 0, (acc, a) => acc + a),
    expectedSum,
  );
  assert.strictEqual(
    foldRightSafe(big, 0, (a, acc) => a + acc),
    expectedSum,
  );
});

test('Module 02: Tree catamorphism computes size, depth, and map algebraically', () => {
  const tree = Branch(Branch(Leaf(1), Leaf(4)), Leaf(2));
  const size = foldTree(
    tree,
    () => 1,
    (l, r) => 1 + l + r,
  );
  const depth = foldTree(
    tree,
    () => 0,
    (l, r) => 1 + Math.max(l, r),
  );
  const maxVal = foldTree(
    tree,
    (x) => x,
    (l, r) => Math.max(l, r),
  );

  assert.strictEqual(size, 5);
  assert.strictEqual(depth, 2);
  assert.strictEqual(maxVal, 4);
});

test('Module 03: Option totality & sequence short-circuits on None', () => {
  const safeDiv = (n: number, d: number) => (d === 0 ? None : Some(n / d));
  const res = flatMapOption(safeDiv(10, 2), (q) => mapOption(Some(q), (x) => x + 1));
  assert.strictEqual(
    getOrElse(res, () => -1),
    6,
  );

  assert.deepEqual(sequenceOption([Some(1), Some(2), Some(3)]), Some([1, 2, 3]));
  assert.deepEqual(sequenceOption([Some(1), None, Some(3)]), None);
});

test('Module 03: Either fails fast while Validated accumulates all errors', () => {
  const validateName = (s: string): Either<string, string> =>
    s.trim().length > 0 ? Right(s.trim()) : Left('name must not be empty');
  const validateAge = (n: number): Either<string, number> =>
    n >= 0 ? Right(n) : Left('age must be non-negative');

  const eitherResult = map2Either(validateName(''), validateAge(-5), (name, age) => ({
    name,
    age,
  }));
  assert.deepEqual(eitherResult, Left('name must not be empty'));

  const vName = (s: string): Validated<string, string> =>
    s.trim().length > 0 ? Valid(s.trim()) : Invalid('name must not be empty');
  const vAge = (n: number): Validated<string, number> =>
    n >= 0 ? Valid(n) : Invalid('age must be non-negative');

  const validatedResult = map2Validated(vName(''), vAge(-5), (name, age) => ({
    name,
    age,
  }));
  assert.deepEqual(validatedResult, Invalid('name must not be empty', 'age must be non-negative'));
});

test('Module 02 property: reverse is an involution on persistent List', () => {
  fc.assert(
    fc.property(fc.array(fc.integer()), (arr) => {
      const xs = listOf(...arr);
      assert.deepEqual(toArray(reverse(reverse(xs))), arr);
    }),
    { seed: 42 },
  );
});
