import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findCache, type CacheEntry } from './lib/cache-lookup.ts';

const main = 'refs/heads/main';
const pull = 'refs/pull/7/merge';
const entry = (key: string, ref: string, created: number, version = 'v'): CacheEntry => ({
  key,
  ref,
  created,
  version,
});

test('the newest entry with the prefix is restored when the key is new', () => {
  const entries = [entry('npm-a', main, 1), entry('npm-b', main, 2)];
  const found = findCache(entries, {
    key: 'npm-c',
    restoreKeys: ['npm-'],
    version: 'v',
    refs: [pull, main],
  });
  assert.deepEqual(found, { entry: entries[1], hit: false });
});

test('a prefix match in the own branch comes before the exact key in main', () => {
  const entries = [entry('npm-c', main, 1), entry('npm-b', pull, 2)];
  const request = { key: 'npm-c', restoreKeys: ['npm-'], version: 'v', refs: [pull, main] };
  assert.equal(findCache(entries, request)?.entry.key, 'npm-b');
});

test('a run on main does not see the cache of a pull request', () => {
  const entries = [entry('npm-a', pull, 1)];
  assert.equal(findCache(entries, { key: 'npm-a', version: 'v', refs: [main] }), undefined);
});

test('the same key with another path is a miss', () => {
  const entries = [entry('npm-a', main, 1, 'path-1')];
  assert.equal(findCache(entries, { key: 'npm-a', version: 'path-2', refs: [main] }), undefined);
});
