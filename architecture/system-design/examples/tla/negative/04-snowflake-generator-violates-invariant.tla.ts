// Seeded-bug spec: mutant violates snowflakeIdsStrictlyIncreasing with a seeded bug, so exit 12 is expected.
// Bounds: nodeId 1, epoch 0, clock at 0, at most 3 nextId calls (optional +1 ms advance), at most 4 steps.
// Unmodeled: sequence rollover over 4096 ids, backward clock tolerance, multiple nodeIds, and NTP jumps.
// Implementation: architecture/system-design/examples/lib/system-design-models.ts (FakeClock, SnowflakeGenerator).
import { FakeClock } from '../../lib/system-design-models.ts';
import { SnowflakeGenerator } from './mutants/snowflake-generator-bug.ts';

const clock = new FakeClock(0);
const generator = new SnowflakeGenerator({ nodeId: 1, clock, epochMs: 0 });
let steps = 0;
let havePrev = false;
let prevId = 0n;
let violation = false;

export const nextId = () => {
  if (steps >= 3) return;
  const id = generator.nextId();
  if (havePrev && id <= prevId) violation = true;
  prevId = id;
  havePrev = true;
  steps += 1;
};

export const advanceClock = (ms: 0 | 1) => {
  if (steps >= 3) return;
  clock.advance(ms);
  steps += 1;
};

// Invariant: [Module 04 §5.3](../../../modules/04-api-design-data-modeling-and-id-generation.md#53-twitter-snowflake-layout)
// Generated Snowflake ids are strictly increasing across same-millisecond and advancing-clock calls.
export const snowflakeIdsStrictlyIncreasing = (): boolean => !violation;
