import test from 'node:test';
import assert from 'node:assert/strict';
import {
  Empty,
  lazyCons,
  unfold,
  mapStream,
  filterStream,
  takeStream,
  toArrayStream,
  findStream,
  unitState,
  flatMapState,
  simpleRng,
  type RNG,
  type Input,
  type Machine,
  simulateMachine,
} from '../lib/02-laziness-and-state.ts';

// =============================================================================
// Tests
// =============================================================================

test('Module 04: smart constructor memoizes head and tail thunks (call-by-need proof)', () => {
  let headEvalCount = 0;
  let tailEvalCount = 0;

  const stream = lazyCons(
    () => {
      headEvalCount++;
      return 42;
    },
    () => {
      tailEvalCount++;
      return lazyCons(
        () => 99,
        () => Empty,
      );
    },
  );

  // Construction itself is completely non-strict
  assert.strictEqual(headEvalCount, 0);
  assert.strictEqual(tailEvalCount, 0);

  if (stream.tag !== 'Cons') assert.fail('Expected Cons');
  assert.strictEqual(stream.head(), 42);
  assert.strictEqual(stream.head(), 42);
  assert.strictEqual(stream.head(), 42);
  assert.strictEqual(headEvalCount, 1);

  const tl1 = stream.tail();
  const tl2 = stream.tail();
  assert.strictEqual(tl1, tl2);
  assert.strictEqual(tailEvalCount, 1);
});

test('Module 04: infinite Fibonacci via unfold and single-pass stream fusion', () => {
  const fibs = unfold<number, readonly [number, number]>([0, 1], ([a, b]) => ({
    value: a,
    next: [b, a + b],
  }));

  assert.deepEqual(toArrayStream(takeStream(fibs, 8)), [0, 1, 1, 2, 3, 5, 8, 13]);

  // Prove deforestation/fusion: map followed by filter followed by find evaluates
  // elements interleaved and short-circuits immediately when target is found
  const trace: string[] = [];
  const nats = unfold(1, (n) => ({ value: n, next: n + 1 }));
  const fused = filterStream(
    mapStream(nats, (x) => {
      trace.push(`map(${x})`);
      return x * x;
    }),
    (sq) => {
      trace.push(`filter(${sq})`);
      return sq > 10;
    },
  );

  const firstOver10 = findStream(fused, (sq) => sq % 2 === 0);
  assert.strictEqual(firstOver10, 16);
  // Only evaluated n=1,2,3,4 — never touched n=5 or built intermediate arrays
  assert.deepEqual(trace, [
    'map(1)',
    'filter(1)',
    'map(2)',
    'filter(4)',
    'map(3)',
    'filter(9)',
    'map(4)',
    'filter(16)',
  ]);
});

test('Module 05: RNG is referentially transparent across repeated calls with same seed', () => {
  const rng0 = simpleRng(42n);
  const [a1, rng1] = rng0.nextInt();
  const [a2] = rng0.nextInt();
  const [b1] = rng1.nextInt();

  assert.strictEqual(a1, a2);
  assert.notStrictEqual(a1, b1);

  const genPair = flatMapState(unitState<RNG, number>(0), () => (r) => {
    const [x, r2] = r.nextInt();
    const [y, r3] = r2.nextInt();
    return [[x, y] as const, r3];
  });
  const [[p1, p2]] = genPair(rng0);
  assert.strictEqual(p1, a1);
  assert.strictEqual(p2, b1);
});

test('Module 05: candy dispenser FSM handles valid, duplicate, and empty transitions purely', () => {
  const initial: Machine = { locked: true, candies: 5, coins: 10 };
  const inputs: readonly Input[] = [
    'Coin',
    'Turn', // 11 coins, 4 candies
    'Coin',
    'Coin', // duplicate coin ignored when unlocked
    'Turn', // 12 coins, 3 candies
    'Turn', // turn on locked machine ignored
    'Coin',
    'Turn', // 13 coins, 2 candies
    'Coin',
    'Turn', // 14 coins, 1 candy
  ];

  const [[coins, candies], nextMachine] = simulateMachine(inputs)(initial);
  assert.strictEqual(coins, 14);
  assert.strictEqual(candies, 1);
  assert.strictEqual(nextMachine.locked, true);
  // Original state remains untouched
  assert.strictEqual(initial.coins, 10);
  assert.strictEqual(initial.candies, 5);
});
