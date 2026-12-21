/**
 * SRE error-budget and multi-window multi-burn-rate alert mathematics for Module 08.
 */

export interface SloSpec {
  target: number; // e.g. 0.999 for 99.9%
  complianceWindowDays: number;
}

export interface BurnRateWindows {
  shortErrorRatio: number;
  longErrorRatio: number;
}

export interface BurnRateEvaluation {
  errorBudgetFraction: number;
  shortBurnRate: number;
  longBurnRate: number;
  shouldPage: boolean;
}

export function computeBurnRate(errorRatio: number, sloTarget: number): number {
  const errorBudgetFraction = 1 - sloTarget;
  if (errorBudgetFraction <= 0) return Number.POSITIVE_INFINITY;
  return errorRatio / errorBudgetFraction;
}

export function budgetConsumedFraction(
  burnRate: number,
  windowHours: number,
  complianceWindowDays: number,
): number {
  const totalWindowHours = complianceWindowDays * 24;
  return (burnRate * windowHours) / totalWindowHours;
}

export function evaluateMultiWindowBurnRate(
  windows: BurnRateWindows,
  slo: SloSpec,
  burnRateThreshold: number = 14.4,
): BurnRateEvaluation {
  const errorBudgetFraction = 1 - slo.target;
  const shortBurnRate = computeBurnRate(windows.shortErrorRatio, slo.target);
  const longBurnRate = computeBurnRate(windows.longErrorRatio, slo.target);
  return {
    errorBudgetFraction,
    shortBurnRate,
    longBurnRate,
    shouldPage: shortBurnRate >= burnRateThreshold && longBurnRate >= burnRateThreshold,
  };
}
