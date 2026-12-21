export interface StreamingSinkState {
  sinkCount: number;
  windowSize: number;
  sinks: number[];
  window: number[];
}

export function createStreamingSinkCache(
  sinkCount: number,
  windowSize: number,
): StreamingSinkState {
  if (!Number.isInteger(sinkCount) || sinkCount < 0) {
    throw new RangeError('sinkCount must be a non-negative integer');
  }
  if (!Number.isInteger(windowSize) || windowSize <= 0) {
    throw new RangeError('windowSize must be a positive integer');
  }
  return {
    sinkCount,
    windowSize,
    sinks: [],
    window: [],
  };
}

export function appendToken(state: StreamingSinkState, tokenId: number): StreamingSinkState {
  if (state.sinks.length < state.sinkCount) {
    return {
      sinkCount: state.sinkCount,
      windowSize: state.windowSize,
      sinks: [...state.sinks, tokenId],
      window: state.window,
    };
  }
  const nextWindow = [...state.window, tokenId];
  const trimmed =
    nextWindow.length > state.windowSize
      ? nextWindow.slice(nextWindow.length - state.windowSize)
      : nextWindow;
  return {
    sinkCount: state.sinkCount,
    windowSize: state.windowSize,
    sinks: state.sinks,
    window: trimmed,
  };
}

export function cachedTokenIds(state: StreamingSinkState): number[] {
  return [...state.sinks, ...state.window];
}
