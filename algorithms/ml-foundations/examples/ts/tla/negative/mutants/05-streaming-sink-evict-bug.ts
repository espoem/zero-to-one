import type { StreamingSinkState } from '../../../lib/05-streaming-sink-cache.ts';
export { cachedTokenIds, createStreamingSinkCache } from '../../../lib/05-streaming-sink-cache.ts';

// Seeded bug: appendToken drops the oldest sink token instead of preserving sinks.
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
    sinks: state.sinks.slice(1),
    window: trimmed,
  };
}
