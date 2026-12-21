import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import fc from 'fast-check';
import {
  gqaBytes,
  kiviQuantizedBytes,
  kvBytesPerToken,
  mhaBytes,
  mlaBytes,
  mqaBytes,
  pagedAttentionBytes,
  radixAttentionBytes,
  slidingWindowBytes,
  streamingLlmBytes,
  type ModelGeometry,
} from './lib/01-kv-cache-compression.ts';

const KIB = 1024;
const GIB = 1024 ** 3;

describe('KV-Cache Compression (All 8 Methods)', () => {
  const llama2_7b: ModelGeometry = {
    layers: 32,
    queryHeads: 32,
    kvHeads: 32,
    headDim: 128,
    bytesPerElem: 2,
  };
  const llama3_8b: ModelGeometry = {
    layers: 32,
    queryHeads: 32,
    kvHeads: 8,
    headDim: 128,
    bytesPerElem: 2,
  };
  const llama2_70b: ModelGeometry = {
    layers: 80,
    queryHeads: 64,
    kvHeads: 8,
    headDim: 128,
    bytesPerElem: 2,
  };

  it('matches MHA baseline calibration and H100 max batch concurrency', () => {
    assert.equal(kvBytesPerToken(llama2_7b), 512 * KIB);
    assert.equal(kvBytesPerToken(llama2_70b), 320 * KIB);
    assert.equal(kvBytesPerToken(llama3_8b), 128 * KIB);

    const singleSeq128k = mhaBytes(llama3_8b, 131_072, 1);
    assert.equal(singleSeq128k, 16 * GIB);

    const h100KvBudget = (80 - 16 - 4) * GIB;
    const maxBatch = Math.floor(h100KvBudget / singleSeq128k);
    assert.equal(maxBatch, 3);
  });

  it('proves Method 1 (MQA) and Method 2 (GQA) head compression', () => {
    const base = mhaBytes(llama2_7b, 4096, 1);
    const mqa = mqaBytes(llama2_7b, 4096, 1);
    assert.equal(base / mqa, 32);

    const gqa8 = gqaBytes(llama2_7b, 4, 4096, 1);
    assert.equal(base / gqa8, 4);
    assert.equal(gqa8 / 4096, 128 * KIB);
  });

  it('proves Method 3 (DeepSeek-V2 MLA) latent compression ratio', () => {
    // DeepSeek-V2: L=60, d_c=512, d_h^R=64, BF16 (2 bytes) => 67.5 KiB/token
    const bytesPerTok = mlaBytes(60, 512, 64, 2, 1, 1);
    assert.equal(bytesPerTok, 67.5 * KIB);

    // Per-layer comparison vs MHA-128 (2 * 128 * 128 = 32768 elems/layer)
    const mlaElemsPerLayer = 512 + 64;
    const mhaElemsPerLayer = 2 * 128 * 128;
    const ratio = mlaElemsPerLayer / mhaElemsPerLayer;
    assert.ok(Math.abs(ratio - 0.017578125) < 1e-12);
    assert.ok(Math.abs(1 / ratio - 56.8888888889) < 1e-6);
  });

  it('proves Methods 4 & 5 (Sliding Window and StreamingLLM Attention Sinks)', () => {
    const window = 4096;
    const swaAt1M = slidingWindowBytes(llama3_8b, 1_000_000, window, 1);
    assert.equal(swaAt1M, 128 * KIB * 4096);

    const sinksAt4M = streamingLlmBytes(llama3_8b, 4, window, 1);
    assert.equal(sinksAt4M, 128 * KIB * 4100);
    assert.ok(sinksAt4M < 515 * 1024 * 1024);
  });

  it('proves Method 6 (PagedAttention <4% tail waste vs static max-context waste)', () => {
    const blockSize = 16;
    const actualLen = 500;
    const maxContext = 2048;
    const paged = pagedAttentionBytes(llama3_8b, actualLen, blockSize, 1);
    const staticAllocated = mhaBytes(llama3_8b, maxContext, 1);
    const staticWaste = (maxContext - actualLen) / maxContext;

    assert.ok(paged.wasteRatio < 0.04);
    assert.ok(staticWaste > 0.75);
    assert.ok(paged.allocatedBytes < staticAllocated / 3);
  });

  it('proves Method 7 (RadixAttention prefix sharing) and Method 8 (FP8/KIVI 2-bit)', () => {
    const sharedSystem = 2048;
    const suffixes = Array.from({ length: 32 }, () => 128);
    const unshared = mhaBytes(llama3_8b, sharedSystem + 128, 32);
    const radix = radixAttentionBytes(llama3_8b, sharedSystem, suffixes);
    assert.ok(unshared / radix > 10);

    const bf16 = mhaBytes(llama3_8b, 4096, 1);
    const fp8 = mhaBytes({ ...llama3_8b, bytesPerElem: 1 }, 4096, 1);
    assert.equal(bf16 / fp8, 2);

    const kivi2 = kiviQuantizedBytes(llama3_8b, 4096, 1, 2, 64, 128);
    assert.ok(bf16 / kivi2 > 5);
  });

  it('property: KV byte formulas are linear and monotone in geometry, sequence, and batch dimensions', () => {
    fc.assert(
      fc.property(
        fc.record({
          layers: fc.integer({ min: 1, max: 64 }),
          queryHeads: fc.integer({ min: 1, max: 64 }),
          kvHeads: fc.integer({ min: 1, max: 64 }),
          headDim: fc.integer({ min: 1, max: 256 }),
          bytesPerElem: fc.integer({ min: 1, max: 4 }),
        }),
        fc.integer({ min: 1, max: 4096 }),
        fc.integer({ min: 1, max: 16 }),
        fc.integer({ min: 0, max: 64 }),
        fc.integer({ min: 1, max: 64 }),
        (geometry, seqLen, batchSize, sinkTokens, blockSize) => {
          const perToken =
            2 * geometry.layers * geometry.kvHeads * geometry.headDim * geometry.bytesPerElem;
          assert.equal(kvBytesPerToken(geometry), perToken);
          assert.equal(mhaBytes(geometry, seqLen, batchSize), perToken * seqLen * batchSize);
          assert.ok(
            mhaBytes(geometry, seqLen + 1, batchSize) > mhaBytes(geometry, seqLen, batchSize),
          );
          assert.equal(
            mhaBytes({ ...geometry, layers: geometry.layers + 1 }, seqLen, batchSize) -
              mhaBytes(geometry, seqLen, batchSize),
            (perToken / geometry.layers) * seqLen * batchSize,
          );
          assert.equal(
            slidingWindowBytes(geometry, seqLen, blockSize, batchSize),
            perToken * Math.min(seqLen, blockSize) * batchSize,
          );
          assert.equal(
            streamingLlmBytes(geometry, sinkTokens, blockSize, batchSize),
            perToken * (sinkTokens + blockSize) * batchSize,
          );
          const paged = pagedAttentionBytes(geometry, seqLen, blockSize, batchSize);
          assert.equal(
            paged.allocatedBytes,
            perToken * Math.ceil(seqLen / blockSize) * blockSize * batchSize,
          );
        },
      ),
      { seed: 3, numRuns: 100 },
    );
  });

  it('rejects invalid zero or negative geometry parameters', () => {
    assert.throws(() => kvBytesPerToken({ ...llama3_8b, kvHeads: 0 }), RangeError);
    assert.throws(() => gqaBytes(llama3_8b, 5, 1024, 1), RangeError);
  });
});
