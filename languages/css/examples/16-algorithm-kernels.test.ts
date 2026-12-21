import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { calculateSpecificity, formatSpecificity } from './lib/02-specificity.ts';
import { compareCascade, pickWinningDeclaration } from './lib/03-cascade-sort.ts';
import { clampValue, cssMod, cssRem, roundValue } from './lib/04-value-math.ts';
import { collapseMargins } from './lib/05-margin-collapse.ts';
import { distributeFlexGrow, distributeFlexShrink } from './lib/06-flex-distribute.ts';

describe('Module 02-06: Algorithm kernels', () => {
  it('computes the specificity matrix for modern functional pseudo-classes', () => {
    assert.equal(formatSpecificity(calculateSpecificity('h1')), '(0, 0, 1)');
    assert.equal(formatSpecificity(calculateSpecificity('h1.title')), '(0, 1, 1)');
    assert.equal(formatSpecificity(calculateSpecificity('#hero h1.title')), '(1, 1, 1)');
    assert.equal(
      formatSpecificity(calculateSpecificity('header[data-theme="dark"] .nav-link:hover')),
      '(0, 3, 1)',
    );
    assert.equal(formatSpecificity(calculateSpecificity(':is(#sidebar, .menu) a')), '(1, 0, 1)');
    assert.equal(formatSpecificity(calculateSpecificity(':where(#sidebar, .menu) a')), '(0, 0, 1)');
    assert.equal(formatSpecificity(calculateSpecificity('article:has(> img.hero)')), '(0, 1, 2)');
    assert.equal(
      formatSpecificity(calculateSpecificity(':is(.alert, #notification) p')),
      '(1, 0, 1)',
    );
    assert.equal(formatSpecificity(calculateSpecificity('div:has(> img)')), '(0, 0, 2)');
    assert.equal(formatSpecificity(calculateSpecificity('div:where(> img)')), '(0, 0, 1)');
  });

  it('orders selector specificity lexicographically regardless of class count', () => {
    const manyClasses = calculateSpecificity(
      `.${Array.from({ length: 500 }, () => 'a').join('.')}`,
    );
    const oneId = calculateSpecificity('#id');
    assert.ok(oneId[0] > manyClasses[0]);
    assert.ok(
      calculateSpecificity('#id') !== calculateSpecificity('.class'),
      'ID and class tuples must remain distinct',
    );
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 0, max: 20 }),
        (a, b, c) => {
          const ids = Array.from({ length: a }, () => '#x').join('');
          const classes = Array.from({ length: b }, () => '.y').join('');
          const types = Array.from({ length: c }, () => 'p').join(' ');
          const ident = [ids + classes, types].filter(Boolean).join(' ');
          const tuple = calculateSpecificity(ident);
          return tuple[0] === a && tuple[1] === b && tuple[2] === c;
        },
      ),
    );
  });

  it('resolves cascade tiers with layer order, unlayered precedence, and !important inversion', () => {
    const base = {
      origin: 'author' as const,
      inline: false,
      scopeProximity: 0,
      order: 0,
    };
    const layeredHigh = {
      ...base,
      important: false,
      layerIndex: 0,
      specificity: calculateSpecificity('#main .card.active'),
    };
    const laterLayerLow = {
      ...base,
      important: false,
      layerIndex: 1,
      specificity: calculateSpecificity('.u-blue'),
    };
    assert.equal(pickWinningDeclaration([layeredHigh, laterLayerLow]), laterLayerLow);

    const importantBase = {
      ...base,
      important: true,
      layerIndex: 0,
      specificity: calculateSpecificity('p'),
    };
    const importantOverride = {
      ...base,
      important: true,
      layerIndex: 1,
      specificity: calculateSpecificity('p'),
    };
    assert.equal(pickWinningDeclaration([importantBase, importantOverride]), importantBase);

    const unlayered = {
      ...base,
      important: false,
      layerIndex: null,
      specificity: calculateSpecificity('p'),
    };
    const layeredId = {
      ...base,
      important: false,
      layerIndex: 0,
      specificity: calculateSpecificity('#target'),
    };
    assert.equal(pickWinningDeclaration([unlayered, layeredId]), unlayered);
    assert.ok(compareCascade(unlayered, layeredId) > 0);
  });

  it('evaluates clamp, round, mod, and rem with CSS value semantics', () => {
    assert.equal(clampValue(100, 75, 300), 100);
    assert.equal(clampValue(100, 400, 300), 300);
    assert.equal(clampValue(100, 200, 300), 200);
    assert.equal(clampValue(300, 100, 100), 300, 'min wins when MIN > MAX');
    assert.equal(roundValue('nearest', 33.33, 8), 32);
    assert.equal(roundValue('up', 33.33, 8), 40);
    assert.equal(roundValue('down', 33.33, 8), 32);
    assert.equal(roundValue('to-zero', -33.33, 8), -32);
    assert.equal(cssMod(-1, 3), 2);
    assert.equal(cssRem(-1, 3), -1);
    fc.assert(
      fc.property(fc.integer({ min: -200, max: 200 }), (v) => {
        const clamped = clampValue(-50, v, 50);
        return clamped >= -50 && clamped <= 50;
      }),
    );
  });

  it('collapses adjoining margins by positive max, negative min, and mixed sum', () => {
    assert.equal(collapseMargins([20, 50]), 50);
    assert.equal(collapseMargins([-20, -50]), -50);
    assert.equal(collapseMargins([30, -10]), 20);
    assert.equal(collapseMargins([0]), 0);
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -100, max: 100 }), { maxLength: 8 }), (margins) => {
        const collapsed = collapseMargins(margins);
        const maxPositive = Math.max(0, ...margins);
        const minNegative = Math.min(0, ...margins);
        return collapsed === maxPositive + minNegative;
      }),
    );
  });

  it('distributes flex grow and weighted flex shrink space proportionally', () => {
    assert.deepEqual(distributeFlexGrow(300, [1, 2]), [100, 200]);
    assert.deepEqual(distributeFlexGrow(300, [0, 0]), [0, 0]);
    assert.deepEqual(distributeFlexGrow(-10, [1, 1]), [0, 0]);
    const shrink = distributeFlexShrink(
      [
        { basis: 400, shrink: 1 },
        { basis: 200, shrink: 2 },
      ],
      300,
    );
    assert.deepEqual(shrink, [150, 150]);
    assert.deepEqual(
      distributeFlexShrink(
        [
          { basis: 400, shrink: 1 },
          { basis: 200, shrink: 1 },
        ],
        300,
      ),
      [200, 100],
      'equal shrink factors still split by flex-basis weight',
    );
    assert.deepEqual(distributeFlexShrink([{ basis: 400, shrink: 1, minimum: 350 }], 300), [50]);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1000 }),
        fc.array(fc.integer({ min: 0, max: 10 }), { minLength: 1, maxLength: 8 }),
        (free, factors) => {
          const shares = distributeFlexGrow(free, factors);
          const sum = shares.reduce((acc, x) => acc + x, 0);
          const allNonNegative = shares.every((x) => x >= 0);
          if (factors.reduce((acc, x) => acc + x, 0) === 0) return allNonNegative && sum === 0;
          return allNonNegative && Math.abs(sum - free) < 1e-9;
        },
      ),
    );
  });
});
