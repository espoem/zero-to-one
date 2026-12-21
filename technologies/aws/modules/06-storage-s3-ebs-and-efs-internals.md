# Module 06: Storage: S3, EBS, and EFS Internals

Cloud storage systems present distinct trade-offs across latency, consistency models, throughput scalability, access protocols, and economic tiering. In Amazon Web Services, storage divides into three foundational modalities: **Amazon S3** (distributed object store accessed over HTTP/REST with strong consistency), **Amazon EBS** (low-latency block devices attached via PCIe/NVMe to EC2 instances), and **Amazon EFS** (distributed, POSIX-compliant network file systems accessed over NFSv4.1).

---

## 1. Amazon S3 Storage Engine & Consistency Model

Amazon Simple Storage Service (Amazon S3) is a massively distributed key-value object store designed to deliver 99.999999999% (11 9's) of data durability across multiple physical facilities within an AWS Region.

```mermaid
flowchart TD
    subgraph ClientLayer ["Client Application"]
        Client["Client / AWS SDK v3"]
    end

    subgraph ConsistencyEngine ["Amazon S3 Distributed Storage Engine"]
        FrontEnd["S3 Front-End Fleet (REST API / SigV4)"]
        MetadataFleet["Distributed Strong Consistency Metadata Layer"]
        StorageNodes["Multi-AZ Storage Node Fleet (Erasure-Coded Chunks)"]

        FrontEnd -->|"1. Atomic PutObject"| MetadataFleet
        MetadataFleet -->|"2. Synchronous Replicated Write"| StorageNodes
        StorageNodes -->|"3. Multi-Node Quorum Commit"| MetadataFleet
        MetadataFleet -->|"4. 200 OK with ETag"| FrontEnd
        FrontEnd -->|"5. HTTP 200 OK"| Client
    end

    Client -->|"6. Immediate GetObject (Guaranteed New Data)"| FrontEnd
```

### Strong Read-After-Write Consistency

Historically, Amazon S3 operated under an eventual consistency model for overwrite PUTs and DELETEs: reading an object immediately after overwriting or deleting it could return the stale object version or a transient 404. In December 2020, AWS upgraded Amazon S3 to provide **strong read-after-write consistency** at zero additional cost and without latency penalties across all AWS commercial and GovCloud regions:

- **Scope**: Applies to `PUT`, `POST`, and `DELETE` requests of both brand new objects and overwritten objects, as well as bucket metadata and tag updates.
- **Listing Consistency**: Read-after-write consistency extends to bucket object listings (`ListObjectsV2`). Immediately after writing or deleting an object, listing the bucket prefix deterministically reflects the change.
- **Architectural Impact**: Eliminates the need for external caching and synchronization layers (such as the open-source `S3Guard` library or secondary DynamoDB index trackers), allowing big data engines (Apache Spark, Trino, Presto) to read direct query output from S3 without race conditions.

### Atomic Conditional Writes

Concurrent writers to the same S3 key traditionally resulted in last-writer-wins race conditions. S3 supports atomic conditional writes using HTTP conditional headers:

- `If-None-Match: *`: Guarantees that the `PutObject` or `CompleteMultipartUpload` request succeeds only if the target object key does not already exist in the bucket. If the key exists, S3 halts the upload and returns HTTP 412 (`PreconditionFailed`), preventing mutual overwrite collisions in distributed lock implementations or ingestion pipelines.
- `If-Match: <ETag>`: Enforces optimistic concurrency control. The upload succeeds only if the existing object matches the provided ETag, ensuring that intermediate modifications by other workers abort the transaction.

```bash
# Atomic upload: Write new object only if no object exists at that key
aws s3api put-object \
  --bucket corporate-ledger-vault \
  --key balances/account-901.json \
  --body account-901.json \
  --if-none-match "*"
```

---

## 2. Request Rate Scaling and Prefix Partitioning

Amazon S3 scales horizontally by automatically distributing object keys across internal storage partitions.

```mermaid
flowchart TD
    subgraph SinglePrefix ["Sustained High Traffic on Single Prefix"]
        P1["Prefix: telemetry/v1/ (exceeds 3,500 PUT/s)"]
        Splitter["S3 Partition Engine (Detects Partition Saturation)"]
        P1 --> Splitter
        Splitter -->|"Autonomous Partition Split"| PartA["Sub-Partition: telemetry/v1/a.."]
        Splitter -->|"Autonomous Partition Split"| PartB["Sub-Partition: telemetry/v1/b.."]
        Splitter -->|"Autonomous Partition Split"| PartZ["Sub-Partition: telemetry/v1/z.."]
    end
```

### Baseline Request Rate Limits per Prefix

Each partitioned prefix in an Amazon S3 bucket natively supports:

- **3,500 PUT/POST/DELETE** requests per second.
- **5,500 GET/HEAD** requests per second.

These quotas apply **per partitioned prefix**, not per bucket. A bucket containing 10 distinct prefixes can achieve an aggregate throughput of 35,000 PUT requests and 55,000 GET requests per second without configuration changes.

Verified implementation: [`06-s3-prefix-partitioning.ts`](../examples/lib/06-s3-prefix-partitioning.ts) (`S3BucketPartitionSimulation`).

<!-- algorithm: S3_PUT_OBJECT lib=../examples/lib/06-s3-prefix-partitioning.ts#S3BucketPartitionSimulation -->

```text
S3_PUT_OBJECT(bucketState, key, content, preconditions)
 1  prefix ← directory portion of key up to and including the last "/"
 2  partition ← findOrCreatePartition(bucketState, prefix)
 3  partition.currentPuts ← partition.currentPuts + 1
 4  if partition.currentPuts > 3500 then
 5    // invariant: split count advances once per crossing of the 3,500 PUT/s threshold on a prefix
 6    bucketState.partitionSplits ← bucketState.partitionSplits + 1
 7    record sub-partitions for the saturated prefix
 8  existing ← bucketState.objects[key]
 9  // invariant: conditional preconditions reject stale writes with 412 without changing the stored object
10  if preconditions.ifNoneMatch = "*" and existing exists then return 412 PreconditionFailed
11  if preconditions.ifNoneMatch is ETag and existing.etag = preconditions.ifNoneMatch then return 412 PreconditionFailed
12  if preconditions.ifMatch exists and (existing missing or existing.etag ≠ preconditions.ifMatch) then return 412 PreconditionFailed
13  etag ← quoted md5Hex(content)
14  bucketState.objects[key] ← new stored object with etag, content, versionId, lastModified
15  return 200 OK with etag and partitionId
```

**Optimizations:** Checking preconditions before hashing or allocating a version ID avoids wasted storage work on rejected writes; maintaining per-prefix counters makes split detection O(1) per request while costing one map lookup per operation, and lazy partition creation avoids pre-provisioning empty prefixes. **Complexity:** O(1) average hash-map operations plus O(L) time to hash content of length L; O(objects + prefixes) space.

### Autonomous Prefix Partition Splitting

When an application generates sustained request volume exceeding baseline thresholds on a specific prefix, S3 automatically detects the I/O concentration:

1. S3 dynamically splits the underlying index partition hosting the prefix.
2. The prefix divides into sub-partitions based on key character boundaries (e.g., `telemetry/2026/01/` through `telemetry/2026/12/`).
3. Each new partition inherits the full 3,500 PUT / 5,500 GET baseline request capacity.
4. If traffic surges instantly without a gradual ramp-up (e.g., jumping from 100 to 50,000 requests in 1 second), S3 returns HTTP 503 (`SlowDown`) while partition splitting executes. AWS SDKs automatically catch 503 errors and apply exponential backoff with jitter.

### The Obsolete Hash-Prefixing Anti-Pattern

Prior to 2018, S3 partitions did not split dynamically across lexicographical boundaries. Engineers were advised to prepend random MD5 or hexadecimal hashes to keys (e.g., `s3://bucket/2a8f-orders/` and `s3://bucket/9f1c-orders/`) to distribute load across internal partitions.

With modern autonomous partition splitting, **hash-prefixing is an obsolete anti-pattern**. Applications should organize data using clean, logical, human-readable directory structures (e.g., `s3://bucket/tenant=acme/year=2026/month=11/`). S3 splits prefixes internally regardless of naming patterns.

---

## 3. S3 Express One Zone: Sub-10ms High-Performance Storage

Introduced to support latency-sensitive analytics, machine learning training checkpoints, and real-time interactive applications, **Amazon S3 Express One Zone** represents a distinct storage tier engineered for raw performance.

```mermaid
flowchart LR
    subgraph StandardS3 ["S3 Standard (Multi-AZ Architecture)"]
        StdApp["Application"] -->|"Internet / Direct Gateway"| StdS3["S3 Standard Regional Storage"]
        StdS3 --> AZ1["AZ-A Storage Nodes"]
        StdS3 --> AZ2["AZ-B Storage Nodes"]
        StdS3 --> AZ3["AZ-C Storage Nodes"]
    end

    subgraph ExpressS3 ["S3 Express One Zone (Single-AZ Co-located)"]
        ComputeCluster["Compute (EC2 / EKS / SageMaker in AZ-A)"]
        DirBucket["Directory Bucket (Co-located in AZ-A)"]
        ComputeCluster <-->|"Sub-10ms Latency (Direct NVMe Interface)"| DirBucket
    end
```

### Architecture and Performance Characteristics

- **Directory Buckets**: Unlike standard S3 general-purpose buckets, Express One Zone objects reside inside specialized **directory buckets** named with an AZ suffix (e.g., `my-bucket--use1-az1--x-s3`).
- **Single-AZ Co-location**: Data is physically stored in the same Availability Zone as the compute cluster, removing inter-AZ network transit hops.
- **Latency**: Delivers consistent **single-digit millisecond (sub-10ms) data access latencies**, up to 10× faster than S3 Standard.
- **Cost Structure**: Reduces request costs by 50% compared to S3 Standard, while charging a higher baseline per-gigabyte storage fee, making it ideal for compute-heavy workloads where data is read and written millions of times per day.
- **Appendable Objects**: Supports direct data appends to existing objects without rewriting the entire payload, dramatically accelerating log ingestion and streaming checkpoints.

### Session-Based Authentication (`CreateSession`)

Standard S3 calculates an HMAC-SHA256 SigV4 signature for every individual HTTP request, introducing measurable CPU overhead when issuing tens of thousands of requests per second. S3 Express One Zone replaces per-request SigV4 hashing with **session-based authentication**:

1. The client issues an initial `CreateSession` API call using standard IAM credentials.
2. S3 returns an ephemeral session token valid for 5 minutes.
3. Subsequent requests authenticate using the lightweight session token header, reducing request processing overhead and client-side CPU load.

---

## 4. S3 Storage Class Hierarchy & Intelligent-Tiering

Amazon S3 offers a granular spectrum of storage classes optimized for access patterns, retrieval latency, and cost.

| Storage Class | Availability Zones | Minimum Duration | Minimum Billable Size | Retrieval Latency | Retrieval Fee | Best Use Case |
| --- | :-: | :-: | :-: | :-: | :-: | --- |
| **S3 Standard** | $\ge 3$ | None | None | Milliseconds | None | Active data, dynamic web assets, gaming. |
| **S3 Express One Zone** | 1 | None | None | Single-digit ms | None | ML training checkpoints, real-time analytics. |
| **S3 Standard-IA** | $\ge 3$ | 30 days | 128 KB | Milliseconds | Per GB retrieved | Disaster recovery backups, older active logs. |
| **S3 One Zone-IA** | 1 | 30 days | 128 KB | Milliseconds | Per GB retrieved | Reproducible secondary backups, thumbnails. |
| **S3 Glacier Instant Retrieval** | $\ge 3$ | 90 days | 128 KB | Milliseconds | Per GB retrieved | Medical records, news archives accessed 1x/year. |
| **S3 Glacier Flexible Retrieval** | $\ge 3$ | 90 days | None | 1–5m (Expedited) \| 3–5h (Std) \| 5–12h (Bulk) | Per GB retrieved | Compliance archives, annual regulatory audits. |
| **S3 Glacier Deep Archive** | $\ge 3$ | 180 days | None | 12 hours (Std) \| 48 hours (Bulk) | Per GB retrieved | 7–10 year regulatory legal retention, raw tape replacement. |

### Minimum Duration and Billable Size Penalties

Two critical economic traps govern Infrequent Access (IA) and Glacier classes:

1. **Minimum Duration Charge**: If an object stored in S3 Standard-IA is deleted, overwritten, or transitioned to another tier 10 days after creation, AWS bills for the full **30-day minimum duration**. Transitioning to Glacier Deep Archive and deleting after 20 days incurs a **180-day billable penalty**.
2. **Minimum Billable Size (128 KB)**: Objects smaller than 128 KB stored in Standard-IA or Glacier are billed for a full 128 KB of storage capacity. Storing millions of 5 KB JSON documents in Standard-IA results in massive cost inflation.

```mermaid
flowchart TD
    subgraph IntelligentTieringEngine ["S3 Intelligent-Tiering Lifecycle Automation"]
        Freq["Frequent Access Tier (Baseline Storage Rate)"]
        Infreq["Infrequent Access Tier (Auto-moved after 30 days unaccessed)"]
        ArchiveInstant["Archive Instant Access Tier (Auto-moved after 90 days unaccessed)"]
        ArchiveOpt["Archive Access Tier (Optional: 90-730 days)"]
        DeepArchiveOpt["Deep Archive Access Tier (Optional: 180-730 days)"]

        Freq -->|"30 Days Inactive"| Infreq
        Infreq -->|"60 Days Inactive (90 total)"| ArchiveInstant
        ArchiveInstant -.->|"Configured Rule"| ArchiveOpt
        ArchiveOpt -.->|"Configured Rule"| DeepArchiveOpt

        Infreq -->|"Read Access"| Freq
        ArchiveInstant -->|"Read Access"| Freq
        ArchiveOpt -->|"Read Access (Async)"| Freq
        DeepArchiveOpt -->|"Read Access (Async)"| Freq
    end
```

### S3 Intelligent-Tiering Mechanics

S3 Intelligent-Tiering automates cost optimization for datasets with unknown, changing, or unpredictable access patterns:

- **Zero Retrieval Fees**: Unlike manual IA or Glacier classes, Intelligent-Tiering charges **zero data retrieval fees** when cold objects are accessed.
- **Automated Two-Way Tiering**: Objects automatically move to Infrequent Access after 30 consecutive days of inactivity, and to Archive Instant Access after 90 days. When an object is read, S3 automatically moves it back to the Frequent Access tier with millisecond latency.
- **Monitoring Fee**: A tiny monthly per-object monitoring fee applies to objects $\ge 128$ KB (objects $< 128$ KB remain in the Frequent tier without monitoring charges).

---

## 5. S3 Data Protection: Object Lock, Versioning, and Compliance

Organizations handling financial data (SEC Rule 17a-4), healthcare records (HIPAA), or judicial evidence require Write-Once-Read-Many (WORM) storage guarantees.

```mermaid
flowchart TD
    subgraph ObjectLockModes ["Amazon S3 Object Lock Modalities"]
        direction TB
        subgraph GovMode ["Governance Mode (Flexible Team Guardrail)"]
            GovRule["Retention Period: e.g., 3 Years"]
            GovAllow["Can be deleted or shortened ONLY by principals with:"]
            GovPerm["'s3:BypassGovernanceRetention' permission"]
            GovHeader["Must pass 'x-amz-bypass-governance-retention:true'"]
        end

        subgraph CompMode ["Compliance Mode (Strict SEC WORM Compliance)"]
            CompRule["Retention Period: e.g., 7 Years"]
            CompDeny["CANNOT be deleted or overwritten by ANY principal"]
            CompRoot["Even AWS ROOT ACCOUNT cannot delete or shorten"]
            CompExtend["Retention period can ONLY be extended, never decreased"]
        end

        subgraph LegalHoldMode ["Legal Hold (Indefinite Investigation Lock)"]
            LHFlag["Independent Boolean Flag (ON / OFF)"]
            LHDuration["No Expiration Date; persists until explicitly removed"]
            LHPerm["Controlled via 's3:PutObjectLegalHold'"]
        end
    end
```

### Governance Mode vs Compliance Mode

- **Governance Mode**: Protects objects from accidental deletion by standard users. Users with specific IAM permissions (`s3:BypassGovernanceRetention`) can bypass the lock or delete the object version by explicitly providing the `x-amz-bypass-governance-retention:true` request header. Useful for testing retention configurations and allowing administrative cleanup.
- **Compliance Mode**: Guarantees immutable WORM compliance. No IAM principal—including the AWS Account Root User and AWS Support engineers—can delete the locked object version, overwrite it, or shorten the retention window until the retention period elapses. Once set, compliance mode cannot be disabled or downgraded.
- **Legal Hold**: An independent toggle that places an indefinite hold on an object version without setting a retention date. An object under Legal Hold cannot be deleted until an authorized principal explicitly removes the hold flag via `s3:PutObjectLegalHold`.

---

## 6. Replication Mechanics: Cross-Region (CRR) and Same-Region (SRR)

Amazon S3 Replication automatically replicates objects asynchronously across buckets in different regions (Cross-Region Replication / CRR) or within the same region across accounts (Same-Region Replication / SRR).

### Replication Prerequisites and Guarantees

1. **S3 Versioning**: Must be explicitly enabled on both source and target buckets.
2. **IAM Service Role**: S3 requires an IAM role with read permissions on the source bucket and write (`s3:ReplicateObject`, `s3:ObjectOwnerOverrideToBucketOwner`) permissions on the target bucket.
3. **Replication Time Control (RTC)**: Standard replication offers no delivery SLA. For mission-critical compliance and disaster recovery, enabling **S3 Replication Time Control (S3 RTC)** provides a formal Service Level Agreement: **99.9% of newly uploaded objects are replicated within 15 minutes**, backed by CloudWatch metrics tracking replication latency, pending bytes, and pending operations.

```mermaid
flowchart LR
    subgraph SourceRegion ["Source Region: us-east-1"]
        SrcBucket["Source Bucket (Versioning Enabled)"]
    end

    subgraph ReplicationPipeline ["S3 Managed Asynchronous Replication Engine"]
        RTC["Replication Time Control (99.9% in 15 Minutes SLA)"]
        KMSDecrypt["KMS Decrypt (Source Key)"]
        KMSEncrypt["KMS Encrypt (Target Key)"]
    end

    subgraph TargetRegion ["Target Region: eu-central-1"]
        TgtBucket["Target Bucket (Bucket Owner Enforced)"]
    end

    SrcBucket -->|"New Object PUT"| RTC
    RTC --> KMSDecrypt
    KMSDecrypt --> KMSEncrypt
    KMSEncrypt -->|"Write Replica"| TgtBucket
```

### Bucket Owner Enforced Setting

Historically, S3 evaluated object access using legacy Access Control Lists (ACLs). When an external account uploaded an object into a customer bucket, the external account owned the object, preventing the bucket owner from accessing or replicating it unless ACLs were manually granted.

Modern AWS security standards require enabling **Bucket Owner Enforced** (S3 Object Ownership):

- Disables all legacy S3 ACLs bucket-wide.
- Every object uploaded to the bucket—regardless of the uploader's AWS account—is automatically owned by the bucket owner.
- Simplifies authorization to 100% IAM and bucket resource policies.

---

## 7. Presigned URLs and SigV4 Cryptographic Delegation

Presigned URLs delegate temporary read or write permissions to external clients without requiring IAM user credentials or granting public access to the bucket.

```mermaid
sequenceDiagram
    autonumber
    participant Client as Web / Mobile Client
    participant App as Backend API (Lambda / ECS)
    participant S3 as Amazon S3 Endpoint

    Client->>App: POST /upload-request (file: report.pdf)
    Note over App: Assumes IAM Role or uses STS credentials
    Note over App: Computes SigV4 Canonical Request & HMAC-SHA256 Signature
    App-->>Client: Returns Presigned URL (Valid for 15 Minutes)

    Client->>S3: PUT https://bucket.s3.eu-central-1.amazonaws.com/report.pdf?X-Amz-Signature=...
    Note over S3: Validates SigV4 Signature, Expiration & STS Token
    S3-->>Client: HTTP 200 OK (Upload Successful)
```

### Signature Version 4 Derivation

The application constructs a canonical HTTP request (method, URI, query parameters, headers) and derives a signing key through a series of chained HMAC-SHA256 calculations: $$\text{DateKey} = \text{HMAC-SHA256}(\text{"AWS4"} + \text{SecretKey}, \text{DateStamp})$$ $$\text{RegionKey} = \text{HMAC-SHA256}(\text{DateKey}, \text{Region})$$ $$\text{ServiceKey} = \text{HMAC-SHA256}(\text{RegionKey}, \text{"s3"})$$ $$\text{SigningKey} = \text{HMAC-SHA256}(\text{ServiceKey}, \text{"aws4-request"})$$

### The Token Expiration Boundary Trap

A critical security and engineering boundary governs presigned URL expiration:

- **IAM User Credentials**: A presigned URL created using long-term IAM user access keys can specify an expiration window of up to **7 days (604,800 seconds)**.
- **STS Assumed Role Credentials**: If the presigned URL is generated by an EC2 instance profile, ECS task role, or Lambda function execution role, the credentials originate from AWS STS. The presigned URL's maximum lifetime is **strictly bounded by the remaining lifetime of the temporary STS token**. Even if the code specifies `expiresIn: 86400` (24 hours), the presigned URL becomes invalid the moment the temporary STS token expires (typically 1 hour, or up to 12 hours max for assumed roles).

---

## 8. Amazon EBS Block Storage: gp3 vs io2 Block Express

Amazon Elastic Block Store (Amazon EBS) provides raw, unformatted, block-level storage volumes attached directly over the AWS Nitro NVMe bus to EC2 instances.

```mermaid
flowchart TD
    subgraph EBSArchitectures ["Amazon EBS Storage Architecture Comparison"]
        direction TB
        subgraph GP3 ["General Purpose SSD (gp3)"]
            GP3Base["Baseline: 3,000 IOPS & 125 MB/s (FREE with any size)"]
            GP3Scale["Independent Scaling: Up to 16,000 IOPS & 1,000 MB/s"]
            GP3Decoupled["Decoupled Storage & Performance (No need to buy GB for IOPS)"]
            GP3Durability["Durability: 99.8% to 99.9% (Annual Failure Rate 0.1-0.2%)"]
        end

        subgraph IO2 ["Provisioned IOPS SSD (io2 Block Express)"]
            IO2Base["Sub-millisecond Latency on Nitro-based Instances"]
            IO2Scale["Massive Scale: Up to 256,000 IOPS & 4,000 MB/s per volume"]
            IO2Ratio["IOPS to Storage Ratio: 1,000:1 (up to 256,000 IOPS on 256 GiB)"]
            IO2Durability["Durability: 99.999% (Five 9s, 100x more durable than gp3)"]
            IO2Multi["Multi-Attach: Attach same volume to up to 16 Nitro instances"]
        end
    end
```

### Comparison Matrix: gp3 vs io2 Block Express

| Metric / Parameter | gp3 (General Purpose SSD) | io2 Block Express (Provisioned IOPS) |
| --- | --- | --- |
| **Target Workload** | Boot volumes, virtual desktops, medium databases, dev/test. | Mission-critical relational databases (SAP HANA, Oracle, MS SQL, Aurora). |
| **Baseline Performance** | 3,000 IOPS and 125 MB/s included with volume price. | 100 IOPS baseline; scales with provisioned IOPS. |
| **Maximum IOPS** | 16,000 IOPS | 256,000 IOPS |
| **Maximum Throughput** | 1,000 MB/s | 4,000 MB/s |
| **Latency Profile** | Single-digit millisecond (3–5 ms) | Sub-millisecond (typically $< 1$ ms) |
| **Durability (AFR)** | 99.8%–99.9% (0.1%–0.2% annual failure rate) | 99.999% (0.001% annual failure rate) |
| **Multi-Attach Support** | No | Yes (attach to up to 16 Nitro instances in same AZ) |

### Multi-Attach Limits and Clustered File Systems

`io2 Block Express` supports attaching a single EBS volume to up to 16 Nitro EC2 instances located within the same Availability Zone.

- **The Data Corruption Trap**: Standard file systems (ext4, XFS, NTFS) assume exclusive control over raw block pointers, caching inode allocations in host RAM. Attaching an ext4 volume to multiple EC2 instances causes immediate data corruption as hosts overwrite each other's block tables unawares.
- **Required Architecture**: Multi-Attach requires a **clustered file system** with distributed lock managers (such as GFS2, OCFS2, or clustered database engines like Oracle RAC) that coordinate disk writes across nodes.

---

## 9. Amazon EFS: Distributed POSIX Shared File System

Amazon Elastic File System (Amazon EFS) is a serverless, fully elastic network file system conforming to POSIX standards, accessible simultaneously from thousands of EC2 instances, ECS containers, and Lambda functions over **NFSv4.1**.

```mermaid
flowchart TD
    subgraph EFSFleet ["Amazon EFS Architecture (Multi-AZ File System)"]
        direction TB
        LockManager["Distributed POSIX Lock Manager & Metadata Cluster"]
        subgraph StorageFleet ["Erasure-Coded Multi-AZ Storage Nodes"]
            AZ1Nodes["AZ-A Storage Nodes"]
            AZ2Nodes["AZ-B Storage Nodes"]
            AZ3Nodes["AZ-C Storage Nodes"]
        end
        LockManager --- StorageFleet
    end

    subgraph ClientMounts ["Concurrent Client Mounts (NFSv4.1)"]
        EC2A["EC2 Instance (AZ-A)"] -->|"Mount Target AZ-A"| AZ1Nodes
        EC2B["EC2 Instance (AZ-B)"] -->|"Mount Target AZ-B"| AZ2Nodes
        Lambda["Lambda Function (Hyperplane ENI)"] -->|"Mount Target AZ-C"| AZ3Nodes
    end
```

### Performance Modes: General Purpose vs Max I/O

- **General Purpose**: The default performance mode. Recommended for latency-sensitive workloads (web serving, home directories, content management). Delivers the lowest latency per file operation (sub-millisecond reads) by centralizing metadata locks.
- **Max I/O**: Designed for big data analytics, media rendering, and massively distributed parallel processing where thousands of EC2 instances access the file system concurrently. Trades higher per-operation metadata latency for virtually unlimited aggregate IOPS throughput.

### Throughput Modes: Elastic vs Provisioned vs Bursting

1. **Elastic Throughput (Recommended)**: Automatically scales throughput up and down based on active workload I/O demand. Customers pay strictly for the data read (e.g., $0.03/GB) and written (e.g., $0.06/GB), completely eliminating the need to monitor credit balances or provision unused throughput.
2. **Provisioned Throughput**: Dedicates a fixed throughput bandwidth (MB/s) regardless of the amount of data stored, ideal for applications with high throughput-to-storage ratios.
3. **Bursting Throughput**: Baseline throughput scales linearly at 50 KB/s per GB of standard storage. Workloads accumulate burst credits during idle periods to burst up to 100 MB/s, but risk severe I/O throttling when credit buckets deplete.

---

## 10. S3 Operational Surface: Static Hosting, Event Notifications, Observability, and Encryption Selection

S3's storage-class and consistency mechanics are not enough to operate a bucket: production buckets compose **website hosting**, **event-driven consumers**, **three distinct observability lanes**, and an explicit **server-side encryption choice**. These settings act on the data plane from the control plane and each has a precise boundary.

### 10.1 Static Website Hosting vs CloudFront + OAC

S3 can serve a static website directly from a website endpoint with index and error documents, but that endpoint is HTTP-only and requires public read access to the objects. The production pattern is **CloudFront in front of S3 with Origin Access Control (OAC)** and Block Public Access enabled on the bucket, so the origin is reachable only through the distribution's SigV4-signed requests ([`Module 03 §9`](03-networking-vpc-and-hybrid-connectivity.md#9-origin-access-control-oac-for-cloudfront)). AWS documents one important constraint: a bucket encrypted with **SSE-KMS** cannot serve anonymous website visitors directly, so a static site on an SSE-KMS bucket must use CloudFront with OAC (not legacy OAI, which does not support SSE-KMS). Prefer CloudFront + OAC for HTTPS, custom domains, caching, and a non-public origin.

### 10.2 Event Notifications: At-Least-Once Delivery and Loop Safety

Bucket notifications publish events such as `ObjectCreated:*`, `ObjectRemoved:*`, restore, lifecycle, replication, and tagging events to **SNS, SQS, Lambda, or EventBridge**; S3 documents delivery as **at least once** and typically seconds but sometimes a minute or longer. FIFO SQS queues are not supported as a direct S3 notification destination (use EventBridge for FIFO). A notification-triggered writer that writes back into the same bucket can create an **execution loop**; use a separate destination bucket or a dedicated prefix rule. Consumers must deduplicate by `(bucket, key, versionId, eventName)` rather than assuming exactly-once delivery.

```mermaid
flowchart LR
  Put["PUT / CompleteMultipartUpload"] --> Bucket["S3 bucket (control-plane notification config)"]
  Bucket -->|"at-least-once event"| Dest["Lambda / SQS / SNS / EventBridge"]
  Dest --> Dedup["Consumer dedup key: bucket + key + versionId + eventName"]
  Dedup --> Sink["Idempotent downstream write"]
  Sink -.->|"same-bucket write risk"| Loop["Execution loop if writer targets triggering bucket/prefix"]
```

### 10.3 Three-Lane Observability: Metrics vs Server Access Logs vs CloudTrail Data Events

| Lane | What it answers | Delivery/retention boundary |
| :-- | :-- | :-- |
| **CloudWatch metrics** (e.g., `BucketSizeBytes`, `NumberOfObjects`, `AllRequests`, 4xx/5xx) | Aggregate health and storage trend | Daily storage metrics; not per-request identity or object-level audit |
| **S3 server access logs** | Who requested which object/key and outcome (HTTP status) | Best-effort delivery, most records within hours, may be late/lost/duplicated; destination in same account/Region (S3 bucket) or CloudWatch Logs; not a complete accounting ledger |
| **CloudTrail data events** | Control/data-plane API audit events with principal identity | Management events by default; S3 object-level data events require explicit event selectors; separate cost/volume considerations |

### 10.4 Server-Side Encryption Selection

All buckets now have default encryption, with **SSE-S3** as the base default for new uploads. Four mutually exclusive server-side options exist:

| Option | Key management | When to use | Constraint to remember |
| :-- | :-- | :-- | :-- |
| **SSE-S3** | AWS-managed keys (AES-256) | Default for most buckets | No customer KMS key policy or CloudTrail key-usage audit |
| **SSE-KMS** | Customer or AWS-managed KMS key | Key policies, separation of duties, audit trail | Extra KMS calls (mitigate with S3 Bucket Keys); anonymous website hosting requires CloudFront + OAC |
| **DSSE-KMS** | Two independent KMS/AES-256 layers | Multilayer compliance requirements | Higher per-request encryption cost; use only when required |
| **SSE-C** | Customer provides the key on every request | Deliberate legacy/compatibility choice | Since April 2026 AWS disables SSE-C for new write requests on new general-purpose buckets and existing buckets with no SSE-C objects; enable explicitly via `PutBucketEncryption` after creating the bucket |

Prefer SSE-S3 by default, SSE-KMS/DSSE-KMS when key policies, audit, or dual-layer compliance are required, and treat SSE-C as a deliberate legacy/compatibility choice ([`Module 10 §4`](10-security-governance-and-cryptography.md)).

---

Verified implementation: [`11-s3-operational-surface.ts`](../examples/lib/11-s3-operational-surface.ts) (`eventDedupKey`, `containsLoop`, `encryptionOptionFor`).

<!-- algorithm: S3_EVENT_DEDUP lib=../examples/lib/11-s3-operational-surface.ts#eventDedupKey -->

```text
S3_EVENT_DEDUP(event)
 1  // invariant: the key is stable for identical events and changes when bucket, key, versionId, or eventName changes
 2  return event.bucket + NUL + event.key + NUL + event.versionId + NUL + event.eventName
 3  consumer stores the key in a seen-set before applying the idempotent write
 4  if seen-set already contains the key then skip duplicate delivery
```

**Optimizations:** A delimiter that cannot appear in S3 bucket, key, versionId, or event names (`\u0000`) avoids escaping and keeps key construction O(field bytes); storing the composite key in a bounded idempotency store trades memory for duplicate suppression, and a TTL or version-bound store bounds state growth. **Complexity:** O(B + K + V + E) time and space to build the composite key from its four fields.

<!-- algorithm: S3_NOTIFICATION_LOOP lib=../examples/lib/11-s3-operational-surface.ts#containsLoop -->

```text
S3_NOTIFICATION_LOOP(sourceBucket, sourcePrefix, destinationBucket, destinationPrefix)
 1  // invariant: loops are possible only when the writer targets the same bucket and prefixes overlap in either containment direction
 2  if sourceBucket ≠ destinationBucket then return false
 3  if sourcePrefix = "" or destinationPrefix startsWith sourcePrefix or sourcePrefix startsWith destinationPrefix then return true
 4  return false
```

**Optimizations:** Comparing only normalized prefix strings is O(min(len)) instead of enumerating objects in the bucket; an empty source prefix is treated as a match for the whole bucket in O(1), and disjoint prefixes exit early after two string comparisons. **Complexity:** O(P) time for the shorter prefix length P; O(1) space.

<!-- algorithm: S3_ENCRYPTION_SELECT lib=../examples/lib/11-s3-operational-surface.ts#encryptionOptionFor -->

```text
S3_ENCRYPTION_SELECT(requirement)
 1  // invariant: the least complex option that satisfies every flag is returned, with legacy SSE-C taking precedence when explicitly required
 2  if requirement.legacyCustomerProvidedKey then return SSE-C
 3  if requirement.dualLayerCompliance then return DSSE-KMS
 4  if requirement.needsCustomerManagedKeyAudit then return SSE-KMS
 5  return SSE-S3
```

**Optimizations:** Ordered predicate evaluation short-circuits in at most three comparisons and avoids constructing candidate lists; placing SSE-C first ensures an explicit legacy requirement is never silently upgraded to a KMS option that changes the client key contract. **Complexity:** O(1) time and space.

## 11. Then vs Now: Evolution of AWS Storage Architecture

| Dimension | Legacy Architecture (Then) | Modern Cloud Standard (Now) |
| --- | --- | --- |
| **S3 Consistency** | Eventual consistency; overwrite PUTs and DELETEs could return stale data. | Strong read-after-write consistency across all regions for all operations. |
| **S3 Prefix Scaling** | Manual hash-prefixing (`2a8f-key`) required to distribute internal load. | Autonomous partition splitting handles human-readable hierarchical prefixes. |
| **Ultra-Low Latency S3** | S3 Standard with 50–100ms first-byte latencies; required ElastiCache in front. | S3 Express One Zone delivering sub-10ms latencies with directory buckets. |
| **S3 Object Ownership** | Complex ACLs where external uploaders retained ownership of objects. | Bucket Owner Enforced disabling ACLs and granting 100% ownership to bucket owner. |
| **EBS IOPS Scaling** | gp2 required purchasing unneeded storage gigabytes to earn baseline IOPS. | gp3 provides 3,000 IOPS baseline and decouples IOPS/throughput from volume size. |
| **EFS Throughput** | Bursting credit buckets that degraded performance when credits drained. | Serverless Elastic Throughput scaling dynamically with pay-per-use economics. |

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: S3 Standard-IA minimum billable size on tiny log objects**

- **Naive assumption / failure mode:** Moving millions of 4 KB JSON log files from S3 Standard to Standard-IA reduces storage cost proportionally.
- **Mechanism and observable signal:** Standard-IA enforces a 128 KB minimum billable object size and charges per-GB retrieval fees, so each tiny object is billed as 128 KB regardless of actual size; Cost and Usage Report line items show storage cost rising instead of falling after the transition.
- **Production practice and trade-off:** Keep small active objects in S3 Standard or aggregate them into larger Parquet objects before lifecycle transition, and model retrieval fees before moving; the trade-off is additional aggregation or compaction code and query-design changes.

**Case 2: Same-bucket S3 notification loop**

- **Naive assumption / failure mode:** A Lambda triggered by S3 `ObjectCreated:*` can write derived artifacts back into the same bucket without causing a loop.
- **Mechanism and observable signal:** If the writer targets the same bucket and a prefix that the notification rule matches, each output becomes a new event; S3 delivers at-least-once, so invocations, S3 PUTs, and notification deliveries surge recursively and duplicate event identities appear in logs.
- **Production practice and trade-off:** Write outputs to a distinct destination bucket or a disjoint prefix excluded from the notification filter, and deduplicate by `(bucket, key, versionId, eventName)`; the trade-off is additional bucket or prefix conventions and IAM permissions.

**Case 3: EBS io2 Multi-Attach on a non-clustered filesystem**

- **Naive assumption / failure mode:** Attaching one `io2 Block Express` volume to multiple EC2 instances is enough to share files because the block device is visible on every host.
- **Mechanism and observable signal:** ext4, XFS, and NTFS cache inode and free-block state locally and have no distributed lock manager, so concurrent hosts overwrite each other's metadata; the filesystem errors or mounts read-only and kernel logs report metadata corruption.
- **Production practice and trade-off:** Use a clustered filesystem with distributed locking (GFS2, OCFS2, or a clustered database engine) or choose Amazon EFS for shared POSIX access; the trade-off is cluster-management complexity or EFS latency characteristics.

## Expert and Niche Boundary Cases

- **Conditional write precondition boundary — Trigger:** Two writers race to create or replace the same S3 key using only unconditional `PutObject`. **Observable signal:** The later writer overwrites the earlier object; adding `If-None-Match: *` makes the second create return HTTP 412, while `If-Match` with a stale ETag also returns 412. **Blast radius:** Lost updates in ingestion pipelines, ledger snapshots, or lock-file protocols. **Decision/containment rule:** Require conditional headers for read-modify-write and treat 412 as a retryable conflict with bounded backoff. Proof: [`../examples/05-s3-partitioning.test.ts`](../examples/05-s3-partitioning.test.ts) › `"Conditional Write: If-None-Match: * succeeds on initial put and fails on overwrite"` — asserts the initial create returns 200, the duplicate create returns 412, and a matching `If-Match` update succeeds.
- **Per-prefix write rate split at 3,501st request — Trigger:** A workload sustains more than 3,500 PUT/POST/DELETE requests per second on one prefix. **Observable signal:** The simulation reports a partition split count of 1 only after the 3,501st request on that prefix, while the first 3,500 stay on one partition. **Blast radius:** Hot prefixes throttle with HTTP 503 `SlowDown` until S3 splits the partition and clients back off with jitter. **Decision/containment rule:** Ramp traffic gradually, use logical prefixes, and implement SDK exponential backoff for 503 responses instead of hash-prefixing keys. Proof: [`../examples/05-s3-partitioning.test.ts`](../examples/05-s3-partitioning.test.ts) › `"Rate limit scaling: Exceeding 3,500 PUT/s triggers partition splitting"` — asserts no split at 3,500 writes and one split on the 3,501st write.
- **Presigned URL lifetime bounded by STS token expiry — Trigger:** An application generates an hour-long presigned URL using credentials from an assumed role or Lambda execution environment. **Observable signal:** The URL fails immediately after the temporary STS session expires even when `X-Amz-Expires` still has remaining seconds, while the pure URL expiration test only covers the query timestamp boundary. **Blast radius:** External clients fail uploads or downloads unexpectedly during long-lived workflows if callers assume the presigned lifetime is independent of the signing session. **Decision/containment rule:** Keep presigned lifetimes shorter than the remaining STS session lifetime, or generate URLs from a role session with a suitably long duration and refresh on expiry. Proof: non-executable — the remaining STS session lifetime is not part of the pure URL signature model; only query-window expiration is executed by the presigned URL suite.

## Continuity

- **Previous module:** [Module 05: Serverless Event-Driven Architecture](05-serverless-event-driven-architecture.md) consumes S3 events and large payloads through notification and claim-check patterns.
- **Next module:** [Module 07: Relational Databases: RDS, Aurora, and DSQL](07-relational-databases-rds-aurora-and-dsql.md) moves from object and block durability to quorum-replicated relational storage.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at Stage 3, stop 6 of 14 on the ordered route.
- **Cross-track ownership:** [cloud-foundations · Module 07 §1: Object Storage: Durability vs. Availability](../../../architecture/cloud-foundations/modules/07-storage-classes-and-durability.md#1-object-storage-durability-vs-availability) owns storage-class and durability theory; this track adds S3 prefix partitioning, Object Lock modes, Bucket Owner Enforced, EBS gp3/io2, and EFS throughput modes.
- **Cross-track ownership:** [data-systems · Module 02 §1: Physical Page Organization: The Slotted-Page Architecture](../../../architecture/data-systems/modules/02-storage-engines-b-trees-and-lsm.md#1-physical-page-organization-the-slotted-page-architecture) owns storage-engine page layout and durability internals; this track adds AWS block, object, and managed file-system service semantics.

---

## Interview Drill

<details><summary>1. How does strong read-after-write consistency in Amazon S3 impact big data query engines like Apache Spark and Trino?</summary>

Prior to December 2020, S3's eventual consistency model meant that writing a file or list of files and immediately querying them could return missing files or stale versions. Big data engines required complex client-side consistency shims—such as `S3Guard` (which tracked committed files in DynamoDB) or explicit directory committers—to prevent query anomalies and data corruption. With native strong read-after-write consistency for PUT, DELETE, and listing operations (`ListObjectsV2`), big data frameworks write directly to S3 and read query results immediately with zero intermediate consistency layers or synchronization overhead.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#1-amazon-s3-storage-engine--consistency-model](06-storage-s3-ebs-and-efs-internals.md#1-amazon-s3-storage-engine--consistency-model), https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel

</details>

<details><summary>2. Why is hash-prefixing object keys considered an obsolete anti-pattern in modern Amazon S3 design?</summary>

In early generations of S3, partition splitting was static and required randomized key prefixes (such as MD5 hashes) to distribute writes across internal partitions. Modern S3 features autonomous partition splitting: when sustained request volume exceeds 3,500 PUTs or 5,500 GETs per second on any prefix, S3 automatically splits the underlying index partition. Because S3 splits partitions dynamically regardless of character distributions, manual hash-prefixing adds needless code complexity and disrupts logical prefix-based data organization without providing performance benefits.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#2-request-rate-scaling-and-prefix-partitioning](06-storage-s3-ebs-and-efs-internals.md#2-request-rate-scaling-and-prefix-partitioning), https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html

</details>

<details><summary>3. What is the fundamental difference between S3 Object Lock Governance Mode and Compliance Mode?</summary>

In Governance Mode, objects are protected from deletion or modification by standard users, but principals possessing the `s3:BypassGovernanceRetention` permission can bypass or delete the object version by supplying the `x-amz-bypass-governance-retention:true` request header. In Compliance Mode, the lock is completely immutable: no user, including the AWS Account Root User and AWS Support, can delete or overwrite the object version or shorten the retention period until the configured duration has elapsed, fulfilling strict regulatory WORM requirements (such as SEC Rule 17a-4).

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#5-s3-data-protection-object-lock-versioning-and-compliance](06-storage-s3-ebs-and-efs-internals.md#5-s3-data-protection-object-lock-versioning-and-compliance), https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lock-overview.html

</details>

<details><summary>4. Why does generating an S3 presigned URL using an IAM role have a shorter maximum expiration than one generated using IAM user credentials?</summary>

When an IAM user signs a presigned URL, long-term access keys are used, allowing SigV4 expiration parameters up to 7 days (604,800 seconds). However, when an IAM role (such as an EC2 instance profile or Lambda execution role) signs the URL, the signature incorporates temporary security credentials issued by AWS STS (`X-Amz-Security-Token`). A presigned URL's validity is strictly bounded by the underlying STS token's lifetime (typically 1 hour, or up to 12 hours max). The moment the temporary STS token expires, the presigned URL is rejected by S3, regardless of the expiration time specified in the URL query string.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#7-presigned-urls-and-sigv4-cryptographic-delegation](06-storage-s3-ebs-and-efs-internals.md#7-presigned-urls-and-sigv4-cryptographic-delegation), https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html

</details>

<details><summary>5. How does S3 Express One Zone achieve sub-10ms data access latencies compared to S3 Standard?</summary>

S3 Express One Zone stores data in single-AZ directory buckets physically co-located within the same Availability Zone as customer compute instances (EC2, EKS, SageMaker), eliminating cross-AZ network hops. In addition, it employs session-based authentication (`CreateSession`), reducing per-request cryptographic hashing overhead, and utilizes high-performance NVMe-based hardware architectures, delivering up to 10× faster access latencies and 50% lower request costs than S3 Standard.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#3-s3-express-one-zone-sub-10ms-high-performance-storage](06-storage-s3-ebs-and-efs-internals.md#3-s3-express-one-zone-sub-10ms-high-performance-storage), https://docs.aws.amazon.com/AmazonS3/latest/userguide/s3-express-one-zone.html

</details>

<details><summary>6. What economic trap occurs when storing small files (< 128 KB) in S3 Standard-IA or Glacier Instant Retrieval?</summary>

S3 Standard-Infrequent Access and S3 Glacier Instant Retrieval enforce a minimum billable object size of 128 KB. If an application stores millions of 4 KB log files in Standard-IA, S3 bills each object as if it were 128 KB, resulting in a 32× storage cost penalty. Furthermore, IA classes charge per-GB retrieval fees, meaning frequent read access on small files can result in total costs far exceeding S3 Standard.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#4-s3-storage-class-hierarchy--intelligent-tiering](06-storage-s3-ebs-and-efs-internals.md#4-s3-storage-class-hierarchy--intelligent-tiering), https://aws.amazon.com/s3/pricing/

</details>

<details><summary>7. How does EBS gp3 improve cost and architectural flexibility compared to legacy gp2 volumes?</summary>

In legacy `gp2` volumes, performance (IOPS and throughput) was tightly coupled to volume size (3 IOPS per GB); achieving 3,000 IOPS required provisioning a 1 TiB volume, even if the application only needed 50 GiB of data. In `gp3`, baseline performance of 3,000 IOPS and 125 MB/s is included with every volume size at a 20% lower per-GB storage cost. Engineers can scale IOPS (up to 16,000) and throughput (up to 1,000 MB/s) independently without paying for unused storage gigabytes.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#8-amazon-ebs-block-storage-gp3-vs-io2-block-express](06-storage-s3-ebs-and-efs-internals.md#8-amazon-ebs-block-storage-gp3-vs-io2-block-express), https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ebs-volume-types.html

</details>

<details><summary>8. Why can an ext4 filesystem become corrupted if an EBS io2 volume with Multi-Attach is mounted to multiple EC2 instances simultaneously?</summary>

Standard filesystems like ext4, XFS, and NTFS are non-distributed and assume exclusive ownership of physical block allocation tables. Each host instance caches inode allocations and free-block maps in memory. When multiple operating systems mount the same raw block device simultaneously without distributed lock coordination, they issue concurrent, uncoordinated writes that overwrite each other's filesystem metadata, causing catastrophic data corruption. Multi-Attach requires a clustered filesystem with a distributed lock manager (such as GFS2 or Oracle RAC).

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#8-amazon-ebs-block-storage-gp3-vs-io2-block-express](06-storage-s3-ebs-and-efs-internals.md#8-amazon-ebs-block-storage-gp3-vs-io2-block-express), https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ebs-volumes-multi.html

</details>

<details><summary>9. What is the operational guarantee provided by S3 Replication Time Control (S3 RTC)?</summary>

Standard S3 Cross-Region Replication (CRR) operates asynchronously with best-effort delivery and no SLA. S3 Replication Time Control (S3 RTC) provides a formal Service Level Agreement guaranteeing that 99.9% of newly uploaded objects are replicated to the destination bucket within 15 minutes. It also exposes real-time CloudWatch metrics tracking replication latency, pending bytes, and pending operations to meet enterprise disaster recovery RPO requirements.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#6-replication-mechanics-cross-region-crr-and-same-region-srr](06-storage-s3-ebs-and-efs-internals.md#6-replication-mechanics-cross-region-crr-and-same-region-srr), https://docs.aws.amazon.com/AmazonS3/latest/userguide/replication-time-control.html

</details>

<details><summary>10. When should an enterprise select Amazon EFS Elastic Throughput over Provisioned Throughput?</summary>

EFS Elastic Throughput is the recommended mode for spiky, unpredictable, or developer-facing workloads where throughput requirements fluctuate dynamically. Elastic throughput automatically scales performance up and down without credit buckets, charging strictly for the actual data read and written. Provisioned Throughput is cost-effective only when an application exhibits steady, continuous, high-throughput consumption that can fully saturate a fixed provisioned bandwidth allocation 24/7.

- Ref: [modules/06-storage-s3-ebs-and-efs-internals.md#9-amazon-efs-distributed-posix-shared-file-system](06-storage-s3-ebs-and-efs-internals.md#9-amazon-efs-distributed-posix-shared-file-system), https://docs.aws.amazon.com/efs/latest/ug/performance.html

</details>
