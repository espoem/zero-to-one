import assert from 'node:assert/strict';
import { test } from 'node:test';
import { RollingUpgrade } from './lib/13-rolling-upgrade.ts';

function upgraded(count: number): RollingUpgrade {
  const set = new RollingUpgrade(3, 8);
  for (let id = 0; id < count; id += 1) {
    assert.ok(set.stop(id) && set.start(id, 9));
  }
  return set;
}

test('members of both versions work together', () => {
  const versions = upgraded(1).members.map(({ version }) => version);
  assert.deepEqual(versions, [9, 8, 8]);
});

test('a second member cannot stop while the first one is down', () => {
  const set = new RollingUpgrade(3, 8);
  assert.equal(set.stop(0), true);
  assert.equal(set.stop(1), false);
});

test('the new format must wait for the last member', () => {
  assert.equal(upgraded(2).setFormat(9), false);
  assert.equal(upgraded(3).setFormat(9), true);
});

test('a stopped member with the old version also blocks the new format', () => {
  const set = upgraded(2);
  set.stop(2);
  assert.equal(set.setFormat(9), false);
});

test('the way back is open until the format changes', () => {
  const set = upgraded(3);
  set.stop(0);
  assert.equal(set.start(0, 8), true);
  assert.ok(set.stop(0) && set.start(0, 9) && set.setFormat(9));
  set.stop(0);
  assert.equal(set.start(0, 8), false);
});

test('a version cannot be skipped', () => {
  const set = new RollingUpgrade(3, 7);
  set.stop(0);
  assert.equal(set.start(0, 9), false);
});
