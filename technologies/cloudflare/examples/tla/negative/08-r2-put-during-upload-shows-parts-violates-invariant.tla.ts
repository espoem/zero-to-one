// Seeded-bug spec: a reader sees a part of an open upload (exit 12).
// Bounds: one key, one multipart upload with one or two parts, a plain write of the same key, at most 5 actions.
// Unmodeled: conditional writes, aborted uploads, several uploads of one key, and the 5 MiB minimum of a part.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (R2BucketSimulator).
import { R2BucketSimulator } from './mutants/08-r2-shows-parts.ts';

let bucket = new R2BucketSimulator();
let upload = bucket.createMultipartUpload('object');
let parts: { partNumber: number; etag: string }[] = [];
let visible = 'nothing';
let completed = false;
let steps = 0;

export const uploadNextPart = () => {
  if (steps >= 5 || completed || parts.length === 2) return;
  steps += 1;
  const partNumber = parts.length + 1;
  const { etag } = bucket.uploadPart(upload.uploadId, partNumber, new Uint8Array([partNumber]));
  parts = [...parts, { partNumber, etag }];
};

export const complete = () => {
  if (steps >= 5 || completed || parts.length === 0) return;
  steps += 1;
  bucket.completeMultipartUpload(upload.uploadId, parts);
  completed = true;
  visible = parts.map((part) => part.partNumber).join(',');
};

export const put = () => {
  if (steps >= 5) return;
  steps += 1;
  bucket.put('object', new Uint8Array([9]));
  visible = '9';
};

// Invariant: [Module 08 §4](../../../modules/08-r2-object-storage-and-s3-compatibility.md#4-multipart-uploads-and-invariants)
// A reader sees the object of the last finished write as a whole, and never the parts of an open upload.
export const readersSeeTheLastFinishedWrite = (): boolean =>
  (bucket.get('object')?.body.join(',') ?? 'nothing') === visible;
