/**
 * Module 01 — executable proof of the `extends` resolution order used by configuration
 * merging (§2.4). Complements the compiler-fixture tests in `toolchain.test.ts`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveTsConfig, type TsConfigLike } from '../lib/01-tsconfig-resolution.ts';

test('extends merges compilerOptions per key and replaces files/include/exclude', () => {
  const configs: Record<string, TsConfigLike> = {
    base: {
      compilerOptions: { strict: false, noEmit: true, module: 'esnext' },
      include: ['src/**/*'],
      exclude: ['dist'],
    },
    leaf: {
      extends: './base.json',
      compilerOptions: { strict: true, noUncheckedIndexedAccess: true },
      include: ['app/**/*'],
    },
  };
  const resolved = resolveTsConfig(configs['leaf']!, (spec) => {
    const found = configs[spec.replace('./', '').replace('.json', '')];
    assert.ok(found, `missing ${spec}`);
    return found;
  });
  assert.deepEqual(resolved.compilerOptions, {
    strict: true,
    noEmit: true,
    module: 'esnext',
    noUncheckedIndexedAccess: true,
  });
  assert.deepEqual(resolved.include, ['app/**/*']);
  assert.deepEqual(resolved.exclude, ['dist']);
});

test('extends arrays apply left to right and reject cycles', () => {
  const configs: Record<string, TsConfigLike> = {
    first: { compilerOptions: { target: 'es2022', strict: false } },
    second: { compilerOptions: { strict: true, lib: ['es2023'] } },
    leaf: { extends: ['first', 'second'], compilerOptions: { target: 'esnext' } },
    loopA: { extends: 'loopB' },
    loopB: { extends: 'loopA' },
  };
  const load = (spec: string): TsConfigLike => {
    const found = configs[spec];
    assert.ok(found, `missing ${spec}`);
    return found;
  };
  const resolved = resolveTsConfig(configs['leaf']!, load);
  assert.deepEqual(resolved.compilerOptions, {
    target: 'esnext',
    strict: true,
    lib: ['es2023'],
  });
  assert.throws(() => resolveTsConfig(configs['loopA']!, load), /Circular tsconfig extends/);
});
