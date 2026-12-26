import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  compareWithBaseline,
  forbiddenImports,
  repaymentMonths,
} from './lib/27-architecture-fitness.ts';

describe('Module 01: a decision that the build can check', () => {
  const allowed = new Map([
    ['orders', ['billing-port']],
    ['billing', ['billing-port']],
  ]);

  it('an import around the port is a violation, and the port itself is not', () => {
    const imports = [
      { from: 'orders', to: 'orders' },
      { from: 'orders', to: 'billing-port' },
      { from: 'orders', to: 'billing' },
      { from: 'orders', to: 'billing' },
      { from: 'billing-port', to: 'billing' },
    ];
    assert.deepEqual(forbiddenImports(imports, allowed), [
      'billing-port -> billing',
      'orders -> billing',
    ]);
  });

  it('a module without a rule may import nothing', () => {
    assert.deepEqual(forbiddenImports([{ from: 'reports', to: 'orders' }], allowed), [
      'reports -> orders',
    ]);
  });

  it('a constant number of violations hides a new one, and the baseline shows it', () => {
    const before = ['orders -> billing', 'reports -> orders'];
    const after = ['orders -> billing', 'orders -> shipping'];
    assert.equal(before.length, after.length);
    assert.deepEqual(compareWithBaseline(after, before), {
      added: ['orders -> shipping'],
      resolved: ['reports -> orders'],
    });
  });

  it('the same debt is urgent in busy code and harmless in quiet code', () => {
    const debt = { repairDays: 12, extraDaysPerChange: 0.5 };
    assert.equal(repaymentMonths({ ...debt, changesPerMonth: 6 }), 4);
    assert.equal(repaymentMonths({ ...debt, changesPerMonth: 1 / 6 }), 144);
    assert.equal(repaymentMonths({ ...debt, changesPerMonth: 0 }), Infinity);
  });
});
