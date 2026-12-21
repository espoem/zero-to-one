// Seeded-bug spec: mutant copy differs by one seeded bug; expected exit 12 (-violates-invariant).
// Bounds: 2 object values ('x', 'y'), one bucket key cache instance, at most 3 resolve transitions.
// Unmodeled: KMS key material generation, AES/HMAC cryptographic derivation, bucket key rotation interval, and object encryption itself.
// Implementation: technologies/aws/examples/lib/10-s3-bucket-key-cache.ts (BucketKeyCache, used by S3BucketKeySimulation).
import { BucketKeyCache } from './mutants/10-s3-bucket-key-bug.ts';

type CachedValue = 'x' | 'y';

let cache = new BucketKeyCache<CachedValue>();
let lastValue: CachedValue | 'none' = 'none';
let steps: 0 | 1 | 2 | 3 = 0;

export const resolve = (value: CachedValue) => {
  if (steps >= 3) return;
  lastValue = cache.resolve(() => value);
  steps = (steps + 1) as 0 | 1 | 2 | 3;
};

// Invariant: [Module 10 §4](../../../modules/10-security-governance-and-cryptography.md#4-amazon-s3-bucket-keys--request-reduction)
// After the first object negotiates a bucket-level key, every later object reuses the cached key and no additional KMS load occurs.
export const bucketKeyNegotiatedOnce = (): boolean => {
  if (cache.loadCount > 1) return false;
  if (steps > 0 && cache.loadCount !== 1) return false;
  if (steps > 0 && cache.size !== 1) return false;
  if (lastValue === 'none' && steps > 0) return false;
  return true;
};
