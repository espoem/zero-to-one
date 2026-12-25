import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { creationOrder } from './lib/01-creation-order.ts';

/** Classes C0, C1, … that only need classes with a smaller number: no circle is possible. */
const acyclic = fc
  .array(fc.array(fc.nat(9), { maxLength: 3 }), { maxLength: 10 })
  .map(
    (rows) =>
      new Map(
        rows.map((row, i) => [`C${i}`, row.filter((need) => need < i).map((need) => `C${need}`)]),
      ),
  );

test('every class comes after the classes that it needs, exactly once', () => {
  fc.assert(
    fc.property(acyclic, (dependencies) => {
      const order = creationOrder(new Map([...dependencies].reverse()));
      assert.equal(order.length, dependencies.size);
      assert.deepEqual(new Set(order), new Set(dependencies.keys()));
      for (const [name, needs] of dependencies) {
        for (const need of needs) assert.ok(order.indexOf(need) < order.indexOf(name));
      }
    }),
  );
});

test('a circle is reported with its path', () => {
  const dependencies = new Map([
    ['App', ['Orders']],
    ['Orders', ['Payments']],
    ['Payments', ['Orders']],
  ]);
  assert.throws(() => creationOrder(dependencies), /circular: Orders -> Payments -> Orders$/);
});

test('a class that nobody registered is reported with the way to it', () => {
  assert.throws(() => creationOrder(new Map([['App', ['Mail']]])), /unknown: App -> Mail$/);
});
