import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { advance, ImpossibleEvent, type OrderEvent, type OrderState } from './lib/order-saga.ts';

const states: OrderState[] = ['placed', 'reserved', 'refused', 'confirmed', 'cancelled'];
const events: OrderEvent[] = ['stock.reserved', 'stock.refused', 'paid', 'declined'];

test('the whole table: a step, a repetition or a mistake', () => {
  const cell = (state: OrderState, event: OrderEvent): string => {
    try {
      const step = advance(state, event);
      return step === null ? 'known' : [step.state, step.announce ?? '-'].join(' ');
    } catch (error) {
      assert.ok(error instanceof ImpossibleEvent);
      return 'mistake';
    }
  };
  assert.deepEqual(
    states.map((state) => events.map((event) => cell(state, event))),
    [
      ['reserved -', 'refused -', 'mistake', 'mistake'],
      ['known', 'mistake', 'confirmed order.confirmed', 'cancelled order.cancelled'],
      ['mistake', 'known', 'mistake', 'mistake'],
      ['known', 'mistake', 'known', 'mistake'],
      ['known', 'mistake', 'mistake', 'known'],
    ],
  );
});

test('property: repeating events that have already happened never changes an order', () => {
  const story = fc.constantFrom<OrderEvent[]>(
    ['stock.refused'],
    ['stock.reserved', 'paid'],
    ['stock.reserved', 'declined'],
  );
  fc.assert(
    fc.property(story, fc.array(fc.nat(), { maxLength: 20 }), (happened, repeats) => {
      let state: OrderState = 'placed';
      const announced: string[] = [];
      const seen: OrderEvent[] = [];
      const receive = (event: OrderEvent) => {
        const step = advance(state, event);
        if (step === null) return;
        state = step.state;
        if (step.announce !== null) announced.push(step.announce);
      };
      for (const event of happened) {
        receive(event);
        seen.push(event);
        const before: OrderState = state;
        for (const pick of repeats) receive(seen[pick % seen.length]!);
        assert.equal(state, before);
      }
      assert.ok(announced.length <= 1);
    }),
  );
});
