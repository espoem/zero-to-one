import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';

/**
 * Deterministic proofs for Instagram-corpus deltas in System Design:
 * 1) circuit-breaker state machine with permit tokens, generations, and probe deadlines (Module 08 §5.3),
 * 2) recommendation-feed funnel sizing and per-stage latency budget (Module 09 §7).
 */

type BreakerState = 'CLOSED' | 'OPEN' | 'HALF_OPEN';

interface BreakerConfig {
  failureThreshold: number;
  successThreshold: number;
  cooldownMs: number;
  maxHalfOpenProbes: number;
  probeTimeoutMs?: number;
}

interface ProbePermit {
  id: number;
  generation: number;
  kind: 'normal' | 'probe';
  deadlineMs: number;
}

interface ActivePermit extends ProbePermit {
  deadlineMs: number;
}

function validateBreakerConfig(config: BreakerConfig): Required<BreakerConfig> {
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

class CircuitBreaker {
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
      if (this.activeProbeCount >= this.config.maxHalfOpenProbes) return null;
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
      return false; // unknown, duplicate, or already-settled permit: idempotent no-op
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
      return true; // stale probe: releases its slot but cannot affect the current episode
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

describe('Circuit breaker state machine', () => {
  it('opens after threshold failures, rejects during cooldown, and closes after probes succeed', () => {
    const breaker = new CircuitBreaker({
      failureThreshold: 2,
      successThreshold: 2,
      cooldownMs: 1_000,
      maxHalfOpenProbes: 2,
    });
    const p1 = breaker.admit(0);
    assert.ok(p1);
    breaker.complete(p1, 10, false);
    assert.equal(breaker.state, 'CLOSED');
    const p2 = breaker.admit(20);
    assert.ok(p2);
    breaker.complete(p2, 30, false);
    assert.equal(breaker.state, 'OPEN');

    for (const t of [31, 500, 999, 1_029]) assert.equal(breaker.admit(t), null);
    assert.equal(breaker.state, 'OPEN');

    const probe1 = breaker.admit(1_030);
    assert.ok(probe1);
    assert.equal(breaker.state, 'HALF_OPEN');
    const probe2 = breaker.admit(1_031);
    assert.ok(probe2);
    assert.equal(breaker.admit(1_032), null);
    breaker.complete(probe1, 1_040, true);
    assert.equal(breaker.state, 'HALF_OPEN');
    breaker.complete(probe2, 1_050, false);
    assert.equal(breaker.state, 'OPEN');
    assert.equal(breaker.admit(2_049), null);
    const probe3 = breaker.admit(2_050);
    assert.ok(probe3);
    breaker.complete(probe3, 2_060, true);
    assert.equal(breaker.state, 'HALF_OPEN');
    const probe4 = breaker.admit(2_061);
    assert.ok(probe4);
    breaker.complete(probe4, 2_070, true);
    assert.equal(breaker.state, 'CLOSED');
  });

  it('permits are idempotent and unknown, duplicate, or stale completions cannot mutate state', () => {
    const breaker = new CircuitBreaker({
      failureThreshold: 2,
      successThreshold: 2,
      cooldownMs: 100,
      maxHalfOpenProbes: 2,
    });
    const p1 = breaker.admit(0);
    assert.ok(p1);
    assert.equal(breaker.complete(p1, 1, true), true);
    assert.equal(breaker.complete(p1, 2, true), false); // duplicate complete is ignored
    assert.equal(breaker.complete({ ...p1, id: 999 }, 3, false), false); // unknown permit ignored
    assert.equal(breaker.state, 'CLOSED');

    const f1 = breaker.admit(10);
    assert.ok(f1);
    breaker.complete(f1, 11, false);
    const f2 = breaker.admit(12);
    assert.ok(f2);
    breaker.complete(f2, 13, false);
    assert.equal(breaker.state, 'OPEN');

    const probeA = breaker.admit(113);
    assert.ok(probeA);
    const probeB = breaker.admit(114);
    assert.ok(probeB);
    breaker.complete(probeA, 120, true);
    assert.equal(breaker.state, 'HALF_OPEN');
    // Double-completing probeA must not count as a second success.
    assert.equal(breaker.complete(probeA, 121, true), false);
    assert.equal(breaker.state, 'HALF_OPEN');
    breaker.complete(probeB, 122, true);
    assert.equal(breaker.state, 'CLOSED');
  });

  it('keeps concurrent probes bounded across overlapping re-open generations and ignores stale success', () => {
    const breaker = new CircuitBreaker({
      failureThreshold: 1,
      successThreshold: 1,
      cooldownMs: 100,
      maxHalfOpenProbes: 2,
      probeTimeoutMs: 10_000,
    });
    const initial = breaker.admit(0);
    assert.ok(initial);
    breaker.complete(initial, 1, false);
    assert.equal(breaker.state, 'OPEN');

    const oldProbe = breaker.admit(101);
    assert.ok(oldProbe);
    const failingProbe = breaker.admit(102);
    assert.ok(failingProbe);
    breaker.complete(failingProbe, 103, false);
    assert.equal(breaker.state, 'OPEN');
    assert.equal(breaker.activeProbeCount, 1); // oldProbe from the prior episode still in flight

    const newProbe = breaker.admit(203);
    assert.ok(newProbe);
    assert.equal(breaker.activeProbeCount, 2);
    assert.equal(breaker.admit(204), null); // bound counts stale + current probes

    // Completing the stale probe releases its slot but must not count toward the new episode.
    breaker.complete(oldProbe, 205, true);
    assert.equal(breaker.state, 'HALF_OPEN');
    assert.equal(breaker.activeProbeCount, 1);
    const replacement = breaker.admit(206);
    assert.ok(replacement);
    breaker.complete(newProbe, 207, true);
    assert.equal(breaker.state, 'CLOSED');
    assert.equal(breaker.complete(replacement, 208, true), true); // stale probe completion releases slot
  });

  it('expires hung probes after probeTimeoutMs and rejects invalid configuration', () => {
    const breaker = new CircuitBreaker({
      failureThreshold: 1,
      successThreshold: 1,
      cooldownMs: 100,
      maxHalfOpenProbes: 1,
      probeTimeoutMs: 500,
    });
    const p = breaker.admit(0);
    assert.ok(p);
    breaker.complete(p, 1, false);

    const hung = breaker.admit(101);
    assert.ok(hung);
    assert.equal(breaker.admit(102), null);
    assert.equal(breaker.state, 'HALF_OPEN');

    assert.equal(breaker.admit(601), null); // expiry at 601 re-opens; cooldown starts
    assert.equal(breaker.state, 'OPEN');
    assert.equal(breaker.admit(700), null);
    const recovered = breaker.admit(701);
    assert.ok(recovered);
    assert.equal(breaker.state, 'HALF_OPEN');

    assert.throws(
      () =>
        new CircuitBreaker({
          failureThreshold: 0,
          successThreshold: 1,
          cooldownMs: 100,
          maxHalfOpenProbes: 1,
        }),
      RangeError,
    );
    assert.throws(
      () =>
        new CircuitBreaker({
          failureThreshold: 1,
          successThreshold: 1,
          cooldownMs: 100,
          maxHalfOpenProbes: 0,
        }),
      RangeError,
    );
    assert.throws(
      () =>
        new CircuitBreaker({
          failureThreshold: 1,
          successThreshold: 1,
          cooldownMs: -1,
          maxHalfOpenProbes: 1,
        }),
      RangeError,
    );
  });

  it('property: OPEN rejects every call strictly before cooldown expiry', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 5_000 }),
        fc.integer({ min: 0, max: 4_999 }),
        (failures, cooldownMs, elapsedRaw) => {
          const breaker = new CircuitBreaker({
            failureThreshold: failures,
            successThreshold: 1,
            cooldownMs,
            maxHalfOpenProbes: 1,
          });
          for (let i = 0; i < failures; i++) {
            const permit = breaker.admit(0);
            assert.ok(permit);
            breaker.complete(permit, 0, false);
          }
          assert.equal(breaker.state, 'OPEN');
          const elapsedBeforeCooldown = elapsedRaw % cooldownMs;
          assert.equal(breaker.admit(elapsedBeforeCooldown), null);
          assert.equal(breaker.state, 'OPEN');
        },
      ),
      { numRuns: 100 },
    );
  });

  it('property: HALF_OPEN never exceeds the probe bound including overlapping episodes', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 8 }),
        fc.integer({ min: 1, max: 5_000 }),
        (maxProbes, cooldownMs) => {
          const breaker = new CircuitBreaker({
            failureThreshold: 1,
            successThreshold: 2,
            cooldownMs,
            maxHalfOpenProbes: maxProbes,
            probeTimeoutMs: 1_000_000,
          });
          const first = breaker.admit(0);
          assert.ok(first);
          breaker.complete(first, 0, false);
          assert.equal(breaker.state, 'OPEN');
          let admitted = 0;
          for (let i = 0; i < maxProbes + 5; i++) {
            if (breaker.admit(cooldownMs + i)) admitted += 1;
            assert.ok(breaker.activeProbeCount <= maxProbes);
          }
          assert.equal(admitted, maxProbes);
          assert.equal(breaker.state, 'HALF_OPEN');
        },
      ),
      { numRuns: 100 },
    );
  });
});

interface FunnelSpec {
  catalogueItems: number;
  retrieve: number;
  preRank: number;
  rank: number;
  reRank: number;
  retrieveMs: number;
  preRankMs: number;
  rankMs: number;
  reRankMs: number;
  networkMs: number;
  latencyBudgetMs: number;
  minServeCandidates?: number;
}

const DEFAULT_FUNNEL: FunnelSpec = {
  catalogueItems: 10_000_000,
  retrieve: 1_000,
  preRank: 200,
  rank: 50,
  reRank: 20,
  retrieveMs: 60,
  preRankMs: 30,
  rankMs: 50,
  reRankMs: 30,
  networkMs: 20,
  latencyBudgetMs: 200,
};

function funnelStages(spec: FunnelSpec): number[] {
  return [spec.catalogueItems, spec.retrieve, spec.preRank, spec.rank, spec.reRank];
}

function validateFunnelSpec(spec: FunnelSpec): void {
  const stages = funnelStages(spec);
  if (stages.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('stage cardinalities must be finite and non-negative');
  }
  for (let i = 1; i < stages.length; i++) {
    if (stages[i]! > stages[i - 1]!) {
      throw new RangeError('stage cardinalities must be monotone non-increasing');
    }
  }
  const stageMs = [spec.retrieveMs, spec.preRankMs, spec.rankMs, spec.reRankMs, spec.networkMs];
  if (stageMs.some((value) => !Number.isFinite(value) || value < 0)) {
    throw new RangeError('stage budgets must be finite and non-negative');
  }
  if (!Number.isFinite(spec.latencyBudgetMs) || spec.latencyBudgetMs < 0) {
    throw new RangeError('latencyBudgetMs must be finite and non-negative');
  }
  if (funnelBudgetMs(spec) > spec.latencyBudgetMs) {
    throw new RangeError('sum of per-stage budget caps exceeds latencyBudgetMs');
  }
}

function funnelBudgetMs(spec: FunnelSpec): number {
  return spec.retrieveMs + spec.preRankMs + spec.rankMs + spec.reRankMs + spec.networkMs;
}

function funnelUnderfill(spec: FunnelSpec): number {
  const minServe = spec.minServeCandidates ?? 20;
  return Math.max(0, minServe - spec.reRank);
}

function feedQps(dailyActiveUsers: number, loadsPerUserPerDay: number): number {
  return (dailyActiveUsers * loadsPerUserPerDay) / 86_400;
}

describe('Recommendation feed funnel', () => {
  it('valid stages are monotone, stage-budget caps sum to 190 ms under a 200 ms cap, and QPS sizing matches', () => {
    validateFunnelSpec(DEFAULT_FUNNEL);
    const stages = funnelStages(DEFAULT_FUNNEL);
    for (let i = 1; i < stages.length; i++) assert.ok(stages[i]! <= stages[i - 1]!);
    assert.equal(stages[0], 10_000_000);
    assert.equal(stages.at(-1), 20);
    assert.equal(stages[2], 200);
    assert.equal(funnelBudgetMs(DEFAULT_FUNNEL), 190);
    assert.ok(funnelBudgetMs(DEFAULT_FUNNEL) <= DEFAULT_FUNNEL.latencyBudgetMs);

    const qps = feedQps(100_000_000, 20);
    assert.ok(Math.abs(qps - 23_148.148_148) < 0.001);
    assert.ok(Math.abs(qps * DEFAULT_FUNNEL.retrieve - 23_148_148.148) < 1);
    assert.ok(Math.abs(qps * DEFAULT_FUNNEL.preRank - 4_629_629.63) < 1);
    assert.equal(funnelUnderfill(DEFAULT_FUNNEL), 0);
  });

  it('rejects non-monotone, over-budget, and negative specs; reports shortfall for backfill planning', () => {
    assert.throws(() => validateFunnelSpec({ ...DEFAULT_FUNNEL, reRank: 300 }), RangeError);
    assert.throws(() => validateFunnelSpec({ ...DEFAULT_FUNNEL, retrieveMs: 160 }), RangeError);
    assert.throws(() => validateFunnelSpec({ ...DEFAULT_FUNNEL, networkMs: -1 }), RangeError);
    const starved = { ...DEFAULT_FUNNEL, reRank: 12 };
    validateFunnelSpec(starved);
    assert.equal(funnelUnderfill(starved), 8);
    assert.ok(funnelStages(starved).at(-1) === 12);
  });

  it('property: well-formed specs satisfy the accounting identity and stay within the stage-budget cap', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 40 }),
        fc.integer({ min: 1, max: 40 }),
        (reRank, dRank, dPre, dRetrieve, dCatalogue, rMs, pMs, rankMs, reMs, netMs) => {
          const spec: FunnelSpec = {
            catalogueItems: reRank + dRank + dPre + dRetrieve + dCatalogue,
            retrieve: reRank + dRank + dPre + dRetrieve,
            preRank: reRank + dRank + dPre,
            rank: reRank + dRank,
            reRank,
            retrieveMs: rMs,
            preRankMs: pMs,
            rankMs,
            reRankMs: reMs,
            networkMs: netMs,
            latencyBudgetMs: 200,
          };
          validateFunnelSpec(spec);
          const stages = funnelStages(spec);
          for (let i = 1; i < stages.length; i++) assert.ok(stages[i]! <= stages[i - 1]!);
          const budget = funnelBudgetMs(spec);
          assert.equal(budget, rMs + pMs + rankMs + reMs + netMs);
          assert.ok(budget >= 5 && budget <= 200);
          assert.equal(funnelUnderfill(spec), Math.max(0, 20 - reRank));
        },
      ),
      { numRuns: 100 },
    );
  });
});

interface TrainingEvent {
  key: string;
  eventTime: number;
  createdTime: number;
  weight: number;
}

function pointInTimeWeight(events: readonly TrainingEvent[], key: string, cutoff: number): number {
  let total = 0;
  for (const event of events) {
    if (event.key === key && event.eventTime <= cutoff && event.createdTime <= cutoff) {
      total += event.weight;
    }
  }
  return total;
}

function temporalSplit(
  events: readonly TrainingEvent[],
  threshold: number,
): { train: TrainingEvent[]; test: TrainingEvent[] } {
  return {
    train: events.filter((event) => event.eventTime < threshold),
    test: events.filter((event) => event.eventTime >= threshold),
  };
}

describe('Recommendation point-in-time features and temporal leakage', () => {
  it('future events and post-cutoff backfills cannot change a point-in-time feature snapshot', () => {
    const events: TrainingEvent[] = [
      { key: 'u1', eventTime: 10, createdTime: 10, weight: 1 },
      { key: 'u1', eventTime: 20, createdTime: 20, weight: 2 },
      { key: 'u1', eventTime: 35, createdTime: 35, weight: 4 },
      { key: 'u2', eventTime: 15, createdTime: 15, weight: 8 },
    ];
    assert.equal(pointInTimeWeight(events, 'u1', 20), 3);
    assert.equal(pointInTimeWeight(events, 'u1', 34), 3);
    assert.equal(pointInTimeWeight(events, 'u1', 35), 7);
    assert.equal(pointInTimeWeight(events, 'u2', 14), 0);

    const backfilled: TrainingEvent[] = [
      ...events,
      { key: 'u1', eventTime: 15, createdTime: 40, weight: 100 },
    ];
    assert.equal(
      pointInTimeWeight(backfilled, 'u1', 20),
      3,
      'old event time does not bypass the availability-time cutoff',
    );
    assert.equal(pointInTimeWeight(backfilled, 'u1', 40), 107);
  });

  it('temporal split keeps train strictly before test and property holds for arbitrary event streams', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            key: fc.constantFrom('u1', 'u2'),
            eventTime: fc.integer({ min: 0, max: 100 }),
            createdTime: fc.integer({ min: 0, max: 100 }),
            weight: fc.integer({ min: 0, max: 5 }),
          }),
          { minLength: 0, maxLength: 40 },
        ),
        fc.integer({ min: 0, max: 100 }),
        (events, threshold) => {
          const { train, test } = temporalSplit(events, threshold);
          assert.ok(train.every((event) => event.eventTime < threshold));
          assert.ok(test.every((event) => event.eventTime >= threshold));
          if (train.length > 0 && test.length > 0) {
            const maxTrain = Math.max(...train.map((event) => event.eventTime));
            const minTest = Math.min(...test.map((event) => event.eventTime));
            assert.ok(maxTrain < minTest);
          }
          const futureLeak: TrainingEvent = {
            key: 'u1',
            eventTime: threshold + 1,
            createdTime: threshold,
            weight: 9,
          };
          const backfillLeak: TrainingEvent = {
            key: 'u1',
            eventTime: threshold,
            createdTime: threshold + 1,
            weight: 9,
          };
          for (const key of ['u1', 'u2']) {
            const before = pointInTimeWeight(events, key, threshold);
            assert.equal(pointInTimeWeight([...events, futureLeak], key, threshold), before);
            assert.equal(pointInTimeWeight([...events, backfillLeak], key, threshold), before);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
