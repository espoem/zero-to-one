import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module, Scope, type Provider } from '@nestjs/common';
import { ModuleRef, NestFactory } from '@nestjs/core';
import fc from 'fast-check';
import { lifetimes, type Definition } from './lib/03-lifetimes.ts';

const definition = fc.record({
  declared: fc.constantFrom(undefined, undefined, 'per group' as const, 'per request' as const),
  needs: fc.uniqueArray(
    fc.nat(7).map((n) => `P${n}`),
    { maxLength: 3 },
  ),
});
/** Up to eight classes that may also need each other in a circle. */
const definitions = fc
  .array(definition, { minLength: 1, maxLength: 8 })
  .map((rows) => new Map<string, Definition>(rows.map((row, i) => [`P${i}`, row])))
  .map(
    (all) =>
      new Map([...all].map(([k, d]) => [k, { ...d, needs: d.needs.filter((n) => all.has(n)) }])),
  );

/** The slow way: collect everything that a class can reach, stopping at declared lifetimes. */
function search(all: ReadonlyMap<string, Definition>, name: string): string {
  const own = all.get(name)?.declared;
  if (own) return own;
  const found = new Set<string>();
  const seen = new Set<string>();
  const visit = (current: string): void => {
    if (seen.has(current)) return;
    seen.add(current);
    const { declared, needs } = all.get(current) ?? { needs: [] };
    if (declared) found.add(declared);
    else needs.forEach(visit);
  };
  visit(name);
  return ['per request', 'per group'].find((lifetime) => found.has(lifetime)) ?? 'shared';
}

test('the lifetimes are the same as those of a search from every class', () => {
  fc.assert(
    fc.property(definitions, (all) => {
      const result = lifetimes(all);
      for (const name of all.keys()) assert.equal(result.get(name), search(all, name));
    }),
    { numRuns: 1000 },
  );
});

test('Nest creates the same classes for each request', async () => {
  const property = fc.asyncProperty(definitions, async (all) => {
    const acyclic = new Map(
      [...all].map(([name, d]) => [name, { ...d, needs: d.needs.filter((n) => n < name) }]),
    );
    const providers = [...acyclic].map(([provide, { declared, needs }]): Provider => ({
      provide,
      useFactory: () => ({}),
      inject: [...needs],
      ...(declared && { scope: Scope.REQUEST, durable: declared === 'per group' }),
    }));
    @Module({ providers })
    class Example {}
    const context = await NestFactory.createApplicationContext(Example, {
      logger: false,
      abortOnError: false,
    });
    const reference = context.get(ModuleRef);
    for (const [name, lifetime] of lifetimes(acyclic)) {
      const scope = reference.introspect(name).scope;
      assert.equal(scope === Scope.REQUEST, lifetime !== 'shared');
    }
    await context.close();
  });
  await fc.assert(property, { numRuns: 50 });
});

test('one class that lives per request changes all classes above it', () => {
  const result = lifetimes(
    new Map<string, Definition>([
      ['Controller', { needs: ['Service'] }],
      ['Service', { needs: ['Logger', 'Repository'] }],
      ['Repository', { needs: [] }],
      ['Logger', { declared: 'per request', needs: [] }],
    ]),
  );
  assert.deepEqual(Object.fromEntries(result), {
    Controller: 'per request',
    Service: 'per request',
    Repository: 'shared',
    Logger: 'per request',
  });
});

test('a declared lifetime is not shortened by what the class needs', () => {
  const result = lifetimes(
    new Map<string, Definition>([
      ['Prices', { declared: 'per group', needs: ['User'] }],
      ['User', { declared: 'per request', needs: [] }],
    ]),
  );
  assert.equal(result.get('Prices'), 'per group');
});
