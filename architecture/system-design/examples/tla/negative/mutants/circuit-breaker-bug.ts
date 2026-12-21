// Faithful copy of CircuitBreaker from architecture/system-design/examples/lib/25-circuit-breaker-and-recommendation-funnel.ts
// with one seeded bug: HALF_OPEN omits the maxHalfOpenProbes cap.
export type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

export interface BreakerConfig {
  failureThreshold: number;
  successThreshold: number;
  cooldownMs: number;
  maxHalfOpenProbes: number;
  probeTimeoutMs?: number;
}

export interface ProbePermit {
  id: number;
  generation: number;
  kind: 'normal' | 'probe';
  deadlineMs: number;
}

export interface ActivePermit extends ProbePermit {
  deadlineMs: number;
}

export function validateBreakerConfig(config: BreakerConfig): Required<BreakerConfig> {
  const probeTimeoutMs = config.probeTimeoutMs ?? 5_000;
  if (!Number.isInteger(config.failureThreshold) || config.failureThreshold < 1) {
    throw new RangeError('failureThreshold must be an integer >= 1');
  }
  if (!Number.isInteger(config.successThreshold) || config.successThreshold < 1) {
    throw new RangeError('successThreshold must be an integer >= 1');
  }
  if (!Number.isInteger(config.maxHalfOpenProbes) || config.maxHalfOpenProbes < 1) {
    throw new RangeError('maxHalfOpenProbes must be an integer >= 1');
  }
  if (!Number.isFinite(config.cooldownMs) || config.cooldownMs < 0) {
    throw new RangeError('cooldownMs must be finite and >= 0');
  }
  if (!Number.isFinite(probeTimeoutMs) || probeTimeoutMs <= 0) {
    throw new RangeError('probeTimeoutMs must be finite and > 0');
  }
  return { ...config, probeTimeoutMs };
}

export class CircuitBreaker {
  state: BreakerState = 'CLOSED';
  private readonly config: Required<BreakerConfig>;
  private consecutiveFailures = 0;
  private halfOpenSuccesses = 0;
  private openedAtMs = 0;
  private generation = 0;
  private nextPermitId = 1;
  private readonly active = new Map<number, ActivePermit>();

  constructor(config: BreakerConfig) {
    this.config = validateBreakerConfig(config);
  }

  get activeProbeCount(): number {
    let count = 0;
    for (const permit of this.active.values()) {
      if (permit.kind === 'probe') count += 1;
    }
    return count;
  }

  private reopen(nowMs: number): void {
    this.state = 'OPEN';
    this.openedAtMs = nowMs;
    this.halfOpenSuccesses = 0;
    this.generation += 1;
  }

  private expireProbes(nowMs: number): void {
    let expiredCurrentProbe = false;
    for (const [id, permit] of this.active) {
      if (permit.kind === 'probe' && permit.deadlineMs <= nowMs) {
        this.active.delete(id);
        if (this.state === 'HALF_OPEN' && permit.generation === this.generation) {
          expiredCurrentProbe = true;
        }
      }
    }
    if (expiredCurrentProbe) this.reopen(nowMs);
  }

  admit(nowMs: number): ProbePermit | null {
    this.expireProbes(nowMs);
    if (this.state === 'OPEN') {
      if (nowMs < this.openedAtMs + this.config.cooldownMs) return null;
      this.state = 'HALF_OPEN';
      this.halfOpenSuccesses = 0;
      this.generation += 1;
    }
    if (this.state === 'HALF_OPEN') {
      // Seeded bug: omits activeProbeCount >= maxHalfOpenProbes cap.
      const permit: ActivePermit = {
        id: this.nextPermitId++,
        generation: this.generation,
        kind: 'probe',
        deadlineMs: nowMs + this.config.probeTimeoutMs,
      };
      this.active.set(permit.id, permit);
      return permit;
    }
    const permit: ActivePermit = {
      id: this.nextPermitId++,
      generation: this.generation,
      kind: 'normal',
      deadlineMs: Number.POSITIVE_INFINITY,
    };
    this.active.set(permit.id, permit);
    return permit;
  }

  complete(permit: ProbePermit, nowMs: number, success: boolean): boolean {
    const active = this.active.get(permit.id);
    if (!active || active.generation !== permit.generation || active.kind !== permit.kind) {
      return false;
    }
    this.active.delete(permit.id);
    if (active.kind === 'normal') {
      if (this.state !== 'CLOSED' || active.generation !== this.generation) return true;
      if (success) {
        this.consecutiveFailures = 0;
      } else {
        this.consecutiveFailures += 1;
        if (this.consecutiveFailures >= this.config.failureThreshold) {
          this.reopen(nowMs);
        }
      }
      return true;
    }
    if (this.state !== 'HALF_OPEN' || active.generation !== this.generation) {
      return true;
    }
    if (success) {
      this.halfOpenSuccesses += 1;
      if (this.halfOpenSuccesses >= this.config.successThreshold) {
        this.state = 'CLOSED';
        this.consecutiveFailures = 0;
        this.halfOpenSuccesses = 0;
        this.generation += 1;
      }
    } else {
      this.reopen(nowMs);
    }
    return true;
  }
}
