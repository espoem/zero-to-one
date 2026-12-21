export interface ModelGeometry {
  layers: number;
  queryHeads: number;
  kvHeads: number;
  headDim: number;
  bytesPerElem: number;
}

export function kvBytesPerToken(g: ModelGeometry): number {
  if (g.layers <= 0 || g.kvHeads <= 0 || g.headDim <= 0 || g.bytesPerElem <= 0) {
    throw new RangeError('Model geometry dimensions and byte width must be positive');
  }
  return 2 * g.layers * g.kvHeads * g.headDim * g.bytesPerElem;
}

export function mhaBytes(g: ModelGeometry, seqLen: number, batchSize: number): number {
  return kvBytesPerToken(g) * seqLen * batchSize;
}

export function mqaBytes(g: ModelGeometry, seqLen: number, batchSize: number): number {
  return kvBytesPerToken({ ...g, kvHeads: 1 }) * seqLen * batchSize;
}

export function gqaBytes(
  g: ModelGeometry,
  groupSize: number,
  seqLen: number,
  batchSize: number,
): number {
  if (groupSize <= 0 || g.queryHeads % groupSize !== 0) {
    throw new RangeError('groupSize must positively divide queryHeads');
  }
  const kvHeads = g.queryHeads / groupSize;
  return kvBytesPerToken({ ...g, kvHeads }) * seqLen * batchSize;
}

export function mlaBytes(
  layers: number,
  dc: number,
  dhRope: number,
  bytesPerElem: number,
  seqLen: number,
  batchSize: number,
): number {
  return layers * (dc + dhRope) * bytesPerElem * seqLen * batchSize;
}

export function slidingWindowBytes(
  g: ModelGeometry,
  seqLen: number,
  windowSize: number,
  batchSize: number,
): number {
  return kvBytesPerToken(g) * Math.min(seqLen, windowSize) * batchSize;
}

export function streamingLlmBytes(
  g: ModelGeometry,
  sinkTokens: number,
  windowSize: number,
  batchSize: number,
): number {
  return kvBytesPerToken(g) * (sinkTokens + windowSize) * batchSize;
}

export function pagedAttentionBytes(
  g: ModelGeometry,
  seqLen: number,
  blockSize: number,
  batchSize: number,
): { allocatedBytes: number; wasteRatio: number } {
  const blocks = Math.ceil(seqLen / blockSize);
  const allocatedTokens = blocks * blockSize;
  const allocatedBytes = kvBytesPerToken(g) * allocatedTokens * batchSize;
  const wasteRatio = (allocatedTokens - seqLen) / allocatedTokens;
  return { allocatedBytes, wasteRatio };
}

export function radixAttentionBytes(
  g: ModelGeometry,
  sharedPrefixLen: number,
  suffixLens: readonly number[],
): number {
  const uniqueTokens = sharedPrefixLen + suffixLens.reduce((acc, n) => acc + n, 0);
  return kvBytesPerToken(g) * uniqueTokens;
}

export function kiviQuantizedBytes(
  g: ModelGeometry,
  seqLen: number,
  batchSize: number,
  bits: number,
  groupSize: number,
  residualFp16Len: number,
): number {
  const quantizedTokens = Math.max(0, seqLen - residualFp16Len);
  const residualTokens = Math.min(seqLen, residualFp16Len);
  const elemsPerToken = 2 * g.layers * g.kvHeads * g.headDim;
  const numGroupsPerToken = elemsPerToken / groupSize;
  const payloadBytesPerToken = (elemsPerToken * bits) / 8;
  // Scale + zero-point stored in FP16 (4 bytes total per group)
  const metaBytesPerToken = numGroupsPerToken * 4;
  const quantTotal = quantizedTokens * (payloadBytesPerToken + metaBytesPerToken);
  const residualTotal = residualTokens * elemsPerToken * 2;
  return (quantTotal + residualTotal) * batchSize;
}
