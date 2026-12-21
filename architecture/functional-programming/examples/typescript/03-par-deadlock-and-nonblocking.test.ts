import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DeadlockDetectedError,
  createBlockingPool,
  blockingUnit,
  blockingFork,
  createAsyncPool,
  type Par,
  unit,
  fork,
  lazyUnit,
  parMap,
  choiceN,
  runPar,
} from '../lib/03-par-deadlock-and-nonblocking.ts';

// =============================================================================
// Tests
// =============================================================================

test('Module 06 negative test: blocking fork.get() deadlocks a bounded 1-worker pool', () => {
  const pool = createBlockingPool(1);
  // Single fork succeeds on 1 worker
  assert.strictEqual(blockingFork(() => blockingUnit(42))(pool)(), 42);

  // Nested fork starves because outer task holds the only worker slot while awaiting inner task
  const nested = blockingFork(() => blockingFork(() => blockingUnit(42)));
  assert.throws(() => nested(pool)(), DeadlockDetectedError);

  // Even a 2-worker pool deadlocks on depth-3 nested forks
  const pool2 = createBlockingPool(2);
  const depth3 = blockingFork(() => blockingFork(() => blockingFork(() => blockingUnit(7))));
  assert.throws(() => depth3(pool2)(), DeadlockDetectedError);
});

test('Module 06: non-blocking continuation Par survives arbitrarily deep nested forks on 1 worker', async () => {
  const pool = createAsyncPool();
  let deep: Par<number> = unit(42);
  for (let i = 0; i < 50; i++) {
    const inner = deep;
    deep = fork(() => inner);
  }
  const result = await runPar(pool, deep);
  await pool.drain();
  assert.strictEqual(result, 42);
});

test('Module 06: parMap and choiceN satisfy functor & balanced divide-and-conquer semantics', async () => {
  const pool = createAsyncPool();
  const input = [1, 2, 3, 4, 5, 6, 7, 8];
  const squared = await runPar(
    pool,
    parMap(input, (x) => x * x),
  );
  assert.deepEqual(squared, [1, 4, 9, 16, 25, 36, 49, 64]);

  const picked = await runPar(
    pool,
    choiceN(
      lazyUnit(() => 1),
      [unit('zero'), lazyUnit(() => 'one'), unit('two')],
    ),
  );
  assert.strictEqual(picked, 'one');
});
