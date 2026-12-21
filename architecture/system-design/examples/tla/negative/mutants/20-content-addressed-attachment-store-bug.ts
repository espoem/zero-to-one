// Seeded-bug mutant of ContentAddressedAttachmentStore: final reference release leaves a zero-ref orphan blob.
interface AttachmentBlob {
  readonly sha256: string;
  readonly byteSize: number;
  readonly mimeType: string;
  refCount: number;
}

export class ContentAddressedAttachmentStoreBug {
  private readonly blobs = new Map<string, AttachmentBlob>();
  private readonly messageRefs = new Map<string, string>(); // `${userId}:${emailId}:${filename}` -> sha256
  private readonly digest: (content: string | Uint8Array) => string;

  constructor(
    digest: (content: string | Uint8Array) => string = (content) =>
      typeof content === 'string' ? `key:${content}` : `key:${Array.from(content).join(',')}`,
  ) {
    this.digest = digest;
  }

  putAttachment(params: {
    userId: string;
    emailId: string;
    filename: string;
    content: string | Uint8Array;
    mimeType: string;
  }): { sha256: string; deduplicated: boolean; refCount: number } {
    const refKey = `${params.userId}:${params.emailId}:${params.filename}`;
    const sha256 = this.digest(params.content);

    // Idempotent retry if the exact same user message attachment link already points to this sha256
    const existingSha = this.messageRefs.get(refKey);
    if (existingSha === sha256) {
      const blob = this.blobs.get(sha256)!;
      return { sha256, deduplicated: true, refCount: blob.refCount };
    }

    // Overwrite safety: if `(userId, emailId, filename)` previously referenced a different blob
    // (e.g. user replaced an attachment on a draft), release the old blob reference first!
    if (existingSha !== undefined) {
      this.deleteAttachmentRef({
        userId: params.userId,
        emailId: params.emailId,
        filename: params.filename,
      });
    }

    const byteSize =
      typeof params.content === 'string'
        ? new TextEncoder().encode(params.content).length
        : params.content.byteLength;

    let blob = this.blobs.get(sha256);
    let deduplicated = false;
    if (blob) {
      blob.refCount += 1;
      deduplicated = true;
    } else {
      blob = { sha256, byteSize, mimeType: params.mimeType, refCount: 1 };
      this.blobs.set(sha256, blob);
    }

    this.messageRefs.set(refKey, sha256);
    return { sha256, deduplicated, refCount: blob.refCount };
  }

  deleteAttachmentRef(params: { userId: string; emailId: string; filename: string }): {
    reclaimedBlob: boolean;
    remainingRefs: number;
  } {
    const refKey = `${params.userId}:${params.emailId}:${params.filename}`;
    const sha256 = this.messageRefs.get(refKey);
    if (!sha256) {
      return { reclaimedBlob: false, remainingRefs: 0 };
    }

    this.messageRefs.delete(refKey);
    const blob = this.blobs.get(sha256);
    if (!blob) {
      return { reclaimedBlob: false, remainingRefs: 0 };
    }

    blob.refCount -= 1;
    // Seeded bug: only strictly negative refCounts reclaim a blob.
    if (blob.refCount < 0) {
      this.blobs.delete(sha256);
      return { reclaimedBlob: true, remainingRefs: 0 };
    }
    return { reclaimedBlob: false, remainingRefs: blob.refCount };
  }

  get physicalBlobCount(): number {
    return this.blobs.size;
  }

  get totalPhysicalBytes(): number {
    let sum = 0;
    for (const blob of this.blobs.values()) {
      sum += blob.byteSize;
    }
    return sum;
  }
}
