import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isTruthy, looseEquals } from './lib/expressions.ts';

test('strings are compared without case', () => {
  assert.ok(looseEquals('Main', 'main'));
});

test('an empty string, null and false are equal to zero', () => {
  for (const value of ['', null, false]) assert.ok(looseEquals(value, 0));
  assert.ok(looseEquals('', null));
});

test('the text true is not equal to the boolean true', () => {
  assert.equal(looseEquals('true', true), false);
  assert.ok(looseEquals('true', 'true'));
});

test('the output false is true in an if', () => {
  assert.ok(isTruthy('false'));
  assert.equal(isTruthy(''), false);
  assert.equal(isTruthy(Number.NaN), false);
});
