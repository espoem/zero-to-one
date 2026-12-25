import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { claim, consume, newRow, settle, type Consumer, type OutboxRow } from './lib/08-outbox.ts';

type Accident = 'crash before delivery' | 'crash after delivery' | 'refused' | 'late report';
const accident = fc.constantFrom<Accident>(
  'crash before delivery',
  'crash after delivery',
  'refused',
  'late report',
);

function take(row: OutboxRow, now: number): OutboxRow {
  const mine = claim(row, now, 3);
  assert.ok(mine);
  return mine;
}

test('with any accidents, each message has exactly one effect in the end', () => {
  fc.assert(
    fc.property(fc.array(fc.array(accident, { maxLength: 6 }), { maxLength: 5 }), (plans) => {
      let consumer: Consumer = { inbox: [], effects: 0 };
      let now = 0;
      for (const [id, plan] of plans.entries()) {
        let row: OutboxRow = newRow;
        for (const what of plan) {
          const mine = take(row, now);
          row = mine;
          if (what === 'refused') {
            row = settle(row, mine.token, false);
            continue;
          }
          if (what !== 'crash before delivery') consumer = consume(consumer, id);
          now += 3; // the lease ends
          if (what === 'late report') {
            const other = take(row, now);
            assert.equal(settle(other, mine.token, false), other);
            row = settle(other, other.token, false);
          }
        }
        const last = take(row, now);
        consumer = consume(consumer, id);
        row = settle(last, last.token, true);
        assert.equal(claim(row, now + 3, 3), undefined);
      }
      assert.equal(consumer.effects, plans.length);
    }),
  );
});

test('two relays do not get the same message during a lease', () => {
  const first = claim(newRow, 0, 3);
  assert.ok(first);
  assert.equal(claim(first, 2, 3), undefined);
  assert.equal(claim(first, 3, 3)?.token, 2);
});
