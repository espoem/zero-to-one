// Seeded bug: clockSweepVictim ignores pinCount and may evict a pinned buffer frame.
export interface BufferFrame {
  id: number;
  pageId: number | null;
  usageCount: number;
  pinCount: number;
}

export interface ClockSweepResult {
  frameId: number;
  evictedPageId: number | null;
  stepsTaken: number;
}

export const MAX_USAGE_COUNT = 5;

/**
 * Selects a victim buffer frame using PostgreSQL's clock-sweep algorithm
 * (StrategyGetBuffer in freelist.c). Returns null when every frame is pinned.
 */
export function clockSweepVictim(
  frames: BufferFrame[],
  startHand: number,
): { result: ClockSweepResult | null; nextHand: number } {
  const n = frames.length;
  if (n === 0) return { result: null, nextHand: 0 };

  let hand = ((startHand % n) + n) % n;
  // At most (MAX_USAGE_COUNT + 1) full revolutions guarantee finding an unpinned frame if one exists.
  const maxSteps = n * (MAX_USAGE_COUNT + 2);

  for (let steps = 1; steps <= maxSteps; steps += 1) {
    const frame = frames[hand]!;
    const currentId = hand;
    hand = (hand + 1) % n;

    // Seeded bug: pinCount guard removed, so a pinned frame can be chosen as victim.
    if (frame.usageCount === 0) {
      const evictedPageId = frame.pageId;
      return {
        result: { frameId: currentId, evictedPageId, stepsTaken: steps },
        nextHand: hand,
      };
    }
    frame.usageCount -= 1;
  }

  return { result: null, nextHand: hand };
}

export class ClockSweepPoolBug {
  readonly frames: BufferFrame[];
  nextHand = 0;
  lastEvictedFrameId: number | null = null;
  lastEvictedWasPinned = false;

  constructor(size: number) {
    this.frames = Array.from({ length: size }, (_, id) => ({
      id,
      pageId: null,
      usageCount: 0,
      pinCount: 0,
    }));
  }

  pin(frameId: number): boolean {
    const frame = this.frames[frameId];
    if (!frame || frame.pageId === null) return false;
    frame.pinCount += 1;
    if (frame.usageCount < MAX_USAGE_COUNT) {
      frame.usageCount += 1;
    }
    return true;
  }

  unpin(frameId: number): boolean {
    const frame = this.frames[frameId];
    if (!frame || frame.pinCount === 0) return false;
    frame.pinCount -= 1;
    return true;
  }

  loadPage(pageId: number): ClockSweepResult | null {
    for (const frame of this.frames) {
      if (frame.pageId === pageId) {
        if (frame.usageCount < MAX_USAGE_COUNT) {
          frame.usageCount += 1;
        }
        return { frameId: frame.id, evictedPageId: null, stepsTaken: 0 };
      }
    }

    const { result, nextHand } = clockSweepVictim(this.frames, this.nextHand);
    this.nextHand = nextHand;
    if (!result) return null;

    const victim = this.frames[result.frameId]!;
    this.lastEvictedFrameId = victim.id;
    this.lastEvictedWasPinned = victim.pinCount > 0;
    victim.pageId = pageId;
    victim.usageCount = 1;
    return result;
  }
}
