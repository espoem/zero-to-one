import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  budgetConsumedFraction,
  computeBurnRate,
  evaluateMultiWindowBurnRate,
} from './lib/08-sre-models.ts';

describe('SRE Error Budget and Multi-Window Burn-Rate Alerting Engine', () => {
  const slo = { target: 0.999, complianceWindowDays: 30 };

  it('A 14.4x burn rate over one hour consumes 2% of a 30-day error budget', () => {
    // 99.9% SLO allows 0.001 error ratio; 0.0144 / 0.001 = 14.4x burn rate.
    const burnRate = computeBurnRate(0.0144, 0.999);
    assert.ok(Math.abs(burnRate - 14.4) < 1e-9);

    const consumed = budgetConsumedFraction(14.4, 1, 30);
    assert.ok(Math.abs(consumed - 0.02) < 1e-12);
  });

  it('Multi-window alert fires only when both short and long windows exceed the burn-rate threshold', () => {
    const fastBurn = evaluateMultiWindowBurnRate(
      { shortErrorRatio: 0.02, longErrorRatio: 0.02 },
      slo,
    );
    assert.equal(fastBurn.shouldPage, true);

    const slowWindow = evaluateMultiWindowBurnRate(
      { shortErrorRatio: 0.02, longErrorRatio: 0.003 },
      slo,
    );
    assert.equal(slowWindow.shouldPage, false);
  });

  it('Transient short-window spike without long-window confirmation does not page', () => {
    const transient = evaluateMultiWindowBurnRate(
      { shortErrorRatio: 0.05, longErrorRatio: 0.0015 },
      slo,
    );

    assert.equal(transient.shouldPage, false);
    assert.ok(transient.shortBurnRate > 14.4);
    assert.ok(transient.longBurnRate < 14.4);
  });
});
