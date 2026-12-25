import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type CommandInfo, isAllowed, matches, Permissions } from './lib/12-access-rules.ts';

const get: CommandInfo = { categories: ['read', 'string', 'fast'], access: 'read' };
const set: CommandInfo = { categories: ['write', 'string', 'slow'], access: 'write' };
const keys: CommandInfo = { categories: ['read', 'keyspace', 'slow', 'dangerous'], access: 'read' };

test('the last matching rule decides about a command', () => {
  const allowed = (rules: string) => new Permissions(rules).allows('keys', keys, []);
  assert.equal(allowed('+@read'), true);
  assert.equal(allowed('+@read -@dangerous'), false);
  assert.equal(allowed('+@read -@dangerous +keys'), true);
  assert.equal(allowed('-@dangerous +@read'), true, 'the order matters');
  assert.equal(allowed(''), false, 'a new user may do nothing');
});

test('rules of two roles do not add up for one command', () => {
  const reader = new Permissions('~shop:* +@read');
  const writer = new Permissions('~cart:* +@write');
  const both = [reader, writer];
  assert.equal(isAllowed(both, 'get', get, ['shop:1']), true);
  assert.equal(isAllowed(both, 'set', set, ['cart:1']), true);
  assert.equal(isAllowed(both, 'set', set, ['shop:1']), false);
});

test('a rule can allow only reading of a key', () => {
  const user = [new Permissions('%R~price:* ~cart:* +@all')];
  assert.equal(isAllowed(user, 'get', get, ['price:1']), true);
  assert.equal(isAllowed(user, 'set', set, ['price:1']), false);
  assert.equal(isAllowed(user, 'set', set, ['cart:1']), true);
  assert.equal(isAllowed(user, 'mget', get, ['cart:1', 'secret']), false, 'every key counts');
});

test('one more role never takes a permission away', () => {
  const rule = fc.constantFrom('~a*', '~b?', '%R~*', '+@read', '-@slow', '+set', '-get', '+@all');
  const permissions = fc.array(rule).map((rules) => new Permissions(rules.join(' ')));
  fc.assert(
    fc.property(fc.array(permissions), permissions, (sets, extra) => {
      for (const [name, info] of Object.entries({ get, set, keys })) {
        for (const key of ['a', 'b1', 'c']) {
          if (isAllowed(sets, name, info, [key])) {
            assert.ok(isAllowed([...sets, extra], name, info, [key]));
          }
        }
      }
    }),
  );
});

test('the matcher agrees with a regular expression', () => {
  const text = fc.array(fc.constantFrom('a', 'b', ':'), { maxLength: 8 }).map((x) => x.join(''));
  const pattern = fc
    .array(fc.constantFrom('a', 'b', ':', '*', '?'), { maxLength: 8 })
    .map((x) => x.join(''));
  fc.assert(
    fc.property(pattern, text, (p, t) => {
      const expected = new RegExp(`^${p.replaceAll('*', '.*').replaceAll('?', '.')}$`).test(t);
      assert.equal(matches(p, t), expected);
    }),
  );
});
