// The Python service reads the same examples in examples/python/test_contract.py.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { orderMessage, readStockMessage } from './orders/contract.ts';
import { newOrder } from './orders/orders.ts';

const file = join(import.meta.dirname, '..', 'contracts', 'events.json');
const { orders, stock } = JSON.parse(readFileSync(file, 'utf8'));
const read = (event: unknown) => readStockMessage(JSON.stringify(event));

test('this service reads every example of the stock events', () => {
  for (const event of stock.accepted) assert.equal(read(event)?.type, event.type);
});

test('negative: a type that nobody knows is ignored, and a broken event is refused', () => {
  for (const event of stock.ignored) assert.equal(read(event), null);
  for (const event of stock.refused) assert.throws(() => read(event), JSON.stringify(event));
  assert.throws(() => readStockMessage('not JSON'));
});

test('the events that this service sends follow the contract', () => {
  for (const event of orders.accepted) assert.ok(orderMessage.safeParse(event).success);
  for (const event of orders.refused) assert.ok(!orderMessage.safeParse(event).success);
});

test('negative: an order with a text that PostgreSQL cannot store is wrong input, not a failure', () => {
  const order = (customer: string, sku: string) =>
    newOrder.safeParse({ customer, items: [{ sku, quantity: 1, priceCents: 0 }] }).success;
  assert.ok(order('Žofie 🛒', 'lamp'));
  for (const wrong of ['a\0b', 'a\ud800']) {
    assert.ok(!order(wrong, 'lamp'));
    assert.ok(!order('ada', wrong));
  }
});
