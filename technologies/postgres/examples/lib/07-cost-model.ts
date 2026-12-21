export interface CostParams {
  seqPageCost: number;
  randomPageCost: number;
  cpuTupleCost: number;
  cpuOperatorCost: number;
}

export interface ScanStats {
  pages: number;
  tuples: number;
  indexPages: number;
  matchedTuples: number;
  hitRatio: number;
  correlation: number;
}

export const DEFAULT_COST_PARAMS: CostParams = {
  seqPageCost: 1.0,
  randomPageCost: 4.0,
  cpuTupleCost: 0.01,
  cpuOperatorCost: 0.0025,
};

export const NVME_COST_PARAMS: CostParams = {
  seqPageCost: 1.0,
  randomPageCost: 1.1,
  cpuTupleCost: 0.01,
  cpuOperatorCost: 0.0025,
};

export function estimateSeqScanCost(stats: ScanStats, params: CostParams): number {
  return (
    stats.pages * params.seqPageCost +
    stats.tuples * params.cpuTupleCost +
    stats.tuples * params.cpuOperatorCost
  );
}

export function estimateIndexScanCost(stats: ScanStats, params: CostParams): number {
  const absCorr = Math.min(1, Math.abs(stats.correlation));
  const clampedHit = Math.min(1, Math.max(0, stats.hitRatio));
  const btreeTraverseCost = stats.indexPages * params.randomPageCost;
  const heapFetchCost =
    params.randomPageCost * (1 - clampedHit) * (1 - absCorr) +
    params.seqPageCost * absCorr +
    params.cpuTupleCost;
  return btreeTraverseCost + stats.matchedTuples * heapFetchCost;
}

export function chooseScanMethod(
  stats: ScanStats,
  params: CostParams,
): { method: 'SeqScan' | 'IndexScan'; seqCost: number; indexCost: number } {
  const seqCost = estimateSeqScanCost(stats, params);
  const indexCost = estimateIndexScanCost(stats, params);
  return {
    method: indexCost < seqCost ? 'IndexScan' : 'SeqScan',
    seqCost,
    indexCost,
  };
}
