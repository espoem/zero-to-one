export function allowedErrors(totalRequests: number, targetAvailability: number): number {
  return Math.round(totalRequests * (1 - targetAvailability));
}

export function remainingErrorBudget(
  totalRequests: number,
  targetAvailability: number,
  actualErrors: number,
): number {
  return allowedErrors(totalRequests, targetAvailability) - actualErrors;
}

export function errorBudgetPercentConsumed(
  totalRequests: number,
  targetAvailability: number,
  actualErrors: number,
): number {
  const allowed = allowedErrors(totalRequests, targetAvailability);
  return (actualErrors / allowed) * 100;
}

export function storageAfterMonths(
  dailyIngestGb: number,
  monthlyRatePerGb: number,
  months: number,
  retentionMonths: number,
): number {
  const activeStoredMonths = Math.min(months, retentionMonths);
  return dailyIngestGb * 30 * activeStoredMonths * monthlyRatePerGb;
}
