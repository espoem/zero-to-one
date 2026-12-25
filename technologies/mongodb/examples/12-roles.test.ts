import assert from 'node:assert/strict';
import { test } from 'node:test';
import { allowed, type Role } from './lib/12-roles.ts';

const roles = new Map<string, Role>([
  [
    'orderReader',
    { privileges: [{ db: 'shop', collection: 'orders', actions: ['find'] }], inherits: [] },
  ],
  [
    'orderWriter',
    {
      privileges: [{ db: 'shop', collection: 'orders', actions: ['insert'] }],
      inherits: ['orderReader'],
    },
  ],
  ['readAll', { privileges: [{ db: '', collection: '', actions: ['find'] }], inherits: [] }],
  ['circle', { privileges: [], inherits: ['circle', 'orderReader'] }],
]);
const orders = { db: 'shop', collection: 'orders' };

test('without a role nothing is allowed', () => {
  assert.equal(allowed(roles, [], 'find', orders), false);
});

test('a role allows only its actions in its place', () => {
  assert.equal(allowed(roles, ['orderReader'], 'find', orders), true);
  assert.equal(allowed(roles, ['orderReader'], 'remove', orders), false);
  assert.equal(allowed(roles, ['orderReader'], 'find', { ...orders, collection: 'users' }), false);
});

test('a role has the rights of the roles that it inherits', () => {
  assert.equal(allowed(roles, ['orderWriter'], 'find', orders), true);
  assert.equal(allowed(roles, ['circle'], 'find', orders), true);
});

test('a narrow role does not limit a wide one', () => {
  const users = { db: 'shop', collection: 'users' };
  assert.equal(allowed(roles, ['orderReader', 'readAll'], 'find', users), true);
});
