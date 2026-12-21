// Seeded-bug spec: uploadChunk ignores the range offset, so uploadOffsetAndDigestBoundaryHolds must fail (exit 12).
// Bounds: chunks in {single, two}; tamper in {none, offset, digest}; at most 2 upload scenarios per run.
// Unmodeled: bearer token expiry, HTTP 429 rate limits, cross-repository mount, resumable Location changes, and concurrent uploads.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (OciDistributionClient).
import { OciDistributionClient, computeSha256Digest } from './mutants/distribution-upload-bug.ts';

const asciiBytes = (text: string): Uint8Array =>
  Uint8Array.from(Array.from(text).map((c) => c.charCodeAt(0)));
const concatBytes = (chunks: Uint8Array[]): Uint8Array => {
  let total = 0;
  for (const chunk of chunks) total += chunk.length;
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.length;
  }
  return out;
};

type Chunks = 'single' | 'two';
type Tamper = 'none' | 'offset' | 'digest';

let lastScenario:
  | 'none'
  | 'single-none'
  | 'single-digest'
  | 'two-none'
  | 'two-offset'
  | 'two-digest' = 'none';
let observedStatus: 'unset' | '201' | '400' | '416' | 'other' = 'unset';
let steps: 0 | 1 | 2 = 0;

export const runUploadScenario = (chunks: Chunks, tamper: Tamper) => {
  if (steps >= 2) return;
  if (chunks === 'single' && (tamper === 'offset' || tamper === 'digest')) {
    if (tamper === 'offset') return;
  }
  if (chunks === 'two' && tamper === 'digest') {
    // allowed
  }
  if (chunks === 'single' && tamper === 'digest') {
    // allowed below
  }
  const client = new OciDistributionClient();
  client.authenticate('test/repo', 'token', 100);
  const uploadId = 'u1';
  client.startUpload('test/repo', uploadId);
  const c1 = asciiBytes('CHUNK_ONE_');
  const c2 = asciiBytes('CHUNK_TWO_');
  const full = chunks === 'two' ? concatBytes([c1, c2]) : c1;
  client.uploadChunk(uploadId, c1, 0);
  if (chunks === 'two') {
    client.uploadChunk(uploadId, c2, c1.byteLength);
  }
  let status = 0;
  if (tamper === 'offset') {
    status = client.uploadChunk(uploadId, asciiBytes('X'), 999).status;
  } else {
    const digest = tamper === 'digest' ? `sha256:${'0'.repeat(64)}` : computeSha256Digest(full);
    status = client.finalizeUpload(uploadId, digest).status;
  }
  lastScenario = (
    chunks === 'single'
      ? tamper === 'none'
        ? 'single-none'
        : tamper === 'digest'
          ? 'single-digest'
          : 'single-none'
      : tamper === 'none'
        ? 'two-none'
        : tamper === 'offset'
          ? 'two-offset'
          : 'two-digest'
  ) as typeof lastScenario;
  observedStatus =
    status === 201 ? '201' : status === 400 ? '400' : status === 416 ? '416' : 'other';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 07 §2](../../../../modules/07-oci-distribution-and-registries.md#2-push-and-pull-protocol-state-machines)
// Correct uploads finalize with 201, a mismatched digest fails with 400, and a chunk at a wrong offset is rejected with 416.
export const uploadOffsetAndDigestBoundaryHolds = (): boolean => {
  if (lastScenario === 'single-none' || lastScenario === 'two-none')
    return observedStatus === '201';
  if (lastScenario === 'single-digest' || lastScenario === 'two-digest')
    return observedStatus === '400';
  if (lastScenario === 'two-offset') return observedStatus === '416';
  return true;
};
