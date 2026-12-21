// Tests for the per-file refcounted atom registry modelled by the TLA-ts spec
// examples/tla/10-atom-registry.tla.ts (Module 10).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ProjectAtomRegistry } from '../lib/10-atom-registry.ts';

test('ProjectAtomRegistry keeps shared atoms active and removes stale atoms on replace', () => {
  const registry = new ProjectAtomRegistry();
  registry.replaceFile('a', ['p_4', 'c_red.500']);
  registry.replaceFile('b', ['p_4', 'bg_blue.500']);
  assert.deepEqual(registry.activeAtoms(), ['bg_blue.500', 'c_red.500', 'p_4']);
  assert.equal(registry.refCount('p_4'), 2);

  // Replacing a drops its unique atom and decrements the shared one.
  registry.replaceFile('a', ['fs_sm']);
  assert.equal(registry.isActive('c_red.500'), false);
  assert.equal(registry.refCount('p_4'), 1);
  assert.equal(registry.isActive('p_4'), true);
  assert.deepEqual(registry.atomsOf('a'), ['fs_sm']);
  assert.deepEqual(registry.activeAtoms(), ['bg_blue.500', 'fs_sm', 'p_4']);

  // Removing a file cannot drop atoms still referenced by another file.
  registry.removeFile('a');
  assert.equal(registry.isActive('fs_sm'), false);
  assert.equal(registry.isActive('p_4'), true);
  assert.deepEqual(registry.activeAtoms(), ['bg_blue.500', 'p_4']);
});
