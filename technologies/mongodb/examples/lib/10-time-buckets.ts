/** One measurement: the source, the time in seconds, and the type of each field. */
export interface Measurement {
  readonly meta: string;
  readonly time: number;
  readonly types: Readonly<Record<string, string>>;
}

export interface TimeBucket {
  readonly meta: string;
  readonly from: number;
  readonly types: Readonly<Record<string, string>>;
  readonly count: number;
}

const MAX_COUNT = 1000;

function fits(bucket: TimeBucket, { time, types }: Measurement, span: number): boolean {
  const inTime = time >= bucket.from && time < bucket.from + span;
  const sameTypes = Object.entries(types).every(
    ([field, type]) => (bucket.types[field] ?? type) === type,
  );
  return inTime && sameTypes && bucket.count < MAX_COUNT;
}

/** Puts measurements into buckets, as a time series collection does. The span is in seconds. */
export function pack(
  measurements: readonly Measurement[],
  span: number,
  rounding = 60,
): TimeBucket[] {
  const closed: TimeBucket[] = [];
  const open = new Map<string, TimeBucket>();
  for (const measurement of measurements) {
    // invariant: each source has at most one open bucket, and all counts add up to the read measurements
    const { meta, time, types } = measurement;
    let bucket = open.get(meta);
    if (bucket !== undefined && !fits(bucket, measurement, span)) {
      closed.push(bucket);
      bucket = undefined;
    }
    bucket ??= { meta, from: Math.floor(time / rounding) * rounding, types: {}, count: 0 };
    open.set(meta, {
      ...bucket,
      types: { ...bucket.types, ...types },
      count: bucket.count + 1,
    });
  }
  return [...closed, ...open.values()];
}
