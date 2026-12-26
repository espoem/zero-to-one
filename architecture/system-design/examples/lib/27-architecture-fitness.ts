/**
 * Module 01: an architecture rule as a check in CI, and a list of accepted old violations.
 */

export interface Import {
  from: string;
  to: string;
}

/** Returns "from -> to" for each import between modules that the rules do not allow. */
export function forbiddenImports(
  imports: readonly Import[],
  allowed: ReadonlyMap<string, readonly string[]>,
): string[] {
  const violations = imports
    .filter(({ from, to }) => from !== to && !allowed.get(from)?.includes(to))
    .map(({ from, to }) => `${from} -> ${to}`);
  return [...new Set(violations)].sort();
}

/**
 * Compares the violations with the accepted ones. `added` must fail the build.
 * `resolved` must leave the list, so that the same violation cannot come back.
 */
export function compareWithBaseline(
  violations: readonly string[],
  baseline: readonly string[],
): { added: string[]; resolved: string[] } {
  return {
    added: violations.filter((violation) => !baseline.includes(violation)),
    resolved: baseline.filter((violation) => !violations.includes(violation)),
  };
}

/** Months until the repair of a debt has saved as much work as it cost. */
export function repaymentMonths(debt: {
  repairDays: number;
  extraDaysPerChange: number;
  changesPerMonth: number;
}): number {
  return debt.repairDays / (debt.extraDaysPerChange * debt.changesPerMonth);
}
