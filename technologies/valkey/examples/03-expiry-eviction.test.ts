import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { ExpiringKeys } from './lib/03-expiry-cycle.ts';
import {
  decayFrequency,
  EvictionPool,
  newKeyFrequency,
  type Policy,
  type Random,
  SampledCache,
  touchFrequency,
} from './lib/03-sampled-cache.ts';

/** Always the same numbers, so that the tests do not depend on luck. */
function numbers(seed: number): Random {
  let state = seed;
  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return state / 2_147_483_647;
  };
}

test('the pool keeps the best candidates and gives the best one first', () => {
  fc.assert(
    fc.property(fc.array(fc.nat(50), { maxLength: 60 }), (scores) => {
      const pool = new EvictionPool(16);
      scores.forEach((score, index) => pool.offer(`${index}:${score}`, score));
      const taken: number[] = [];
      for (let key = pool.take(() => true); key !== undefined; key = pool.take(() => true)) {
        taken.push(Number(key.split(':')[1]));
      }
      assert.deepEqual(taken, scores.toSorted((a, b) => b - a).slice(0, 16));
    }),
  );
});

test('the pool skips keys that were deleted in the meantime', () => {
  const pool = new EvictionPool();
  pool.offer('gone', 100);
  pool.offer('here', 50);
  assert.equal(
    pool.take((key) => key === 'here'),
    'here',
  );
});

test('the cache never exceeds its capacity and returns what was stored', () => {
  const operation = fc.record({
    kind: fc.constantFrom('get', 'set', 'delete'),
    key: fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f'),
    value: fc.nat(100),
  });
  fc.assert(
    fc.property(
      fc.array(operation, { maxLength: 80 }),
      fc.constantFrom<Policy>('lru', 'lfu'),
      fc.integer({ min: 1, max: 1_000_000 }),
      (operations, policy, seed) => {
        let time = 0;
        const cache = new SampledCache<number>({
          capacity: 4,
          policy,
          random: numbers(seed),
          now: () => time,
        });
        const model = new Map<string, number>();
        for (const { kind, key, value } of operations) {
          time += 1;
          if (kind === 'set') {
            const evicted = cache.set(key, value);
            if (evicted !== undefined) assert.equal(model.delete(evicted), true);
            model.set(key, value);
          } else if (kind === 'delete') assert.equal(cache.delete(key), model.delete(key));
          else assert.equal(cache.get(key), model.get(key));
          assert.equal(cache.size, model.size);
          assert.ok(cache.size <= 4);
        }
      },
    ),
  );
});

/** Share of the evicted keys that belong to the older half, after a third of the keys is new. */
function precision(samples: number): number {
  let time = 0;
  const cache = new SampledCache<number>({
    capacity: 1000,
    samples,
    random: numbers(7),
    now: () => time,
  });
  for (let i = 0; i < 1000; i += 1) {
    time = i;
    cache.set(`old-${i}`, i);
  }
  let right = 0;
  for (let i = 0; i < 500; i += 1) {
    time += 1;
    const evicted = cache.set(`new-${i}`, i);
    if (Number(evicted?.split('-')[1]) < 500 && evicted?.startsWith('old')) right += 1;
  }
  return right / 500;
}

test('a few samples come close to exact LRU, and more samples come closer', () => {
  const [one, five, ten] = [precision(1), precision(5), precision(10)];
  assert.ok(one < five && five < ten, `${one} ${five} ${ten}`);
  assert.ok(five > 0.8, `five samples: ${five}`);
  assert.ok(ten > 0.9, `ten samples: ${ten}`);
});

test('a key in the pool can be evicted although it was just read', () => {
  let time = 0;
  // The first round samples only "a" and "b". The second one samples only "c".
  const picks = [0, 0.4];
  const cache = new SampledCache<number>({
    capacity: 3,
    samples: 2,
    random: () => picks.shift() ?? 0.9,
    now: () => time,
  });
  cache.set('a', 1);
  time = 1;
  cache.set('b', 2);
  time = 100;
  cache.set('c', 3);
  assert.equal(cache.set('d', 4), 'a');
  time = 101;
  assert.equal(cache.get('b'), 2);
  assert.equal(cache.set('e', 5), 'b');
});

/** How many of ten popular keys survive when 1000 other keys are read once. */
function survivors(policy: Policy): number {
  let time = 0;
  const cache = new SampledCache<number>({
    capacity: 100,
    policy,
    random: numbers(11),
    now: () => time,
  });
  const popular = Array.from({ length: 10 }, (_, i) => `popular-${i}`);
  for (let round = 0; round < 200; round += 1) {
    for (const key of popular) if (cache.get(key) === undefined) cache.set(key, round);
  }
  for (let i = 0; i < 1000; i += 1) {
    time += 0.01;
    cache.set(`export-${i}`, i);
  }
  return popular.filter((key) => cache.has(key)).length;
}

test('one long scan empties an LRU cache, but LFU keeps the popular keys', () => {
  assert.equal(survivors('lru'), 0);
  assert.ok(survivors('lfu') >= 9);
});

test('the frequency counter grows with the square root of the accesses', () => {
  const random = numbers(3);
  const average = (accesses: number) => {
    let sum = 0;
    for (let run = 0; run < 20; run += 1) {
      let counter = newKeyFrequency;
      for (let i = 0; i < accesses; i += 1) counter = touchFrequency(counter, random);
      sum += counter;
    }
    return sum / 20;
  };
  // A step from b to b + 1 above the start takes 10b + 1 accesses, so b steps take about 5b².
  for (const accesses of [100, 1000, 10_000]) {
    const expected = newKeyFrequency + Math.sqrt(accesses / 5);
    assert.ok(Math.abs(average(accesses) - expected) < 2, `${accesses}: ${average(accesses)}`);
  }
  assert.equal(
    touchFrequency(255, () => 0),
    255,
  );
});

test('an unused key loses one point per minute, and never falls below zero', () => {
  assert.equal(decayFrequency(18, 0.9), 18);
  assert.equal(decayFrequency(18, 5), 13);
  assert.equal(decayFrequency(18, 100), 0);
  assert.equal(decayFrequency(18, 100, 0), 18);
});

test('an expired key is invisible at once, but it can stay in memory', () => {
  const keys = new ExpiringKeys();
  keys.set('a', 10);
  keys.set('b', 10);
  assert.equal(keys.has('a', 10), true);
  assert.equal(keys.has('a', 11), false);
  assert.equal(keys.stored, 1, 'nobody asked for b');
  keys.cycle(11);
  assert.equal(keys.stored, 0);
});

test('the cycle stops early if few keys are expired, and works on if many are', () => {
  const filled = (expiredShare: number) => {
    const keys = new ExpiringKeys();
    for (let i = 0; i < 1000; i += 1) keys.set(`k${i}`, i % 100 < expiredShare * 100 ? 1 : 1000);
    return keys;
  };
  // 5 of 100 keys are expired, and they stand together: the second round finds none.
  assert.deepEqual(filled(0.05).cycle(5), { rounds: 2, expired: 5, hitLimit: false });
  assert.deepEqual(filled(1).cycle(5), { rounds: 16, expired: 320, hitLimit: true });
});

test('cycles remove exactly the expired keys in the end', () => {
  fc.assert(
    fc.property(fc.array(fc.nat(100), { maxLength: 200 }), fc.nat(100), (times, now) => {
      const keys = new ExpiringKeys();
      times.forEach((time, index) => keys.set(`k${index}`, time));
      for (let i = 0; i < 20; i += 1) keys.cycle(now, { acceptableStale: -1 });
      assert.equal(keys.stored, times.filter((time) => time >= now).length);
    }),
  );
});
