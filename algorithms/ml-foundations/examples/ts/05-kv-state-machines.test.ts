import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  allocateBlock,
  createPagedAllocator,
  forkSequence,
  freeSequence,
  isRefCountConserved,
  writeLastBlock,
} from './lib/05-paged-block-allocator.ts';
import {
  appendToken,
  cachedTokenIds,
  createStreamingSinkCache,
} from './lib/05-streaming-sink-cache.ts';

describe('PagedAttention block allocator (Copy-on-Write & refCounts)', () => {
  it('allocates, forks with shared physical frames, and isolates writes via Copy-on-Write', () => {
    let state = createPagedAllocator(4);
    state = allocateBlock(state, 'a');
    state = allocateBlock(state, 'a');
    assert.deepEqual(state.tables.a, [0, 1]);
    assert.deepEqual(state.refCounts, [1, 1, 0, 0]);
    assert.ok(isRefCountConserved(state));

    state = forkSequence(state, 'a', 'b');
    assert.deepEqual(state.tables.b, [0, 1]);
    assert.deepEqual(state.refCounts, [2, 2, 0, 0]);
    assert.ok(isRefCountConserved(state));

    const writeShared = writeLastBlock(state, 'b');
    assert.equal(writeShared.copied, true);
    assert.equal(writeShared.exclusive, true);
    state = writeShared.state;
    assert.deepEqual(state.tables.a, [0, 1]);
    assert.deepEqual(state.tables.b, [0, 2]);
    assert.deepEqual(state.refCounts, [2, 1, 1, 0]);
    assert.ok(isRefCountConserved(state));

    // Subsequent write to b's exclusive tail block mutates in place without copying
    const writeOwned = writeLastBlock(state, 'b');
    assert.equal(writeOwned.copied, false);
    assert.equal(writeOwned.exclusive, true);
    assert.deepEqual(writeOwned.state.refCounts, [2, 1, 1, 0]);
  });

  it('leaves state unchanged when pool is exhausted during allocation or CoW write', () => {
    let state = createPagedAllocator(2);
    state = allocateBlock(state, 'a');
    state = allocateBlock(state, 'a');
    const afterFullAlloc = allocateBlock(state, 'b');
    assert.deepEqual(afterFullAlloc, state);

    state = forkSequence(state, 'a', 'b');
    assert.deepEqual(state.refCounts, [2, 2]);
    const writeNoSpare = writeLastBlock(state, 'b');
    assert.equal(writeNoSpare.copied, false);
    assert.equal(writeNoSpare.exclusive, false);
    assert.deepEqual(writeNoSpare.state, state);
    assert.ok(isRefCountConserved(writeNoSpare.state));
  });

  it('frees sequences cleanly with zero leaked physical frames and ignores double-free', () => {
    let state = createPagedAllocator(3);
    state = allocateBlock(state, 'a');
    state = forkSequence(state, 'a', 'b');
    state = writeLastBlock(state, 'b').state;
    state = freeSequence(state, 'a');
    assert.deepEqual(state.refCounts, [0, 1, 0]);
    state = freeSequence(state, 'a');
    assert.deepEqual(state.refCounts, [0, 1, 0]);
    state = freeSequence(state, 'b');
    assert.deepEqual(state.refCounts, [0, 0, 0]);
    assert.deepEqual(state.tables, {});
    assert.ok(isRefCountConserved(state));
  });

  it('ignores self-fork, empty-source fork, and duplicate-destination fork without corrupting refCounts', () => {
    let state = createPagedAllocator(2);
    state = allocateBlock(state, 'a');
    assert.deepEqual(forkSequence(state, 'a', 'a'), state);
    assert.deepEqual(forkSequence(state, 'missing', 'b'), state);
    state = forkSequence(state, 'a', 'b');
    assert.deepEqual(forkSequence(state, 'a', 'b'), state);
    assert.deepEqual(state.refCounts, [2, 0]);
    assert.ok(isRefCountConserved(state));
  });
});

describe('StreamingLLM Attention Sink rolling KV cache', () => {
  it('pins initial sink tokens permanently while evicting only the oldest rolling-window entries', () => {
    let cache = createStreamingSinkCache(2, 3);
    for (let tok = 10; tok < 18; tok += 1) {
      cache = appendToken(cache, tok);
    }
    assert.deepEqual(cache.sinks, [10, 11]);
    assert.deepEqual(cache.window, [15, 16, 17]);
    assert.deepEqual(cachedTokenIds(cache), [10, 11, 15, 16, 17]);
  });

  it('keeps total cached length bounded at sinkCount + windowSize across extended streams', () => {
    let cache = createStreamingSinkCache(4, 8);
    for (let tok = 0; tok < 500; tok += 1) {
      cache = appendToken(cache, tok);
      assert.ok(cache.sinks.length <= 4);
      assert.ok(cache.window.length <= 8);
      assert.ok(cachedTokenIds(cache).length <= 12);
      if (tok >= 3) {
        assert.deepEqual(cache.sinks, [0, 1, 2, 3]);
      }
    }
  });

  it('property: arbitrary token streams keep sinks fixed and total cached length bounded', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 1, max: 8 }),
        fc.array(fc.integer({ min: -100, max: 100 }), { maxLength: 25 }),
        (sinkCount, windowSize, tokens) => {
          let cache = createStreamingSinkCache(sinkCount, windowSize);
          for (let i = 0; i < tokens.length; i++) {
            cache = appendToken(cache, tokens[i]!);
            assert.ok(cache.sinks.length <= sinkCount);
            assert.ok(cache.window.length <= windowSize);
            assert.ok(cachedTokenIds(cache).length <= sinkCount + windowSize);
            assert.deepEqual(cache.sinks, tokens.slice(0, Math.min(i + 1, sinkCount)));
            const rolling = tokens.slice(sinkCount, i + 1);
            assert.deepEqual(cache.window, rolling.slice(-windowSize));
            assert.deepEqual(cachedTokenIds(cache), [...cache.sinks, ...cache.window]);
          }
        },
      ),
      { seed: 7, numRuns: 100 },
    );
  });

  it('allows zero sinkCount to degenerate cleanly to pure sliding-window eviction', () => {
    let cache = createStreamingSinkCache(0, 2);
    for (const tok of [1, 2, 3, 4]) cache = appendToken(cache, tok);
    assert.deepEqual(cache.sinks, []);
    assert.deepEqual(cache.window, [3, 4]);
  });

  it('rejects negative sinkCount and non-positive windowSize', () => {
    assert.throws(() => createStreamingSinkCache(-1, 4), RangeError);
    assert.throws(() => createStreamingSinkCache(4, 0), RangeError);
    assert.throws(() => createStreamingSinkCache(4, -2), RangeError);
  });
});
