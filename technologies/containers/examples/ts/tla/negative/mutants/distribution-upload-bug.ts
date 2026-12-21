// Faithful copy of OciDistributionClient from technologies/containers/examples/ts/lib/containers-model.ts
// with one seeded bug: uploadChunk accepts chunks at any rangeStart instead of returning 416 on offset mismatch.
function utf8Encode(text: string): Uint8Array {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i++) {
    let cp = text.charCodeAt(i);
    if (cp >= 0xd800 && cp <= 0xdbff && i + 1 < text.length) {
      const lo = text.charCodeAt(i + 1);
      if (lo >= 0xdc00 && lo <= 0xdfff) {
        cp = 0x10000 + ((cp - 0xd800) << 10) + (lo - 0xdc00);
        i++;
      }
    }
    if (cp < 0x80) {
      bytes.push(cp);
    } else if (cp < 0x800) {
      bytes.push(0xc0 | (cp >> 6), 0x80 | (cp & 0x3f));
    } else if (cp < 0x10000) {
      bytes.push(0xe0 | (cp >> 12), 0x80 | ((cp >> 6) & 0x3f), 0x80 | (cp & 0x3f));
    } else {
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    }
  }
  return new Uint8Array(bytes);
}

function concatBytes(chunks: Uint8Array[]): Uint8Array {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
}

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

function sha256Hex(input: Uint8Array): string {
  const bitLength = input.length * 8;
  const paddedLength = Math.ceil((input.length + 9) / 64) * 64;
  const padded = new Uint8Array(paddedLength);
  padded.set(input);
  padded[input.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000), false);
  view.setUint32(paddedLength - 4, bitLength >>> 0, false);

  const h = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const w = new Uint32Array(64);
  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15]!;
      const b = w[i - 2]!;
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, hh] = h as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const temp1 = (hh + S1 + ch + SHA256_K[i]! + w[i]!) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      hh = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    h[0] = (h[0]! + a) >>> 0;
    h[1] = (h[1]! + b) >>> 0;
    h[2] = (h[2]! + c) >>> 0;
    h[3] = (h[3]! + d) >>> 0;
    h[4] = (h[4]! + e) >>> 0;
    h[5] = (h[5]! + f) >>> 0;
    h[6] = (h[6]! + g) >>> 0;
    h[7] = (h[7]! + hh) >>> 0;
  }
  let out = '';
  for (const word of h) out += word.toString(16).padStart(8, '0');
  return out;
}

export function computeSha256Digest(content: string | Uint8Array): string {
  const bytes = typeof content === 'string' ? utf8Encode(content) : content;
  return `sha256:${sha256Hex(bytes)}`;
}

export interface DistributionSession {
  repository: string;
  token?: string;
  rateLimitRemaining: number;
}

export class OciDistributionClient {
  public sessions: Map<string, DistributionSession> = new Map();
  public uploadedBlobs: Map<string, Uint8Array> = new Map(); // digest -> content
  public uploadsInProgress: Map<string, { chunks: Uint8Array[]; totalBytes: number }> = new Map();

  public authenticate(repo: string, token: string, rateLimitRemaining = 100): DistributionSession {
    const session = { repository: repo, token, rateLimitRemaining };
    this.sessions.set(repo, session);
    return session;
  }

  public startUpload(repo: string, uploadId: string): { status: number; uploadUrl: string } {
    const session = this.sessions.get(repo);
    if (!session || !session.token) {
      return { status: 401, uploadUrl: '' };
    }
    if (session.rateLimitRemaining <= 0) {
      return { status: 429, uploadUrl: '' };
    }
    session.rateLimitRemaining--;
    this.uploadsInProgress.set(uploadId, { chunks: [], totalBytes: 0 });
    return { status: 202, uploadUrl: `/v2/${repo}/blobs/uploads/${uploadId}` };
  }

  public uploadChunk(
    uploadId: string,
    chunk: Uint8Array,
    _rangeStart: number,
  ): { status: number; error?: string } {
    const upload = this.uploadsInProgress.get(uploadId);
    if (!upload) {
      return { status: 404, error: 'Upload UUID not found' };
    }
    // Seeded bug: range offset validation removed.
    upload.chunks.push(chunk);
    upload.totalBytes += chunk.length;
    return { status: 202 };
  }

  public finalizeUpload(
    uploadId: string,
    expectedDigest: string,
  ): { status: number; digest?: string; error?: string } {
    const upload = this.uploadsInProgress.get(uploadId);
    if (!upload) {
      return { status: 404, error: 'Upload not found' };
    }
    const fullBuffer = concatBytes(upload.chunks);
    const actualDigest = computeSha256Digest(fullBuffer);
    if (actualDigest !== expectedDigest) {
      return {
        status: 400,
        error: `Digest mismatch: expected ${expectedDigest}, calculated ${actualDigest}`,
      };
    }
    this.uploadedBlobs.set(actualDigest, fullBuffer);
    this.uploadsInProgress.delete(uploadId);
    return { status: 201, digest: actualDigest };
  }

  public mountBlob(
    targetRepo: string,
    sourceRepo: string,
    digest: string,
  ): { status: number; mounted: boolean } {
    if (this.uploadedBlobs.has(digest)) {
      return { status: 201, mounted: true };
    }
    return { status: 202, mounted: false };
  }
}
