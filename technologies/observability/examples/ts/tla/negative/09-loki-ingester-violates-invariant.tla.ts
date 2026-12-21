// Seeded-bug spec: the mutant accepts user_id / ip / request_id stream labels, so streamCountMatchesLabelSets must be violated (exit 12).
// Bounds: label profiles in {app, env, appEnv}, high-cardinality labels in {user_id, ip, request_id}, at most 3 ingest calls.
// Unmodeled: chunk compression and flush thresholds, structured metadata storage, out-of-order rejects, and multi-tenant distribution rings.
// Implementation: technologies/observability/examples/ts/lib/observability-model.ts (LokiIngesterSimulator).
import { LokiIngesterSimulator } from './mutants/loki-ingester-accept-high-cardinality-bug.ts';

type LowProfile = 'app' | 'env' | 'appEnv';
type HighLabel = 'user_id' | 'ip' | 'request_id';

let ingester = new LokiIngesterSimulator();
let seenApp = false;
let seenEnv = false;
let seenAppEnv = false;
let highCardinalityAccepted = false;
let steps = 0;

const expectedStreams = (): number => (seenApp ? 1 : 0) + (seenEnv ? 1 : 0) + (seenAppEnv ? 1 : 0);

const lowLabels = (profile: LowProfile): Record<string, string> => {
  if (profile === 'app') return { app: 'payment' };
  if (profile === 'env') return { env: 'prod' };
  return { app: 'payment', env: 'prod' };
};

const highLabels = (kind: HighLabel): Record<string, string> => {
  if (kind === 'user_id') return { app: 'payment', user_id: 'u-1' };
  if (kind === 'ip') return { app: 'payment', ip: '203.0.113.7' };
  return { app: 'payment', request_id: 'req-1' };
};

export const ingestLowCardinality = (profile: LowProfile) => {
  if (steps >= 3) return;
  ingester.ingest(lowLabels(profile), 'request ok');
  if (profile === 'app') seenApp = true;
  if (profile === 'env') seenEnv = true;
  if (profile === 'appEnv') seenAppEnv = true;
  steps += 1;
};

export const ingestHighCardinality = (kind: HighLabel) => {
  if (steps >= 3) return;
  try {
    ingester.ingest(highLabels(kind), 'request failed');
    highCardinalityAccepted = true;
  } catch {
    highCardinalityAccepted = false;
  }
  steps += 1;
};

// Invariant: [Module 09 §1](../../../../modules/09-logs-at-scale-grafana-loki-and-logql.md#1-label-indexed-tsdb-architecture-vs-inverted-index) — the stream count equals the number of distinct low-cardinality label sets ingested,
// and rejects on user_id, ip, or request_id never create a stream.
export const streamCountMatchesLabelSets = (): boolean =>
  !highCardinalityAccepted &&
  ingester.getStreamCount() === expectedStreams() &&
  ingester.getStreamCount() >= 0 &&
  ingester.getStreamCount() <= 3;
