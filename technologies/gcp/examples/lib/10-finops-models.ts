/**
 * Committed Use Discount break-even economics for Module 10.
 */

export type PricingStrategy = 'ON_DEMAND' | 'CUD';

export interface CommitmentInput {
  utilizationFraction: number; // fraction of hours the workload runs, 0..1
  retailHourlyRate: number;
  discountRate: number; // e.g. 0.57 for a 57% discount
}

export function cudBreakEvenUtilization(discountRate: number): number {
  if (discountRate < 0 || discountRate >= 1) {
    throw new Error('discountRate must be in [0, 1)');
  }
  return 1 - discountRate;
}

export function effectiveHourlyCost(input: CommitmentInput, strategy: PricingStrategy): number {
  if (strategy === 'ON_DEMAND') {
    return input.utilizationFraction * input.retailHourlyRate;
  }
  return input.retailHourlyRate * (1 - input.discountRate);
}

export function shouldCommitCud(input: CommitmentInput): boolean {
  return input.utilizationFraction > cudBreakEvenUtilization(input.discountRate);
}
