// Seeded-bug spec: deleteAttachmentRef never reclaims a blob whose refCount reaches 0, violating casRefsReclaimBlobs (exit 12).
// Bounds: users a|b, fixed email e, filenames f1|f2, content x|y, at most 4 put/delete operations. Unmodeled: real SHA-256 digest internals (core uses an injective content key; email-models.ts injects SHA-256), binary payloads, concurrent writers.
// Implementation: architecture/system-design/examples/lib/email-core.ts (ContentAddressedAttachmentStore; SHA-256 adapter in email-models.ts).
import { ContentAddressedAttachmentStoreBug as ContentAddressedAttachmentStore } from './mutants/20-content-addressed-attachment-store-bug.ts';

const store = new ContentAddressedAttachmentStore();
let ref1Active = false;
let ref2Active = false;
let activeRefs = 0;
let steps = 0;

export const putRef1 = (content: 'x' | 'y') => {
  if (steps >= 4) return;
  store.putAttachment({
    userId: 'a',
    emailId: 'e',
    filename: 'f1',
    content,
    mimeType: 'text/plain',
  });
  if (!ref1Active) {
    ref1Active = true;
    activeRefs += 1;
  }
  steps += 1;
};

export const putRef2 = (content: 'x' | 'y') => {
  if (steps >= 4) return;
  store.putAttachment({
    userId: 'b',
    emailId: 'e',
    filename: 'f2',
    content,
    mimeType: 'text/plain',
  });
  if (!ref2Active) {
    ref2Active = true;
    activeRefs += 1;
  }
  steps += 1;
};

export const deleteRef1 = () => {
  if (steps >= 4 || !ref1Active) return;
  store.deleteAttachmentRef({ userId: 'a', emailId: 'e', filename: 'f1' });
  ref1Active = false;
  activeRefs -= 1;
  steps += 1;
};

export const deleteRef2 = () => {
  if (steps >= 4 || !ref2Active) return;
  store.deleteAttachmentRef({ userId: 'b', emailId: 'e', filename: 'f2' });
  ref2Active = false;
  activeRefs -= 1;
  steps += 1;
};

// Invariant: [Module 20 §3.4](../../../modules/20-distributed-email-service.md#34-content-addressed-attachment-deduplication-sha-256-cas--reference-counting) — referenced attachment blobs are reclaimed as soon as the final reference is deleted, physical blobs never outnumber active references, and an empty reference set leaves zero physical bytes.
export const casRefsReclaimBlobs = (): boolean => {
  if (store.physicalBlobCount > activeRefs) return false;
  if (activeRefs === 0 && (store.physicalBlobCount !== 0 || store.totalPhysicalBytes !== 0)) {
    return false;
  }
  return store.physicalBlobCount >= 0 && activeRefs >= 0;
};
