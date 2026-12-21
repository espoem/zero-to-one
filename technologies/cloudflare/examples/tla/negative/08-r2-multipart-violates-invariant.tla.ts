// Seeded-bug spec: mutant accepts a descending multipart manifest, so multipartManifestIsValidated fails (exit 12).
// Bounds: one key, part numbers 1|2, two uploaded parts, ascending and descending manifests, at most 4 actions.
// Unmodeled: 5 MiB minimum part sizes, part numbers up to 10,000, streaming checksums, presigned URLs, abort cleanup, and 11-nines replication.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (R2BucketSimulator).
import { R2BucketSimulator } from './mutants/08-r2-multipart-bug.ts';

let bucket = new R2BucketSimulator();
let upload = bucket.createMultipartUpload('object');
let etag1 = '';
let etag2 = '';
let completed = false;
let steps = 0;
let violation = false;

export const uploadPart = (partNumber: 1 | 2) => {
  if (steps >= 4 || completed) return;
  const part = bucket.uploadPart(upload.uploadId, partNumber, new Uint8Array([partNumber]));
  if (partNumber === 1) etag1 = part.etag;
  else etag2 = part.etag;
  steps += 1;
};

export const completeAscending = () => {
  if (steps >= 4 || completed) return;
  if (etag1 === '' || etag2 === '') return;
  try {
    const result = bucket.completeMultipartUpload(upload.uploadId, [
      { partNumber: 1, etag: etag1 },
      { partNumber: 2, etag: etag2 },
    ]);
    if (result.size !== 2) violation = true;
    completed = true;
  } catch {
    violation = true;
  }
  steps += 1;
};

export const completeDescending = () => {
  if (steps >= 4 || completed) return;
  if (etag1 === '' || etag2 === '') return;
  let rejected = false;
  try {
    bucket.completeMultipartUpload(upload.uploadId, [
      { partNumber: 2, etag: etag2 },
      { partNumber: 1, etag: etag1 },
    ]);
  } catch {
    rejected = true;
  }
  if (!rejected) {
    violation = true;
    completed = true;
  }
  steps += 1;
};

// Invariant: [Module 08 §4](../../../modules/08-r2-object-storage-and-s3-compatibility.md#4-multipart-uploads-and-invariants) — completing a multipart upload succeeds for a valid ascending manifest and rejects any manifest whose part numbers are not strictly ascending.
export const multipartManifestIsValidated = (): boolean => !violation;
