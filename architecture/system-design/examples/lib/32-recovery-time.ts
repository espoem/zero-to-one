/** Minutes on one clock, for example since midnight. */
export interface IncidentTimes {
  started: number;
  detected: number;
  declared: number;
  mitigated: number;
  resolved: number;
}

export interface RecoverySegments {
  detect: number;
  declare: number;
  mitigate: number;
  repair: number;
  /** From the start to the mitigation: the time in which users were affected. */
  impact: number;
}

export function recoverySegments(times: IncidentTimes): RecoverySegments {
  const { started, detected, declared, mitigated, resolved } = times;
  const segments = {
    detect: detected - started,
    declare: declared - detected,
    mitigate: mitigated - declared,
    repair: resolved - mitigated,
  };
  if (Object.values(segments).some((minutes) => !(minutes >= 0))) {
    throw new RangeError('the times of an incident must not go back');
  }
  return { ...segments, impact: mitigated - started };
}

/** Small seeded generator (mulberry32), so that each run gives the same numbers. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

/**
 * Share of comparisons in which the mean recovery time falls by at least `drop` (0.1 = 10 %),
 * although both periods have the same distribution: log-normal with a median of 30 minutes.
 */
export function falseImprovementRate(
  incidentsPerPeriod: number,
  drop: number,
  spread = 1,
  rounds = 20_000,
  seed = 1,
): number {
  const random = seededRandom(seed);
  const duration = (): number => {
    const normal = Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    return 30 * Math.exp(spread * normal);
  };
  const mean = (): number => {
    let sum = 0;
    for (let i = 0; i < incidentsPerPeriod; i += 1) sum += duration();
    return sum / incidentsPerPeriod;
  };
  let improved = 0;
  for (let round = 0; round < rounds; round += 1) {
    const before = mean();
    if (mean() <= before * (1 - drop)) improved += 1;
  }
  return improved / rounds;
}
