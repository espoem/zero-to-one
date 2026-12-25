import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { WriteServer } from './lib/02-retryable-writes.ts';

test('a repeated write returns the first result and changes nothing', () => {
  const server = new WriteServer();
  assert.equal(server.increment('a', 1, 10), 10);
  assert.equal(server.increment('a', 1, 10), 10);
  assert.equal(server.counter, 10);
});

test('a write that arrives after a newer one of the same session is refused', () => {
  const server = new WriteServer();
  server.increment('a', 2, 1);
  assert.throws(() => server.increment('a', 1, 1), /TransactionTooOld/);
});

test('a program that repeats a write with a new number counts twice', () => {
  const server = new WriteServer();
  server.increment('a', 1, 10);
  server.increment('a', 2, 10);
  assert.equal(server.counter, 20);
});

test('lost replies do not change the total', () => {
  const step = fc.record({
    session: fc.constantFrom('a', 'b'),
    amount: fc.integer(),
    copies: fc.integer({ min: 1, max: 3 }),
  });
  fc.assert(
    fc.property(fc.array(step), (steps) => {
      const server = new WriteServer();
      const numbers = new Map<string, number>();
      for (const { session, amount, copies } of steps) {
        const number = (numbers.get(session) ?? 0) + 1;
        numbers.set(session, number);
        for (let i = 0; i < copies; i++) server.increment(session, number, amount);
      }
      assert.equal(
        server.counter,
        steps.reduce((sum, s) => sum + s.amount, 0),
      );
    }),
  );
});
