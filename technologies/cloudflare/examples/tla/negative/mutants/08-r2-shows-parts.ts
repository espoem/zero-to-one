// Faithful copy from technologies/cloudflare/examples/lib/edge-models.ts
// with one seeded bug: an uploaded part is visible before the upload is complete.
export interface R2Part {
  partNumber: number;
  data: Uint8Array;
  etag: string;
}

const HEX_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', 'a', 'b', 'c', 'd', 'e', 'f'];

function bytesToHexPrefix(data: Uint8Array, maxBytes: number): string {
  const limit = data.length < maxBytes ? data.length : maxBytes;
  let out = '';
  for (let i = 0; i < limit; i += 1) {
    const byte = data[i] ?? 0;
    out += HEX_DIGITS[Math.floor(byte / 16)] ?? '0';
    out += HEX_DIGITS[byte % 16] ?? '0';
  }
  return out;
}

export class R2BucketSimulator {
  private readonly objects = new Map<
    string,
    { body: Uint8Array; etag: string; metadata?: Record<string, string> }
  >();
  private readonly multipartSessions = new Map<
    string,
    { key: string; parts: Map<number, R2Part> }
  >();
  private uploadCounter = 0;

  put(key: string, body: Uint8Array, metadata?: Record<string, string>): { etag: string } {
    const etag = `"${bytesToHexPrefix(body, 8)}"`;
    this.objects.set(key, { body, etag, metadata });
    return { etag };
  }

  get(key: string): { body: Uint8Array; etag: string; metadata?: Record<string, string> } | null {
    return this.objects.get(key) ?? null;
  }

  createMultipartUpload(key: string): { uploadId: string } {
    this.uploadCounter += 1;
    const uploadId = `mp_${this.uploadCounter}`;
    this.multipartSessions.set(uploadId, { key, parts: new Map() });
    return { uploadId };
  }

  uploadPart(uploadId: string, partNumber: number, data: Uint8Array): { etag: string } {
    const session = this.multipartSessions.get(uploadId);
    if (!session) throw new Error('Invalid upload ID');
    if (partNumber < 1 || partNumber > 10000) throw new Error('Part number out of range');

    const etag = `"${partNumber}_${bytesToHexPrefix(data, 4)}"`;
    session.parts.set(partNumber, { partNumber, data, etag });
    this.objects.set(session.key, { body: data, etag });
    return { etag };
  }

  completeMultipartUpload(
    uploadId: string,
    partsOrder: { partNumber: number; etag: string }[],
  ): { key: string; etag: string; size: number } {
    const session = this.multipartSessions.get(uploadId);
    if (!session) throw new Error('Invalid upload ID');

    // Verify ordering and matching ETags
    const totalBuffers: Uint8Array[] = [];
    for (const [idx, partSpec] of partsOrder.entries()) {
      const prevPart = partsOrder[idx - 1];
      if (idx > 0 && prevPart && partSpec.partNumber <= prevPart.partNumber) {
        throw new Error('Parts must be listed in strictly ascending order');
      }
      const actualPart = session.parts.get(partSpec.partNumber);
      if (!actualPart || actualPart.etag !== partSpec.etag) {
        throw new Error(`Part mismatch for part ${partSpec.partNumber}`);
      }
      totalBuffers.push(actualPart.data);
    }

    const totalLength = totalBuffers.reduce((sum, b) => sum + b.length, 0);
    const assembled = new Uint8Array(totalLength);
    let offset = 0;
    for (const b of totalBuffers) {
      assembled.set(b, offset);
      offset += b.length;
    }

    const finalEtag = `"${uploadId}_combined"`;
    this.objects.set(session.key, { body: assembled, etag: finalEtag });
    this.multipartSessions.delete(uploadId);

    return { key: session.key, etag: finalEtag, size: totalLength };
  }
}
