// Seeded-bug spec: minimal-refresh inverted membership refreshes unmodified resources, so refreshModesRespectModifiedScope fails (exit 12).
// Bounds: 2 state resources {aws_vpc.main, aws_s3_bucket.assets}; 4 refresh modes; 3 modified-address choices; at most 1 refresh action.
// Unmodeled: remote provider API failures, lineage checks, refresh-only apply state writes, and resources beyond the 2 fixed fixtures.
// Implementation: technologies/terraform/examples/ts/lib/terraform-model.ts (executeRefresh).
import { executeRefresh, type RefreshMode, type StateV4 } from './mutants/03-refresh-mode-bug.ts';

type ModifiedChoice = 'none' | 'vpc' | 'bucket';

const baseState: StateV4 = {
  format_version: '1.0',
  terraform_version: '1.17.0',
  serial: 10,
  lineage: 'refresh-lineage',
  resources: [
    {
      mode: 'managed',
      type: 'aws_vpc',
      name: 'main',
      provider: 'provider.aws',
      instances: [
        {
          schema_version: 1,
          attributes: { id: 'vpc-100', cidr_block: '10.0.0.0/16', enable_dns_hostnames: false },
        },
      ],
    },
    {
      mode: 'managed',
      type: 'aws_s3_bucket',
      name: 'assets',
      provider: 'provider.aws',
      instances: [{ schema_version: 1, attributes: { id: 'assets-prod', versioning: false } }],
    },
  ],
};

const remoteProvider = new Map<string, Record<string, unknown>>([
  ['aws_vpc.main', { id: 'vpc-100', cidr_block: '10.0.0.0/16', enable_dns_hostnames: true }],
  ['aws_s3_bucket.assets', { id: 'assets-prod', versioning: true }],
]);

let lastMode: RefreshMode = 'none';
let lastModified: ModifiedChoice = 'none';
let hasRun: 0 | 1 = 0;
let refreshedVpc = false;
let refreshedBucket = false;
let skippedVpc = false;
let skippedBucket = false;
let driftVpc = false;
let driftBucket = false;
let actions: 0 | 1 = 0;

export const refresh = (mode: RefreshMode, modified: ModifiedChoice) => {
  if (actions >= 1) return;
  const modifiedSet =
    modified === 'none'
      ? new Set<string>()
      : new Set<string>([modified === 'vpc' ? 'aws_vpc.main' : 'aws_s3_bucket.assets']);
  const result = executeRefresh(baseState, remoteProvider, mode, modifiedSet);
  refreshedVpc = result.refreshedAddresses.includes('aws_vpc.main');
  refreshedBucket = result.refreshedAddresses.includes('aws_s3_bucket.assets');
  skippedVpc = result.skippedAddresses.includes('aws_vpc.main');
  skippedBucket = result.skippedAddresses.includes('aws_s3_bucket.assets');
  driftVpc = result.detectedDrift['aws_vpc.main'] !== undefined;
  driftBucket = result.detectedDrift['aws_s3_bucket.assets'] !== undefined;
  lastMode = mode;
  lastModified = modified;
  hasRun = 1;
  actions = 1;
};

// Invariant: [Module 03 §5](../../../../modules/03-core-workflow-and-cli.md#5-plan-refresh-modes--speculative-execution)
// minimal-refresh refreshes and reports drift only for modified addresses, normal and refresh-only refresh all state resources, and none skips all.
export const refreshModesRespectModifiedScope = (): boolean => {
  if (hasRun === 0) return true;
  if (lastMode === 'normal' || lastMode === 'refresh-only') {
    return (
      refreshedVpc && refreshedBucket && driftVpc && driftBucket && !skippedVpc && !skippedBucket
    );
  }
  if (lastMode === 'minimal-refresh') {
    if (lastModified === 'vpc') {
      return refreshedVpc && !refreshedBucket && skippedBucket && driftVpc && !driftBucket;
    }
    if (lastModified === 'bucket') {
      return refreshedBucket && !refreshedVpc && skippedVpc && driftBucket && !driftVpc;
    }
    return (
      !refreshedVpc && !refreshedBucket && skippedVpc && skippedBucket && !driftVpc && !driftBucket
    );
  }
  if (lastMode === 'none') {
    return !refreshedVpc && !refreshedBucket && skippedVpc && skippedBucket;
  }
  return false;
};
