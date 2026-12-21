import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  cudBreakEvenUtilization,
  effectiveHourlyCost,
  shouldCommitCud,
} from './lib/10-finops-models.ts';

describe('Committed Use Discount Break-Even Economics', () => {
  it('CUD break-even utilization equals one minus the discount rate', () => {
    assert.ok(Math.abs(cudBreakEvenUtilization(0.57) - 0.43) < 1e-12);
    assert.ok(Math.abs(cudBreakEvenUtilization(0.28) - 0.72) < 1e-12);
  });

  it('A 57% discount CUD is cheaper once utilization exceeds 43%', () => {
    const input = { utilizationFraction: 0.5, retailHourlyRate: 2, discountRate: 0.57 };

    const onDemand = effectiveHourlyCost(input, 'ON_DEMAND');
    const cud = effectiveHourlyCost(input, 'CUD');

    assert.equal(onDemand, 1);
    assert.ok(cud < onDemand);
    assert.equal(shouldCommitCud(input), true);
  });

  it('On-demand is cheaper below the break-even utilization threshold', () => {
    const input = { utilizationFraction: 0.3, retailHourlyRate: 2, discountRate: 0.57 };

    const onDemand = effectiveHourlyCost(input, 'ON_DEMAND');
    const cud = effectiveHourlyCost(input, 'CUD');

    assert.equal(onDemand, 0.6);
    assert.ok(onDemand < cud);
    assert.equal(shouldCommitCud(input), false);
  });
});
