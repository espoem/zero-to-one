// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: one object key, 2 content values ('x', 'y'), 3 precondition modes (none, star, etag), at most 3 put transitions.
// Unmodeled: prefix partition splitting (requires 3,501 actions), concurrent writers, multipart uploads, and STS-bound presigned URL expiry.
// Implementation: technologies/aws/examples/lib/06-s3-prefix-partitioning.ts (S3BucketPartitionSimulation).
import { S3BucketPartitionSimulation } from './mutants/06-s3-partitioning-bug.ts';

const KEY = 'ledger/item';

let simulation = new S3BucketPartitionSimulation({ deterministic: true });
let steps: 0 | 1 | 2 | 3 = 0;
let existedBefore = false;
let currentExists = false;
let currentContent = '';
let expectedContent = '';
let lastCondition: 'none' | 'star' | 'etag' = 'none';
let lastStatus: 0 | 200 | 412 = 0;

export const put = (content: 'x' | 'y', condition: 'none' | 'star' | 'etag') => {
  if (steps >= 3) return;
  const before = simulation.getObject(KEY);
  existedBefore = before.statusCode === 200;
  const input =
    condition === 'star'
      ? { key: KEY, content, ifNoneMatch: '*' }
      : condition === 'etag'
        ? { key: KEY, content, ifMatch: before.etag ?? '"missing"' }
        : { key: KEY, content };
  const result = simulation.putObject(input);
  lastCondition = condition;
  lastStatus = result.statusCode === 200 ? 200 : 412;
  if (result.statusCode === 200) {
    expectedContent = content;
  } else {
    expectedContent = before.statusCode === 200 ? (before.data?.content ?? '') : '';
  }
  const after = simulation.getObject(KEY);
  currentExists = after.statusCode === 200;
  currentContent = after.data?.content ?? '';
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 06 §1](../../../modules/06-storage-s3-ebs-and-efs-internals.md#1-amazon-s3-storage-engine--consistency-model)
// Conditional writes reject stale preconditions with 412, preserve the stored content on failure, and expose the latest content on every successful read.
export const conditionalWriteConsistency = (): boolean => {
  if (lastStatus === 0) return true;
  if (currentExists !== (expectedContent !== '')) return false;
  if (currentExists && currentContent !== expectedContent) return false;
  if (lastCondition === 'star' && existedBefore && lastStatus !== 412) return false;
  if (lastCondition === 'star' && !existedBefore && lastStatus !== 200) return false;
  if (lastCondition === 'etag' && !existedBefore && lastStatus !== 412) return false;
  if (lastCondition === 'etag' && existedBefore && lastStatus !== 200) return false;
  if (lastCondition === 'none' && lastStatus !== 200) return false;
  return true;
};
