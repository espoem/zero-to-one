// Faithful copy of ClockMovedBackwardsError and SnowflakeGenerator from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: nextId() never advances lastTimestampMs.

interface Clock {
  now(): number;
}

export class ClockMovedBackwardsError extends Error {
  readonly deltaMs: number;
  constructor(deltaMs: number) {
    super(`Clock moved backwards by ${deltaMs}ms`);
    this.name = 'ClockMovedBackwardsError';
    this.deltaMs = deltaMs;
  }
}

export class SnowflakeGenerator {
  private readonly epochMs: number;
  private readonly nodeId: bigint;
  private readonly clock: Clock;
  private readonly maxBackwardToleranceMs: number;
  private readonly onSequenceExhausted?: () => void;
  private lastTimestampMs = -1;
  private sequence = 0n;

  constructor(options: {
    nodeId: number;
    clock: Clock;
    epochMs?: number;
    maxBackwardToleranceMs?: number;
    onSequenceExhausted?: () => void;
  }) {
    if (options.nodeId < 0 || options.nodeId > 1023 || !Number.isInteger(options.nodeId)) {
      throw new RangeError('nodeId must be an integer in [0, 1023]');
    }
    this.nodeId = BigInt(options.nodeId);
    this.clock = options.clock;
    this.epochMs = options.epochMs ?? 1_700_000_000_000;
    this.maxBackwardToleranceMs = options.maxBackwardToleranceMs ?? 0;
    this.onSequenceExhausted = options.onSequenceExhausted;
  }

  nextId(): bigint {
    let now = this.clock.now();
    if (now < this.lastTimestampMs) {
      const delta = this.lastTimestampMs - now;
      if (delta > this.maxBackwardToleranceMs) {
        throw new ClockMovedBackwardsError(delta);
      }
      // Within tiny tolerance: pin logical timestamp to lastTimestampMs
      now = this.lastTimestampMs;
    }

    if (now === this.lastTimestampMs) {
      this.sequence = (this.sequence + 1n) & 0xfffn;
      if (this.sequence === 0n) {
        // Rolled over 4096 IDs within the same millisecond: wait for next ms
        if (this.onSequenceExhausted) {
          this.onSequenceExhausted();
        }
        now = this.clock.now();
        while (now <= this.lastTimestampMs) {
          if (now < this.lastTimestampMs) {
            throw new ClockMovedBackwardsError(this.lastTimestampMs - now);
          }
          if (!this.onSequenceExhausted) {
            throw new Error('Snowflake sequence exhausted within frozen millisecond');
          }
          this.onSequenceExhausted();
          now = this.clock.now();
        }
      }
    } else {
      this.sequence = 0n;
    }

    // Seeded bug: forgets to record lastTimestampMs, so repeated same-ms calls emit duplicates.
    const elapsed = BigInt(now - this.epochMs);
    return (elapsed << 22n) | (this.nodeId << 12n) | this.sequence;
  }
}
