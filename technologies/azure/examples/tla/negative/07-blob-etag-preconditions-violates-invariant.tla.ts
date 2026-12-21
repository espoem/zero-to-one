// Seeded-bug spec: mutant ignores the If-Match precondition, violating blobPreconditionsHold (exit 12).
// Bounds: one blob ('c','n'), contents 'a' | 'b', one stale/current ETag pair, at most 6 steps. Unmodeled: multiple blobs and containers, concurrent writers interleaved between read and write, server clock, and node:crypto internals beyond deterministic SHA-256 ETags.
// Implementation: technologies/azure/examples/lib/azure-state.ts (VersionedBlobStore, re-exported by azure-models.ts).
import { VersionedBlobStoreBug as VersionedBlobStore } from './mutants/07-blob-etag-preconditions-bug.ts';

let store = new VersionedBlobStore();
let steps = 0;
let created = false;
let lastAcceptedContent = '';
let latestEtag = '';
let staleEtag = '';
let preconditionBreached = false;

export const createOnce = (content: 'a' | 'b') => {
  if (steps >= 6 || created) return;
  const result = store.createOnce('c', 'n', content);
  if (result.status !== 201 || result.etag === undefined) {
    preconditionBreached = true;
  } else {
    created = true;
    lastAcceptedContent = content;
    latestEtag = result.etag;
  }
  steps += 1;
};

export const duplicateCreate = (content: 'a' | 'b') => {
  if (steps >= 6 || !created) return;
  const before = store.getBlob('c', 'n');
  const result = store.createOnce('c', 'n', content);
  const after = store.getBlob('c', 'n');
  if (
    result.status !== 409 ||
    result.code !== 'BlobAlreadyExists' ||
    before.status !== 200 ||
    after.status !== 200 ||
    after.content !== lastAcceptedContent
  ) {
    preconditionBreached = true;
  }
  steps += 1;
};

export const unconditionalOverwrite = (content: 'a' | 'b') => {
  if (steps >= 6 || !created) return;
  const result = store.putBlob('c', 'n', content);
  if (result.status !== 200 || result.etag === undefined || result.etag === latestEtag) {
    preconditionBreached = true;
  } else {
    staleEtag = latestEtag;
    latestEtag = result.etag;
    lastAcceptedContent = content;
  }
  steps += 1;
};

export const conditionalWriteWithCurrentEtag = (content: 'a' | 'b') => {
  if (steps >= 6 || !created) return;
  const result = store.putBlob('c', 'n', content, { ifMatch: latestEtag });
  if (result.status !== 200 || result.etag === undefined) {
    preconditionBreached = true;
  } else {
    staleEtag = latestEtag;
    latestEtag = result.etag;
    lastAcceptedContent = content;
  }
  steps += 1;
};

export const conditionalWriteWithStaleEtag = (content: 'a' | 'b') => {
  if (steps >= 6 || !created || staleEtag === '') return;
  const before = store.getBlob('c', 'n');
  const result = store.putBlob('c', 'n', content, { ifMatch: staleEtag });
  const after = store.getBlob('c', 'n');
  if (
    result.status !== 412 ||
    result.code !== 'PreconditionFailed' ||
    before.status !== 200 ||
    after.status !== 200 ||
    after.content !== lastAcceptedContent ||
    after.etag !== latestEtag
  ) {
    preconditionBreached = true;
  }
  steps += 1;
};

// Invariant: [Module 07 §6.3](../../../modules/07-storage-blob-files-and-data-protection.md#63-optimistic-concurrency-with-etags) — If-None-Match: * never overwrites an existing blob (duplicate create returns 409 and preserves content), and a put with a stale If-Match ETag returns 412 without mutating content or ETag; only the current ETag advances the blob.
export const blobPreconditionsHold = (): boolean => {
  if (preconditionBreached) return false;
  const blob = store.getBlob('c', 'n');
  if (!created) return blob.status === 404;
  if (blob.status !== 200) return false;
  if (blob.content !== lastAcceptedContent) return false;
  if (blob.etag !== latestEtag) return false;
  return true;
};
