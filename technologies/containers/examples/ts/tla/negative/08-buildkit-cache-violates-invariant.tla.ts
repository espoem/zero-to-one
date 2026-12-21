// Seeded-bug spec: cache keys omit file snapshot hashes, so buildCacheBustBoundaryHolds must fail (exit 12).
// Bounds: pattern in {naive, optimal}; at most 2 build patterns per run.
// Unmodeled: remote cache export, cache mounts, secret mounts, multi-stage pruning, and concurrent workers.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (BuildKitCacheAnalyzer).
import { BuildKitCacheAnalyzer, type BuildInstruction } from './mutants/buildkit-cache-bug.ts';

type Pattern = 'naive' | 'optimal';

let lastPattern: 'none' | Pattern = 'none';
let firstBust: 'unset' | 'index-1' | 'index-3' | 'other' = 'unset';
let steps: 0 | 1 | 2 = 0;

const naiveInstructions = (srcHash: string): BuildInstruction[] => [
  { type: 'FROM', args: ['node:26-alpine'] },
  {
    type: 'COPY',
    args: ['.', '/app'],
    filesSnapshot: { 'src/index.ts': srcHash, 'package.json': 'pkg' },
  },
  { type: 'RUN', args: ['npm', 'ci'] },
  { type: 'RUN', args: ['npm', 'run', 'build'] },
];

const optimalInstructions = (srcHash: string): BuildInstruction[] => [
  { type: 'FROM', args: ['node:26-alpine'] },
  { type: 'COPY', args: ['package*.json', './'], filesSnapshot: { 'package.json': 'pkg' } },
  { type: 'RUN', args: ['npm', 'ci'] },
  { type: 'COPY', args: ['src/', './src/'], filesSnapshot: { 'src/index.ts': srcHash } },
  { type: 'RUN', args: ['npm', 'run', 'build'] },
];

export const runBuildPattern = (pattern: Pattern) => {
  if (steps >= 2) return;
  const analyzer = new BuildKitCacheAnalyzer();
  const firstInstructions =
    pattern === 'naive' ? naiveInstructions('v1') : optimalInstructions('v1');
  const first = analyzer.evaluateBuild(firstInstructions);
  analyzer.setPreviousBuildCache(new Map(first.results.map((r) => [r.stepIndex, r.cacheKey])));
  const secondInstructions =
    pattern === 'naive' ? naiveInstructions('v2') : optimalInstructions('v2');
  const second = analyzer.evaluateBuild(secondInstructions);
  lastPattern = pattern;
  firstBust =
    second.firstCacheBustIndex === 1
      ? 'index-1'
      : second.firstCacheBustIndex === 3
        ? 'index-3'
        : 'other';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 08 §3](../../../../modules/08-building-images-dockerfile-and-buildkit.md#3-cryptographic-cache-invalidation-mechanics)
// A source edit busts the naive copy-all cache at step 1, while optimal manifest-first ordering preserves cache through step 2 and busts first at step 3.
export const buildCacheBustBoundaryHolds = (): boolean => {
  if (lastPattern === 'naive') return firstBust === 'index-1';
  if (lastPattern === 'optimal') return firstBust === 'index-3';
  return true;
};
