import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type KeyedEvent, KeyedRetry } from './lib/14-keyed-retry.ts';

const event = (key: string, sequence: number): KeyedEvent => ({ key, sequence });

test('later events of a failed key wait, other keys pass', () => {
  const retry = new KeyedRetry(3);
  assert.equal(retry.admit(event('a', 1)), true);
  retry.failed(event('a', 1));
  assert.equal(retry.admit(event('a', 2)), false);
  assert.equal(retry.admit(event('b', 1)), true);
  assert.deepEqual(retry.due('a'), event('a', 1));
  retry.retried('a', true);
  assert.deepEqual(retry.due('a'), event('a', 2));
  retry.retried('a', true);
  assert.equal(retry.admit(event('a', 3)), true, 'the key is free again');
});

test('after the last attempt the key stops until a person skips the event', () => {
  const retry = new KeyedRetry(2);
  retry.failed(event('a', 1));
  retry.admit(event('a', 2));
  retry.retried('a', false);
  assert.equal(retry.due('a'), undefined);
  assert.equal(retry.waitingFor('a'), 2);
  assert.deepEqual(retry.skip('a'), event('a', 1));
  assert.deepEqual(retry.due('a'), event('a', 2));
});

test('after a repair the stopped event is tried again, still before the later ones', () => {
  const retry = new KeyedRetry(1);
  retry.failed(event('a', 1));
  retry.admit(event('a', 2));
  assert.equal(retry.due('a'), undefined);
  retry.resume('a');
  assert.deepEqual(retry.due('a'), event('a', 1));
});

test('every key keeps its order and no event is lost, whatever fails', () => {
  const step = fc.oneof(
    fc.record({
      kind: fc.constant('receive' as const),
      key: fc.constantFrom('a', 'b'),
      succeeds: fc.boolean(),
    }),
    fc.record({
      kind: fc.constant('retry' as const),
      key: fc.constantFrom('a', 'b'),
      succeeds: fc.boolean(),
    }),
    fc.record({
      kind: fc.constantFrom('resume' as const, 'skip' as const),
      key: fc.constantFrom('a', 'b'),
      succeeds: fc.constant(true),
    }),
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 60 }), (steps) => {
      const retry = new KeyedRetry(3);
      const received = { a: 0, b: 0 };
      // Everything that left the retry, in the order in which it left: handled or given up.
      const left: Record<'a' | 'b', number[]> = { a: [], b: [] };
      for (const { kind, key, succeeds } of steps) {
        if (kind === 'receive') {
          received[key] += 1;
          const next = event(key, received[key]);
          if (!retry.admit(next)) continue;
          if (succeeds) left[key].push(next.sequence);
          else retry.failed(next);
        } else if (kind === 'retry') {
          const due = retry.due(key);
          if (due === undefined) continue;
          if (succeeds) left[key].push(due.sequence);
          retry.retried(key, succeeds);
        } else if (kind === 'resume') {
          retry.resume(key);
        } else {
          const skipped = retry.skip(key);
          if (skipped !== undefined) left[key].push(skipped.sequence);
        }
      }
      for (const key of ['a', 'b'] as const) {
        const expected = Array.from({ length: left[key].length }, (_, index) => index + 1);
        assert.deepEqual(left[key], expected);
        assert.equal(left[key].length + retry.waitingFor(key), received[key]);
      }
    }),
  );
});
