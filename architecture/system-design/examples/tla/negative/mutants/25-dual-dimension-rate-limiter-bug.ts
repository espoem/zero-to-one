import type { DualLimiterConfig } from '../../../lib/reliable-ai-core.ts';

interface TenantWindowUsage {
  windowStartMs: number;
  requests: number;
  tokens: number;
  spendUsd: number;
}

// Seeded-bug mutant of DualDimensionRateLimiter: the USD budget ceiling is skipped.
export class DualDimensionRateLimiterBug {
  private readonly config: DualLimiterConfig;
  private readonly nowMs: () => number;
  private readonly usage = new Map<string, TenantWindowUsage>();
  private backendAvailable = true;

  constructor(config: DualLimiterConfig) {
    this.config = config;
    this.nowMs = config.nowMs ?? (() => 0);
  }

  public setBackendAvailable(available: boolean): void {
    this.backendAvailable = available;
  }

  public tryAcquire(args: {
    authenticatedTenantId: string;
    estimatedTokens: number;
    estimatedCostUsd: number;
  }): { allowed: boolean; reason?: string } {
    if (!this.backendAvailable) {
      // Fail-closed protects the wallet during Redis outage (vs fail-open unbounded spend)
      return { allowed: false, reason: 'LIMITER_BACKEND_UNAVAILABLE_FAIL_CLOSED' };
    }

    const now = this.nowMs();
    let bucket = this.usage.get(args.authenticatedTenantId);
    if (!bucket || now - bucket.windowStartMs >= this.config.windowMs) {
      bucket = { windowStartMs: now, requests: 0, tokens: 0, spendUsd: 0 };
      this.usage.set(args.authenticatedTenantId, bucket);
    }

    // All three checks happen atomically before mutating any counter
    if (bucket.requests + 1 > this.config.maxRequestsPerWindow) {
      return { allowed: false, reason: 'RPM_LIMIT_EXCEEDED' };
    }
    if (bucket.tokens + args.estimatedTokens > this.config.maxTokensPerWindow) {
      return { allowed: false, reason: 'TPM_LIMIT_EXCEEDED' };
    }
    // Seeded bug: the USD ceiling guard is unreachable.
    if (
      bucket.spendUsd + args.estimatedCostUsd > this.config.maxSpendUsdPerWindow + 1e-12 &&
      args.estimatedCostUsd < 0
    ) {
      return { allowed: false, reason: 'TENANT_USD_BUDGET_EXCEEDED' };
    }

    bucket.requests += 1;
    bucket.tokens += args.estimatedTokens;
    bucket.spendUsd += args.estimatedCostUsd;
    return { allowed: true };
  }
}
