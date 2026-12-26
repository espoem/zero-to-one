import assert from 'node:assert/strict';
import { test } from 'node:test';
import { total } from '../src/cart.js';

test('ten pieces of an item are cheaper', () => {
  assert.equal(total([{ price: 100, count: 9 }]), 900);
  assert.equal(total([{ price: 100, count: 10 }]), 900);
});
