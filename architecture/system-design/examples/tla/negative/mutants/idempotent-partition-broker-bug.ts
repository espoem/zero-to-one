// Faithful copy of IdempotentPartitionBroker from architecture/system-design/examples/lib/message-queue-models.ts
// with one seeded bug: stale producer epochs are not fenced.
export class ProducerFencedError extends Error {
  constructor(producerId: string, gotEpoch: number, currentEpoch: number) {
    super(`ProducerFencedError(${producerId}): epoch ${gotEpoch} < active epoch ${currentEpoch}`);
    this.name = 'ProducerFencedError';
  }
}

export class OutOfOrderSequenceError extends Error {
  constructor(producerId: string, gotSeq: number, expectedSeq: number) {
    super(`OutOfOrderSequenceError(${producerId}): got seq ${gotSeq}, expected ${expectedSeq}`);
    this.name = 'OutOfOrderSequenceError';
  }
}

interface ProducerWindowState {
  epoch: number;
  lastSeq: number;
  recentOffsets: Map<number, number>;
}

export class IdempotentPartitionBroker {
  private readonly maxWindowSize: number;
  private readonly log: Array<{ offset: number; producerId: string; seq: number; value: string }> =
    [];
  private readonly producers = new Map<string, ProducerWindowState>();

  constructor(maxWindowSize = 5) {
    this.maxWindowSize = maxWindowSize;
  }

  appendIdempotent(req: { producerId: string; epoch: number; seq: number; value: string }): {
    offset: number;
    deduplicated: boolean;
  } {
    const state = this.producers.get(req.producerId);

    if (!state || req.epoch > state.epoch) {
      if (req.seq !== 0) {
        throw new OutOfOrderSequenceError(req.producerId, req.seq, 0);
      }
      const offset = this.log.length;
      this.log.push({ offset, producerId: req.producerId, seq: req.seq, value: req.value });
      this.producers.set(req.producerId, {
        epoch: req.epoch,
        lastSeq: 0,
        recentOffsets: new Map([[0, offset]]),
      });
      return { offset, deduplicated: false };
    }

    // Seeded bug: omits req.epoch < state.epoch fencing check.

    const existingOffset = state.recentOffsets.get(req.seq);
    if (existingOffset !== undefined) {
      return { offset: existingOffset, deduplicated: true };
    }

    const expectedSeq = state.lastSeq + 1;
    if (req.seq !== expectedSeq) {
      throw new OutOfOrderSequenceError(req.producerId, req.seq, expectedSeq);
    }

    const offset = this.log.length;
    this.log.push({ offset, producerId: req.producerId, seq: req.seq, value: req.value });
    state.lastSeq = req.seq;
    state.recentOffsets.set(req.seq, offset);
    if (state.recentOffsets.size > this.maxWindowSize) {
      const oldestKey = state.recentOffsets.keys().next().value;
      if (oldestKey !== undefined) state.recentOffsets.delete(oldestKey);
    }
    return { offset, deduplicated: false };
  }

  get entries(): ReadonlyArray<{ offset: number; producerId: string; seq: number; value: string }> {
    return this.log;
  }
}
