import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { BufferPoolManager, type Frame } from './lib/04-buffer-pool.ts';

export { BufferPoolManager, type Frame };

describe('Buffer Pool Manager & CLOCK Replacement Policy', () => {
  it('correctly loads pages into frames and tracks pin counts', () => {
    const bpm = new BufferPoolManager(3);

    const f1 = bpm.fetchPage(1);
    assert.equal(f1.pageId, 1);
    assert.equal(f1.pinCount, 1);

    const f2 = bpm.fetchPage(2);
    assert.equal(f2.pageId, 2);
    assert.equal(f2.pinCount, 1);

    // Fetch page 1 again: increments pinCount without reading from disk
    const f1Again = bpm.fetchPage(1);
    assert.equal(f1Again.frameId, f1.frameId);
    assert.equal(f1Again.pinCount, 2);

    bpm.unpinPage(1, false);
    bpm.unpinPage(1, false);
    assert.equal(f1.pinCount, 0);
  });

  it('evicts unpinned pages using CLOCK second-chance sweep', () => {
    const bpm = new BufferPoolManager(2); // Pool size = 2

    bpm.fetchPage(10); // Frame 0, usage=1
    bpm.unpinPage(10, false); // pinCount=0, usage=1

    bpm.fetchPage(20); // Frame 1, usage=1
    bpm.unpinPage(20, false); // pinCount=0, usage=1

    // Access page 10 again to give it a second chance (usageBit = 1)
    bpm.fetchPage(10);
    bpm.unpinPage(10, false);

    // Fetch page 30: requires eviction
    // Clock sweeps: Frame 0 (page 10) usage was 1 -> flipped to 0
    // Frame 1 (page 20) usage was 1 -> flipped to 0
    // Second round: Frame 0 (page 10) or Frame 1 is evicted
    bpm.fetchPage(30);

    // Page table contains 2 pages
    assert.equal(bpm.pageTable.size, 2);
    assert.equal(bpm.pageTable.has(30), true);
  });

  it('strictly enforces the Write-Ahead Log invariant before dirty page flush', () => {
    const bpm = new BufferPoolManager(2);

    const f = bpm.fetchPage(100);
    f.data[0] = 42;
    f.pageLsn = 500n; // Page updated under transaction LSN 500
    bpm.unpinPage(100, true); // Marked dirty

    // Attempting to flush when disk WAL LSN is only 400 must throw!
    bpm.flushedLsn = 400n;
    assert.throws(
      () => bpm.flushPage(100),
      /WAL Invariant Violation.*Cannot flush dirty page before WAL/,
    );

    // Once WAL is fsynced up to LSN 500, flush succeeds
    bpm.flushedLsn = 500n;
    bpm.flushPage(100);
    assert.equal(bpm.frames[f.frameId]!.isDirty, false);
    assert.equal(bpm.diskStorage.get(100)?.[0], 42);
  });
});
