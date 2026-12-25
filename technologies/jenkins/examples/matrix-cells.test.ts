import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { matrixCells, type AxisRule } from './lib/matrix-cells.ts';

const axes = { OS: ['linux', 'mac', 'windows'], JDK: ['21', '25'] };

test('without an exclude, the number of cells is the product of the axes', () => {
  const sizes = fc.array(fc.integer({ min: 1, max: 4 }), { minLength: 1, maxLength: 4 });
  fc.assert(
    fc.property(sizes, (list) => {
      const generated = Object.fromEntries(
        list.map((size, index) => [`A${index}`, Array.from({ length: size }, (_, i) => `v${i}`)]),
      );
      const cells = matrixCells(generated);
      const product = list.reduce((left, right) => left * right, 1);
      assert.equal(cells.length, product);
      assert.equal(new Set(cells.map((cell) => JSON.stringify(cell))).size, product);
    }),
  );
});

test('an exclude removes only cells that match all of its axes', () => {
  const cells = matrixCells(axes, [
    [
      { axis: 'OS', values: ['mac'] },
      { axis: 'JDK', values: ['21'] },
    ],
  ]);
  assert.equal(cells.length, 5);
  assert.ok(cells.some((cell) => cell['OS'] === 'mac' && cell['JDK'] === '25'));
});

test('notValues excludes everything except the named values', () => {
  const only: AxisRule[][] = [
    [
      { axis: 'OS', values: ['linux'], not: true },
      { axis: 'JDK', values: ['21'] },
    ],
  ];
  const cells = matrixCells(axes, only).filter((cell) => cell['JDK'] === '21');
  assert.deepEqual(cells, [{ OS: 'linux', JDK: '21' }]);
});
