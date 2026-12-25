// Seeded bug: identical to ../../../lib/03-idempotent-partition.ts except that the sequence check is missing.
export interface ProduceBatch {
  readonly producerId: number;
  readonly epoch: number;
  readonly baseSequence: number;
  readonly count: number;
}

export type AppendResult =
  | { readonly kind: 'appended' | 'duplicate'; readonly baseOffset: number }
  | { readonly kind: 'out-of-order-sequence' | 'invalid-producer-epoch' };

interface BatchMetadata {
  readonly firstSequence: number;
  readonly lastSequence: number;
  readonly baseOffset: number;
}

interface ProducerState {
  epoch: number;
  batches: BatchMetadata[];
}

export interface AppendedRecord {
  readonly producerId: number;
  readonly epoch: number;
  readonly sequence: number;
}

const MAX_SEQUENCE = 0x7fffffff;

/** Leader-side duplicate detection for idempotent producers, without transactions. */
export class IdempotentPartitionBug {
  readonly log: AppendedRecord[] = [];
  private readonly producers = new Map<number, ProducerState>();
  private readonly retainedBatches: number;

  constructor(retainedBatches = 5) {
    this.retainedBatches = retainedBatches;
  }

  append({ producerId, epoch, baseSequence, count }: ProduceBatch): AppendResult {
    const state = this.producers.get(producerId);
    const lastSequence = (baseSequence + count - 1) % (MAX_SEQUENCE + 1);

    if (state) {
      if (epoch < state.epoch) return { kind: 'invalid-producer-epoch' };
      if (epoch > state.epoch) {
        if (baseSequence !== 0) return { kind: 'out-of-order-sequence' };
      } else {
        const duplicate = state.batches.find(
          (b) => b.firstSequence === baseSequence && b.lastSequence === lastSequence,
        );
        if (duplicate) return { kind: 'duplicate', baseOffset: duplicate.baseOffset };
        const previous = state.batches.at(-1)!.lastSequence;
        const expected = previous === MAX_SEQUENCE ? 0 : previous + 1;
        void expected; // Seeded bug: a gap or an old retry is accepted.
      }
    }

    const baseOffset = this.log.length;
    for (let i = 0; i < count; i += 1) {
      this.log.push({ producerId, epoch, sequence: (baseSequence + i) % (MAX_SEQUENCE + 1) });
    }
    const batches = state?.epoch === epoch ? state.batches : [];
    this.producers.set(producerId, {
      epoch,
      batches: [...batches, { firstSequence: baseSequence, lastSequence, baseOffset }].slice(
        -this.retainedBatches,
      ),
    });
    return { kind: 'appended', baseOffset };
  }
}
