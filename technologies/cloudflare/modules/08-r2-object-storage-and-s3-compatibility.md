# Module 08: R2 Object Storage and S3 Compatibility

Object storage is the backbone of modern web applications, housing unstructured assets like media, logs, backups, and machine learning models. Traditional cloud providers (such as Amazon Web Services with S3) employ aggressive data egress fees (typically $0.05 to $0.09 per gigabyte transferred to the internet), creating vendor lock-in and punishing multi-cloud architectures. **Cloudflare R2** eliminates data egress bandwidth fees completely while providing full S3 API compatibility and high-performance native capability bindings for Workers.

---

## 1. Zero-Egress Economics and Architecture

Cloudflare R2 is built on Cloudflare's global edge network, colocating object storage metadata and caching with Anycast routing nodes.

```mermaid
flowchart TD
    subgraph TraditionalS3 ["Legacy Cloud Object Storage (Amazon S3)"]
        S3Bucket[("S3 Storage Bucket")]
        S3Bucket -->|"High Bandwidth Egress Fees ($0.09 / GB)"| InternetClient1["Public Internet Users"]
    end

    subgraph CloudflareR2 ["Cloudflare R2 Edge Storage"]
        R2Bucket[("R2 Storage Bucket")]
        R2Bucket -->|"Zero Egress Bandwidth Fees ($0.00 / GB)"| InternetClient2["Public Internet Users"]
        R2Bucket <-->|"Sub-millisecond Capability Binding"| EdgeWorker["Cloudflare Worker Isolate"]
    end
```

### Economic Model

- **Bandwidth Egress**: **$0.00 / GB** across all global operations.
- **Storage Pricing**: Billed strictly for the stored volume per gigabyte-month (with a free tier of 10 GB/month).
- **Operation Classes**:
  - **Class A Operations** (Mutations: `PutObject`, `CopyObject`, `CreateMultipartUpload`, `ListObjects`): Billed per million operations.
  - **Class B Operations** (Reads: `GetObject`, `HeadObject`): Billed per million operations at a fraction of Class A rates.
- **Multi-Region Replication**: R2 automatically replicates object metadata and blobs to ensure 99.999999999% (11 nines) annual durability.

---

## 2. Direct Worker Capability Bindings

When interacting with R2 from inside a Worker, developers do not need third-party AWS SDKs or credential signing libraries. `workerd` provides native, zero-latency capability bindings via `env.BUCKET`.

```typescript
export interface Env {
  MEDIA_BUCKET: R2Bucket;
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const key = url.pathname.slice(1);

    // 1. GET: Stream object directly to client with HTTP range support
    if (request.method === 'GET') {
      const object = await env.MEDIA_BUCKET.get(key, {
        range: request.headers,
        onlyIf: request.headers,
      });

      if (!object) {
        return new Response('Object Not Found', { status: 404 });
      }

      const headers = new Headers();
      object.writeHttpMetadata(headers);
      headers.set('ETag', object.httpEtag);

      return new Response(object.body, { headers });
    }

    // 2. PUT: Stream upload directly into R2 with custom metadata
    if (request.method === 'PUT') {
      const contentType = request.headers.get('Content-Type') ?? 'application/octet-stream';

      const uploaded = await env.MEDIA_BUCKET.put(key, request.body, {
        httpMetadata: { contentType },
        customMetadata: {
          uploadedBy: 'edge-worker',
          clientIp: request.headers.get('cf-connecting-ip') ?? 'unknown',
        },
      });

      return Response.json({
        key: uploaded.key,
        etag: uploaded.httpEtag,
        size: uploaded.size,
      });
    }

    return new Response('Method Not Allowed', { status: 405 });
  },
};
```

---

## 3. Presigned URLs: Offloading Large Uploads and Downloads

Routing multi-gigabyte uploads (such as user video files) directly through a Worker isolate is an anti-pattern that consumes isolate CPU time and risks exceeding memory ceilings. The standard pattern is generating an **S3-compatible Presigned URL**.

```mermaid
sequenceDiagram
    autonumber
    participant Browser as Client Browser
    participant Worker as Auth Worker (Edge)
    participant R2 as R2 Object Storage

    Browser->>Worker: POST /upload-ticket (Auth Header)
    Note over Worker: Authenticate User & Validate Quota
    Worker->>Worker: Sign AWS SigV4 Presigned URL (Expires in 15m)
    Worker-->>Browser: 200 OK { presignedUrl: "https://...r2.cloudflarestorage.com/..." }

    Browser->>R2: Direct HTTP PUT (Stream 2 GB Payload)
    Note over R2: Authenticate Cryptographic Signature
    R2-->>Browser: 200 OK (Upload Complete)
```

### Implementing Presigned URLs via `@aws-sdk/s3-request-presigner`

```typescript
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';

export async function createUploadPresignedUrl(
  accountId: string,
  accessKeyId: string,
  secretAccessKey: string,
  bucketName: string,
  objectKey: string,
): Promise<string> {
  const s3 = new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: { accessKeyId, secretAccessKey },
  });

  const command = new PutObjectCommand({
    Bucket: bucketName,
    Key: objectKey,
    ContentType: 'application/pdf',
  });

  // URL expires in 900 seconds (15 minutes)
  return await getSignedUrl(s3, command, { expiresIn: 900 });
}
```

---

## 4. Multipart Uploads and Invariants

Uploading files larger than 100 MB requires the **Multipart Upload Protocol**.

```typescript
export async function performMultipartUpload(
  bucket: R2Bucket,
  key: string,
  chunks: Uint8Array[],
): Promise<R2Object> {
  // 1. Initialize session
  const multipart = await bucket.createMultipartUpload(key);

  const completedParts: R2UploadedPart[] = [];

  try {
    // 2. Upload chunks in parallel or sequence
    for (const [index, chunk] of chunks.entries()) {
      const partNumber = index + 1; // 1-indexed

      // Invariant: Parts must be >= 5 MiB (except final part)
      if (index < chunks.length - 1 && chunk.byteLength < 5 * 1024 * 1024) {
        throw new Error(`Part ${partNumber} is smaller than 5 MiB minimum`);
      }

      const uploadedPart = await multipart.uploadPart(partNumber, chunk);
      completedParts.push(uploadedPart);
    }

    // 3. Complete upload: Part numbers MUST be sorted in ascending order
    completedParts.sort((a, b) => a.partNumber - b.partNumber);
    const finalized = await multipart.complete(completedParts);
    return finalized;
  } catch (err) {
    // 4. Abort on failure to avoid orphaned storage charges
    await multipart.abort();
    throw err;
  }
}
```

### Multipart Invariants

- **Minimum Part Size**: Every part except the final part must be at least **5 MiB** (5,242,880 bytes).
- **Ascending Manifest**: When completing the upload, parts must be listed in strictly ascending order (`1, 2, 3...`).
- **Orphaned Storage Cleanup**: Uncompleted multipart sessions consume billable storage until aborted. Lifecycle rules should be configured to abort incomplete multipart uploads after 7 days.

---

## 5. Event Notifications and Asynchronous Edge Pipelines

R2 buckets can emit structured event notifications upon object mutations (`object-create`, `object-delete`) directly to **Cloudflare Queues**.

```mermaid
flowchart LR
    Client["Client / Worker Upload"] -->|"PUT Object"| R2["R2 Storage Bucket"]
    R2 -->|"Emit object-create Event"| Queue["Cloudflare Queue (media-ingest)"]
    Queue --> Batch["Consumer Worker"]
    Batch --> Task1["Generate WebP Thumbnails"]
    Batch --> Task2["Index Metadata in D1 SQL"]
    Batch --> Task3["Send Push Notification"]
```

### Event Payload Schema

```json
{
  "account": "0123456789abcdef",
  "bucket": "media-storage",
  "eventTime": "2026-11-08T18:00:00.000Z",
  "action": "PutObject",
  "object": {
    "key": "invoices/2026-11-08.pdf",
    "size": 154200,
    "eTag": "b10a8db164e0754105b7a99be72e3fe5"
  }
}
```

---

## 6. Lifecycle Policies and Storage Classes

To optimize long-term storage costs, R2 supports automated **Lifecycle Rules**:

- **Infrequent Access (IA)**: Automatically transitions objects that have not been read for 30, 60, or 90 days to a lower storage price tier.
- **Automated Object Expiration**: Deletes ephemeral files (e.g., temporary zip exports or daily log archives) after $N$ days.
- **Incomplete Multipart Aborts**: Automatically cleans up stalled multipart sessions after a configured number of days.

---

## 7. Then vs Now: Object Storage Evolution

| Dimension | Then (Amazon S3 Standard) | Now (Cloudflare R2 2026) | Why It Changed |
| --- | --- | --- | --- |
| Bandwidth Egress Fees | $0.05 to $0.09 per GB transferred | $0.00 per GB (Zero Egress) | Egress fees were artificial vendor lock-in taxes that penalized distributed and multi-cloud systems. |
| Edge Worker Access | Heavy AWS SDK signing libraries over public HTTP | Native in-engine C++ capability bindings (`env.BUCKET`) | Native bindings eliminate SDK bundle bloat, zero out HTTP serialization, and execute at in-memory speed. |
| Event Architecture | Complex AWS SNS -> SQS -> Lambda routing | Native 1-click binding: R2 Event Notifications -> Cloudflare Queues | Greatly simplified infrastructure, eliminated cross-cloud latency, and reduced IAM policy overhead. |
| S3 API Compatibility | Proprietary AWS standard | Full S3-compatible REST API subset (`SigV4`) | Enables drop-in replacement with existing tools (Cyberduck, Terraform, Boto3, AWS CLI). |

---

## 8. Production Gotchas and Edge Failure Modes

1. **Orphaned Multipart Chunks Accumulating Costs**: Uploading parts without calling `complete()` or `abort()` leaves unmerged chunks on disk that accumulate billable storage costs indefinitely. Always attach an automated abort lifecycle rule.
2. **Missing Content-Type Metadata on Upload**: Uploading raw streams without explicitly setting `httpMetadata: { contentType: "image/png" }` causes R2 to default to `application/octet-stream`, forcing downstream browsers to download rather than render images inline.
3. **Attempting to Put Objects Smaller than 5 MiB in Multipart**: Trying to upload 1 MB chunks via `uploadPart()` will throw an invalid part size error upon completion. Single uploads under 5 MiB should use standard `bucket.put()`.

---

## 9. Executable Model: Multipart Manifest Validation and Assembly

<!-- algorithm: R2_MULTIPART_COMPLETE lib=../examples/lib/edge-models.ts#R2BucketSimulator -->

```text
R2_MULTIPART_COMPLETE(uploadId, partsOrder)
1   session = multipartSessions.get(uploadId)
2   if session is missing then throw "Invalid upload ID"
3   totalBuffers = empty list
4   for idx = 0 to length(partsOrder) - 1
5       // invariant: listed part numbers are strictly ascending and every ETag matches the uploaded part
6       if idx > 0 and partsOrder[idx].partNumber <= partsOrder[idx - 1].partNumber
7           throw "Parts must be listed in strictly ascending order"
8       actualPart = session.parts.get(partsOrder[idx].partNumber)
9       if actualPart is missing or actualPart.etag != partsOrder[idx].etag
10          throw "Part mismatch for part <number>"
11      append actualPart.data to totalBuffers
12  assembled = concatenate(totalBuffers)
13  store assembled under session.key with combined ETag
14  delete uploadId from multipartSessions
15  return (session.key, combinedEtag, length(assembled))
```

Validating order and ETags before concatenation guarantees that a rejected manifest leaves the object store untouched and preserves the uploaded byte order on success. Implemented in [`../examples/lib/edge-models.ts`](../examples/lib/edge-models.ts) (`R2BucketSimulator.completeMultipartUpload`) and bounded-checked in `../examples/tla/08-r2-multipart.tla.ts` (bounds: two parts, ascending and descending manifests, 4 actions). Complexity is O(p) manifest checks plus O(total bytes) assembly time and space for the assembled object.

**Optimizations:** fuse validation with concatenation in one pass instead of re-reading the manifest (trade-off: a failed late check has already copied earlier part buffers in streaming implementations, so validating metadata before allocating output is preferable); aborting incomplete sessions and lifecycle rules reclaim orphaned parts (trade-off: a crashed uploader loses resumability after abort).

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Presigned upload URL leaks before its expiry window ends**

- **Naive assumption / failure mode:** a short-lived presigned URL is safe because only the authenticated browser receives it.
- **Mechanism and observable signal:** URLs can leak through browser history, analytics, proxy logs, or screenshots, and anyone holding the URL can `PUT` to the signed object key until expiry; storage audit logs show an unexpected overwrite or object version from an unknown client.
- **Production practice and trade-off:** keep expiry short, bind keys to server-generated unpredictable paths, validate content length or checksum at the storage layer, and rotate keys on suspected leaks; the trade-off is tighter upload constraints and more ticket round trips in exchange for a smaller exposure window.

**Case 2: Object notifications feed a consumer that writes back into its own bucket**

- **Naive assumption / failure mode:** attaching an `object-create` notification to a media bucket only invokes the thumbnail pipeline once per uploaded original.
- **Mechanism and observable signal:** the consumer stores each generated thumbnail in the same bucket, which emits another `object-create` event, producing a self-sustaining feedback loop; the queue backlog and storage operation counts grow without new user uploads.
- **Production practice and trade-off:** route derived outputs to a separate bucket or filter events by key prefix and action, or add an explicit marker in the event payload path; the trade-off is another bucket or filter rule versus an unbounded event loop.

**Case 3: At-least-once event delivery duplicates downstream side effects**

- **Naive assumption / failure mode:** every R2 notification reaches the media queue exactly once, so the consumer can send a push notification per event without deduplication.
- **Mechanism and observable signal:** queue redelivery after an isolate eviction or retry replays the same object event, producing duplicate thumbnail jobs and duplicate push notifications even though the object bytes are identical.
- **Production practice and trade-off:** key idempotency on the object key plus ETag or the event identifier and persist a compact deduplication record before side effects; the trade-off is extra state storage and lookup latency for exactly-once effects.

## Expert and Niche Boundary Cases

- **Multipart completion rejects non-ascending manifests — Trigger:** a client submits [`partNumber`] entries out of ascending order or with a mismatched ETag. **Observable signal:** the out-of-order completion throws the ascending-order error before replacing the object, while an ascending manifest completes with the combined byte sequence. **Blast radius:** an accepted misordered manifest would silently corrupt the assembled object and break downstream checksum expectations. **Decision/containment rule:** sort the manifest by part number and compare each ETag to the upload response before calling `complete()`. Proof: [`../examples/05-r2-workflows.test.ts`](../examples/05-r2-workflows.test.ts) › `"enforces strictly ascending part numbers and etag verification in R2 multipart uploads"` — asserts that a descending manifest throws `"Parts must be listed in strictly ascending order"` and that an ascending manifest completes with size 6 and bytes `[1, 2, 3, 4, 5, 6]`.
- **Part numbers are bounded to 1–10,000 — Trigger:** a multipart uploader labels a part with 0 or 10,001. **Observable signal:** uploadPart rejects with a part-number range error before any session data is stored. **Blast radius:** a corrupt manifest or truncated object if out-of-range values were accepted into the manifest. **Decision/containment rule:** validate part numbering client-side and split very large uploads into at most 10,000 parts with each non-final part at least 5 MiB. Proof: non-executable — the seeded harness covers manifest ordering, not the 1–10,000 range guard in `uploadPart`; see [§4 Multipart Uploads and Invariants](#4-multipart-uploads-and-invariants).
- **Zero-egress pricing changes architectural selection — Trigger:** a workload downloads multi-terabyte objects across cloud boundaries. **Observable signal:** storage bills show no egress bandwidth line item, changing total cost of ownership versus S3-style providers. **Blast radius:** architecture and vendor decisions rather than per-request behavior; no isolate invariant is involved. **Decision/containment rule:** compare storage, Class A/B operations, and retrieval patterns rather than assuming egress dominates cost. Proof: non-executable — pricing and billing economics cannot be exercised by the hermetic code suite; see [§1 Zero-Egress Economics and Architecture](#1-zero-egress-economics-and-architecture).

## Continuity

- **Previous module:** [Module 07: D1 SQL and Hyperdrive](07-d1-sql-and-hyperdrive.md) covers structured relational rows; R2 stores large binary objects outside database size ceilings.
- **Next module:** [Module 09: Queues and Durable Workflows](09-queues-and-durable-workflows.md) consumes R2 event notifications and orchestrates durable multi-step background pipelines.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — Module 08 is route stop 8 of 12.
- **Cross-track ownership:** [cloud-foundations · Module 07 §1: Object Storage: Durability vs. Availability](../../../architecture/cloud-foundations/modules/07-storage-classes-and-durability.md#1-object-storage-durability-vs-availability) owns object storage durability, availability, and tiering theory; this track adds R2 zero-egress economics, capability bindings, and multipart protocol invariants.

---

## Interview Drill

<details><summary>1. What is the economic and operational advantage of Cloudflare R2's zero-egress pricing model?</summary>

Traditional cloud providers charge between $0.05 and $0.09 per gigabyte when clients download objects from storage to the internet. For video streaming, data warehousing, or software distribution, egress fees frequently dwarf actual storage costs and create financial lock-in. R2 charges $0.00 for data egress bandwidth, billing only for storage volume and standard Class A/B API operations. This allows architects to build multi-cloud architectures, stream heavy media, and train AI models across different providers without bandwidth penalties.

</details>

<details><summary>2. How do native Worker bindings (`env.BUCKET`) outperform third-party AWS S3 SDKs in edge compute environments?</summary>

Using the AWS S3 SDK requires importing large JavaScript libraries that implement AWS Signature Version 4 (SigV4) cryptographic signing. This inflates the Worker's bundle size, slows cold starts, and wastes CPU cycles calculating HMAC-SHA256 signatures over public HTTP requests. Native R2 capability bindings (`env.BUCKET.put`, `.get`) are C++ primitives compiled directly into `workerd`. They communicate directly with R2 storage clusters over Cloudflare's private network without cryptographic signing overhead or external HTTP round-trips.

</details>

<details><summary>3. Why should client browser uploads exceeding 100 MB use Presigned URLs rather than routing through a Worker?</summary>

Routing large file uploads directly through a Worker isolate forces the edge node to ingest and buffer incoming bytes through the isolate runtime. This consumes active CPU-time quotas, increases memory consumption against the 128 MB isolate heap ceiling, and risks connection drops if the client connection is slow. Generating an S3-compatible Presigned URL allows the client to upload directly to R2 storage endpoints, bypassing Worker compute entirely and offloading network transfer to Cloudflare's edge storage infrastructure.

</details>

<details><summary>4. What are the strict invariants governing S3/R2 multipart uploads?</summary>

Multipart uploads require that: (1) every part uploaded must be at least 5 MiB (5,242,880 bytes) in size, with the exception of the final part; (2) parts must be indexed with part numbers between 1 and 10,000; (3) when completing the upload, the manifest must list part numbers in strictly ascending numerical order along with their exact matching ETags. Violating any of these rules causes the completion call to reject with an error.

</details>

<details><summary>5. How do R2 Event Notifications streamline asynchronous media processing pipelines?</summary>

R2 Event Notifications automatically emit lifecycle messages (such as `PutObject` or `DeleteObject`) to a connected Cloudflare Queue whenever objects mutate. This eliminates the need for expensive polling scripts (`list()`). A consumer Worker attached to the Queue ingests events in batches with automatic retries, allowing decoupled, horizontally scalable media transcoding, metadata indexing in D1, and push notifications.

</details>
