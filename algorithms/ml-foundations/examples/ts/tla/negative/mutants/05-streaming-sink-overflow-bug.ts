import type { StreamingSinkState } from '../../../lib/05-streaming-sink-cache.ts';
export { cachedTokenIds, createStreamingSinkCache } from '../../../lib/05-streaming-sink-cache.ts';

// Seeded bug: appends new tokens to window without evicting oldest entries once windowSize is exceeded.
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
  const trimmed = nextWindow;
  return {
    sinkCount: state.sinkCount,
    windowSize: state.windowSize,
    sinks: state.sinks,
    window: trimmed,
  };
}
