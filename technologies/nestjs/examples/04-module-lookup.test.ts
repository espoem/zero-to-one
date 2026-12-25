import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import fc from 'fast-check';
import { findOwner, type ModuleShape } from './lib/04-module-lookup.ts';

const row = fc.record({
  provides: fc.boolean(),
  exports: fc.boolean(),
  imports: fc.uniqueArray(fc.nat(6), { maxLength: 4 }),
  passesOn: fc.uniqueArray(fc.nat(6), { maxLength: 4 }),
});
/** Modules M0, M1, … where each one can import only modules with a smaller number. */
const applications = fc.array(row, { minLength: 1, maxLength: 7 }).map(
  (rows) =>
    new Map(
      rows.map(({ provides, exports, imports, passesOn }, i): [string, ModuleShape] => {
        const known = imports.filter((n) => n < i);
        return [
          `M${i}`,
          {
            provides: provides ? ['T'] : [],
            exports: [
              ...(provides && exports ? ['T'] : []),
              ...known.filter((n) => passesOn.includes(n)).map((n) => `M${n}`),
            ],
            imports: known.map((n) => `M${n}`),
          },
        ];
      }),
    ),
);

const noModule: ModuleShape = { provides: [], imports: [], exports: [] };

/** All owners that a module can see, in the order of the paths. */
function visible(modules: ReadonlyMap<string, ModuleShape>, user: string, first = true): string[] {
  const { imports, exports } = modules.get(user) ?? noModule;
  return imports
    .filter((name) => first || exports.includes(name))
    .flatMap((name): string[] => [
      ...(modules.get(name)?.exports.includes('T') ? [name] : []),
      ...visible(modules, name, false),
    ]);
}

test('the owner is the first one that a walk over all paths finds', () => {
  fc.assert(
    fc.property(applications, (modules) => {
      for (const [name, shape] of modules) {
        const expected = shape.provides.length > 0 ? name : visible(modules, name)[0];
        assert.equal(findOwner(modules, name, 'T'), expected);
      }
    }),
    { numRuns: 1000 },
  );
});

test('Nest injects the provider of the same module', async () => {
  const property = fc.asyncProperty(applications, async (modules) => {
    const classes = new Map<string, new () => object>();
    for (const [name, shape] of modules) {
      @Module({
        imports: shape.imports.flatMap((other) => classes.get(other) ?? []),
        exports: shape.exports.map((other) => classes.get(other) ?? other),
        providers: [
          ...shape.provides.map((provide) => ({ provide, useValue: name })),
          {
            provide: `seen by ${name}`,
            inject: [{ token: 'T', optional: true }],
            useFactory: (owner?: string) => ({ owner }),
          },
        ],
      })
      class Example {}
      classes.set(name, Example);
    }
    const context = await NestFactory.createApplicationContext(
      { module: class Root {}, imports: [...classes.values()] },
      { logger: false, abortOnError: false },
    );
    for (const name of modules.keys()) {
      const seen = context.get<{ owner?: string }>(`seen by ${name}`, { strict: false });
      assert.equal(seen.owner, findOwner(modules, name, 'T'));
    }
    await context.close();
  });
  await fc.assert(property, { numRuns: 50 });
});

test('modules that import each other do not lead to an endless search', () => {
  const modules = new Map<string, ModuleShape>([
    ['Rooms', { provides: [], exports: ['Bookings'], imports: ['Bookings'] }],
    ['Bookings', { provides: [], exports: ['Rooms'], imports: ['Rooms'] }],
  ]);
  assert.equal(findOwner(modules, 'Rooms', 'T'), undefined);
});
