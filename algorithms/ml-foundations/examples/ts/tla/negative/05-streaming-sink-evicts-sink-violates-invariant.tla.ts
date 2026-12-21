// Seeded-bug spec: naive sliding window evicts pinned sink tokens, violating sinksPreserved (exit 12).
// Bounds: sinkCount=2, windowSize=2, token IDs in {1, 2, 3}, steps <= 6.
// Unmodeled: key/value floats, RoPE position reassignment across evicted gaps, attention scores.
// Implementation: algorithms/ml-foundations/examples/ts/lib/05-streaming-sink-cache.ts.
// Invariants mirror modules/05-kv-cache-compression-and-inference-math.md#25-method-5-attention-sinks--streamingllm--xiao-et-al-2023-arxiv230917453.
import { appendToken } from './mutants/05-streaming-sink-evict-bug.ts';
import { cachedTokenIds, createStreamingSinkCache } from '../../lib/05-streaming-sink-cache.ts';

let cache = createStreamingSinkCache(2, 2);
let steps = 0;
let firstSink = -1;
let secondSink = -1;

export const push = (token: 1 | 2 | 3) => {
  if (steps >= 6) return;
  if (steps === 0) firstSink = token;
  if (steps === 1) secondSink = token;
  cache = appendToken(cache, token);
  steps += 1;
};

// Invariant: [Module 05 §2](../../../../modules/05-kv-cache-compression-and-inference-math.md#25-method-5-attention-sinks--streamingllm--xiao-et-al-2023-arxiv230917453)
export const boundedCapacity = (): boolean =>
  cache.sinks.length <= 2 && cache.window.length <= 2 && cachedTokenIds(cache).length <= 4;

// Invariant: [Module 05 §2](../../../../modules/05-kv-cache-compression-and-inference-math.md#25-method-5-attention-sinks--streamingllm--xiao-et-al-2023-arxiv230917453)
export const sinksPreserved = (): boolean =>
  (firstSink === -1 || cache.sinks[0] === firstSink) &&
  (secondSink === -1 || cache.sinks[1] === secondSink);
