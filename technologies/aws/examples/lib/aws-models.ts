// Load Node's crypto builtin through process.getBuiltinModule so the pure models stay
// importable by the TLA-ts bounded model checker, which rejects static node: imports.
const { createHmac, createHash, randomBytes, createCipheriv, createDecipheriv } =
  process.getBuiltinModule('node:crypto');

export {
  evaluateIamPolicy,
  type Effect,
  type Statement,
  type PolicyDocument,
  type EvaluationContext,
  type EvaluationDecision,
  type EvaluationResult,
} from './02-iam-policy-evaluation.ts';
export {
  S3BucketPartitionSimulation,
  type S3StoredObject,
  type S3PutObjectInput,
  type S3OperationResult,
} from './06-s3-prefix-partitioning.ts';
export {
  AuroraStorageCluster,
  type AuroraLogRecord,
  type StorageNode,
  type WriteQuorumResult,
  type ReadQuorumResult,
} from './07-aurora-quorum.ts';
export {
  DynamoSingleTableStore,
  type DynamoItem,
  type DynamoQueryInput,
  type QueryValidationResult,
} from './08-dynamodb-single-table.ts';
export { SqsQueueSimulation, type SqsMessage } from './09-sqs-dlq.ts';
export {
  evaluateKmsKeyAccess,
  type KmsGrant,
  type KmsKeyAccessState,
} from './10-kms-key-policy.ts';
export { ShuffleShardingRouter } from './13-shuffle-sharding.ts';

import type { PolicyDocument } from './02-iam-policy-evaluation.ts';
import { evaluateKmsKeyAccess, type KmsGrant } from './10-kms-key-policy.ts';
import { BucketKeyCache } from './10-s3-bucket-key-cache.ts';
// ============================================================================
// 2. S3 Presigned URL Generator and SigV4 Validator
// ============================================================================

export interface PresignedUrlParams {
  bucket: string;
  region: string;
  key: string;
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
  accessKeyId: string;
  secretKey: string;
  expiresInSeconds: number;
  timestamp: Date;
}

export interface SigV4ValidationResult {
  valid: boolean;
  error?: string;
  bucket?: string;
  key?: string;
  expired?: boolean;
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data, 'utf8').digest();
}

function hashSha256(data: string): string {
  return createHash('sha256').update(data, 'utf8').digest('hex');
}

function getSignatureKey(
  key: string,
  dateStamp: string,
  regionName: string,
  serviceName: string,
): Buffer {
  const kDate = hmac('AWS4' + key, dateStamp);
  const kRegion = hmac(kDate, regionName);
  const kService = hmac(kRegion, serviceName);
  return hmac(kService, 'aws4_request');
}

export function generatePresignedUrl(params: PresignedUrlParams): string {
  const isoDate = params.timestamp.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = isoDate.substring(0, 8);
  const credentialScope = `${params.accessKeyId}/${dateStamp}/${params.region}/s3/aws4_request`;

  const host = `${params.bucket}.s3.${params.region}.amazonaws.com`;
  const canonicalUri = `/${encodeURIComponent(params.key).replace(/%2F/g, '/')}`;

  const queryParams = new URLSearchParams({
    'X-Amz-Algorithm': 'AWS4-HMAC-SHA256',
    'X-Amz-Credential': credentialScope,
    'X-Amz-Date': isoDate,
    'X-Amz-Expires': params.expiresInSeconds.toString(),
    'X-Amz-SignedHeaders': 'host',
  });

  const canonicalQueryString = Array.from(queryParams.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&');

  const canonicalHeaders = `host:${host}\n`;
  const signedHeaders = 'host';
  const payloadHash = 'UNSIGNED-PAYLOAD';

  const canonicalRequest = [
    params.method,
    canonicalUri,
    canonicalQueryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const stringToSign = [
    'AWS4-HMAC-SHA256',
    isoDate,
    `${dateStamp}/${params.region}/s3/aws4_request`,
    hashSha256(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(params.secretKey, dateStamp, params.region, 's3');
  const signature = createHmac('sha256', signingKey).update(stringToSign, 'utf8').digest('hex');

  queryParams.set('X-Amz-Signature', signature);

  return `https://${host}${canonicalUri}?${queryParams.toString()}`;
}

export function validatePresignedUrl(
  rawUrl: string,
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD',
  secretKey: string,
  currentTime: Date,
): SigV4ValidationResult {
  try {
    const parsed = new URL(rawUrl);
    const searchParams = parsed.searchParams;

    const algorithm = searchParams.get('X-Amz-Algorithm');
    if (algorithm !== 'AWS4-HMAC-SHA256') {
      return { valid: false, error: 'Unsupported algorithm: expected AWS4-HMAC-SHA256' };
    }

    const credential = searchParams.get('X-Amz-Credential');
    const dateStr = searchParams.get('X-Amz-Date');
    const expiresStr = searchParams.get('X-Amz-Expires');
    const providedSignature = searchParams.get('X-Amz-Signature');

    if (!credential || !dateStr || !expiresStr || !providedSignature) {
      return { valid: false, error: 'Missing required SigV4 query parameters' };
    }

    const credParts = credential.split('/');
    if (credParts.length !== 5) {
      return { valid: false, error: 'Malformed X-Amz-Credential' };
    }
    const [, dateStamp, region] = credParts;
    const expiresIn = parseInt(expiresStr, 10);

    // Expiration check
    const year = parseInt(dateStr.substring(0, 4), 10);
    const month = parseInt(dateStr.substring(4, 6), 10) - 1;
    const day = parseInt(dateStr.substring(6, 8), 10);
    const hour = parseInt(dateStr.substring(9, 11), 10);
    const min = parseInt(dateStr.substring(11, 13), 10);
    const sec = parseInt(dateStr.substring(13, 15), 10);
    const requestDate = new Date(Date.UTC(year, month, day, hour, min, sec));

    const expirationTime = new Date(requestDate.getTime() + expiresIn * 1000);
    if (currentTime.getTime() > expirationTime.getTime()) {
      return { valid: false, expired: true, error: 'Presigned URL has expired' };
    }

    // Reconstruct canonical query string without X-Amz-Signature
    const queryEntries: [string, string][] = [];
    for (const [k, v] of searchParams.entries()) {
      if (k !== 'X-Amz-Signature') {
        queryEntries.push([k, v]);
      }
    }
    const canonicalQuery = queryEntries
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
      .join('&');

    const host = parsed.host;
    const canonicalUri = parsed.pathname;
    const canonicalHeaders = `host:${host}\n`;
    const signedHeaders = 'host';
    const payloadHash = 'UNSIGNED-PAYLOAD';

    const canonicalRequest = [
      method,
      canonicalUri,
      canonicalQuery,
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      dateStr,
      `${dateStamp}/${region}/s3/aws4_request`,
      hashSha256(canonicalRequest),
    ].join('\n');

    if (!dateStamp || !region) {
      return { valid: false, error: 'Missing dateStamp or region in credential scope' };
    }

    const signingKey = getSignatureKey(secretKey, dateStamp, region, 's3');
    const expectedSignature = createHmac('sha256', signingKey)
      .update(stringToSign, 'utf8')
      .digest('hex');

    if (expectedSignature !== providedSignature) {
      return { valid: false, error: 'Signature mismatch: verification failed' };
    }

    const bucket = host.split('.')[0];
    const key = decodeURIComponent(parsed.pathname.substring(1));

    return { valid: true, bucket, key };
  } catch (err: unknown) {
    return { valid: false, error: (err as Error).message };
  }
}

// ============================================================================
// 7. EventBridge Event Pattern Evaluation Engine
// ============================================================================

export interface EventBridgeEvent {
  id: string;
  source: string;
  'detail-type': string;
  account: string;
  time: string;
  region: string;
  resources?: string[];
  detail: Record<string, unknown>;
}

export type EventPattern = {
  source?: string[];
  'detail-type'?: string[];
  account?: string[];
  region?: string[];
  resources?: string[];
  detail?: Record<string, unknown>;
  [key: string]: unknown;
};

export function evaluateEventPattern(pattern: EventPattern, event: EventBridgeEvent): boolean {
  for (const [key, expected] of Object.entries(pattern)) {
    if (key === 'detail') {
      if (typeof expected === 'object' && expected !== null) {
        if (!evaluateDetailPattern(expected as Record<string, unknown>, event.detail ?? {})) {
          return false;
        }
      }
    } else {
      const eventValue = (event as unknown as Record<string, unknown>)[key];
      if (Array.isArray(expected)) {
        if (!matchValueAgainstPatternList(expected, eventValue)) {
          return false;
        }
      } else if (typeof expected === 'object' && expected !== null) {
        if (!evaluateConditionObject(expected as Record<string, unknown>, eventValue)) {
          return false;
        }
      }
    }
  }
  return true;
}

function matchValueAgainstPatternList(patternList: unknown[], value: unknown): boolean {
  return patternList.some((pat) => {
    if (typeof pat === 'object' && pat !== null) {
      return evaluateConditionObject(pat as Record<string, unknown>, value);
    }
    return pat === value;
  });
}

function evaluateConditionObject(cond: Record<string, unknown>, value: unknown): boolean {
  if ('prefix' in cond && typeof cond.prefix === 'string') {
    if (typeof value !== 'string') return false;
    return value.startsWith(cond.prefix);
  }

  if ('anything-but' in cond) {
    const excluded = cond['anything-but'];
    if (Array.isArray(excluded)) {
      return !excluded.includes(value);
    }
    return value !== excluded;
  }

  if ('exists' in cond) {
    const shouldExist = Boolean(cond.exists);
    const doesExist = value !== undefined && value !== null;
    return shouldExist === doesExist;
  }

  if ('numeric' in cond && Array.isArray(cond.numeric)) {
    if (typeof value !== 'number') return false;
    const tokens = cond.numeric;
    for (let i = 0; i < tokens.length; i += 2) {
      const op = tokens[i];
      const limit = tokens[i + 1];
      if (typeof limit !== 'number') return false;
      switch (op) {
        case '>':
          if (!(value > limit)) return false;
          break;
        case '>=':
          if (!(value >= limit)) return false;
          break;
        case '<':
          if (!(value < limit)) return false;
          break;
        case '<=':
          if (!(value <= limit)) return false;
          break;
        case '=':
          if (!(value === limit)) return false;
          break;
        default:
          return false;
      }
    }
    return true;
  }

  return false;
}

function evaluateDetailPattern(
  detailPattern: Record<string, unknown>,
  eventDetail: Record<string, unknown>,
): boolean {
  for (const [field, expectedRule] of Object.entries(detailPattern)) {
    const actualVal = eventDetail[field];
    if (Array.isArray(expectedRule)) {
      if (!matchValueAgainstPatternList(expectedRule, actualVal)) {
        return false;
      }
    } else if (typeof expectedRule === 'object' && expectedRule !== null) {
      if (
        'prefix' in expectedRule ||
        'anything-but' in expectedRule ||
        'exists' in expectedRule ||
        'numeric' in expectedRule
      ) {
        if (!evaluateConditionObject(expectedRule as Record<string, unknown>, actualVal)) {
          return false;
        }
      } else {
        if (typeof actualVal !== 'object' || actualVal === null) return false;
        if (
          !evaluateDetailPattern(
            expectedRule as Record<string, unknown>,
            actualVal as Record<string, unknown>,
          )
        ) {
          return false;
        }
      }
    } else {
      if (actualVal !== expectedRule) return false;
    }
  }
  return true;
}

// ============================================================================
// 8. AWS Key Management Service (KMS) & Envelope Encryption Simulator
// ============================================================================

export interface KmsKeyRecord {
  keyId: string;
  arn: string;
  account: string;
  keyPolicy: PolicyDocument;
  keyState: 'Enabled' | 'Disabled';
  keySpec: 'SYMMETRIC_DEFAULT' | 'RSA_2048';
  multiRegion: boolean;
  replicaRegions: string[];
  grants: Map<string, KmsGrant>;
  rawMasterKey: Buffer;
}

export class KmsEngine {
  private keys = new Map<string, KmsKeyRecord>();
  public apiCallCount = 0;

  createKey(
    account: string,
    keyPolicy: PolicyDocument,
    options: { multiRegion?: boolean; keySpec?: 'SYMMETRIC_DEFAULT' | 'RSA_2048' } = {},
  ): KmsKeyRecord {
    const keyId = `k-${randomBytes(8).toString('hex')}`;
    const arn = `arn:aws:kms:us-east-1:${account}:key/${keyId}`;
    const rawMasterKey = randomBytes(32);

    const record: KmsKeyRecord = {
      keyId,
      arn,
      account,
      keyPolicy,
      keyState: 'Enabled',
      keySpec: options.keySpec ?? 'SYMMETRIC_DEFAULT',
      multiRegion: options.multiRegion ?? false,
      replicaRegions: [],
      grants: new Map(),
      rawMasterKey,
    };

    this.keys.set(keyId, record);
    this.keys.set(arn, record);
    return record;
  }

  getKey(keyIdOrArn: string): KmsKeyRecord | undefined {
    return this.keys.get(keyIdOrArn);
  }

  setKeyState(keyIdOrArn: string, state: 'Enabled' | 'Disabled'): void {
    const key = this.getKey(keyIdOrArn);
    if (!key) throw new Error(`KMS key not found: ${keyIdOrArn}`);
    key.keyState = state;
  }

  createGrant(keyIdOrArn: string, grant: Omit<KmsGrant, 'grantId'>): string {
    const key = this.getKey(keyIdOrArn);
    if (!key) throw new Error(`KMS key not found: ${keyIdOrArn}`);
    const grantId = `grant-${randomBytes(6).toString('hex')}`;
    const fullGrant: KmsGrant = { ...grant, grantId };
    key.grants.set(grantId, fullGrant);
    return grantId;
  }

  retireGrant(keyIdOrArn: string, grantId: string): boolean {
    const key = this.getKey(keyIdOrArn);
    if (!key) throw new Error(`KMS key not found: ${keyIdOrArn}`);
    return key.grants.delete(grantId);
  }

  evaluateAccess(
    keyIdOrArn: string,
    principalArn: string,
    action: string,
    identityPolicies: PolicyDocument[] = [],
  ): { allowed: boolean; reason: string } {
    const key = this.getKey(keyIdOrArn);
    if (!key) {
      return { allowed: false, reason: 'NotFound' };
    }
    return evaluateKmsKeyAccess(
      {
        keyId: key.keyId,
        arn: key.arn,
        account: key.account,
        keyPolicy: key.keyPolicy,
        keyState: key.keyState,
        grants: [...key.grants.values()],
      },
      principalArn,
      action,
      identityPolicies,
    );
  }

  generateDataKey(
    keyIdOrArn: string,
    callerArn: string,
    identityPolicies: PolicyDocument[] = [],
    _keySpec: 'AES_256' = 'AES_256',
  ): { plaintext: Buffer; ciphertext: Buffer } {
    this.apiCallCount++;
    const auth = this.evaluateAccess(
      keyIdOrArn,
      callerArn,
      'kms:GenerateDataKey',
      identityPolicies,
    );
    if (!auth.allowed) {
      throw new Error(`AccessDeniedException: KMS access denied. Reason: ${auth.reason}`);
    }

    const key = this.getKey(keyIdOrArn)!;
    const plaintextKey = randomBytes(32);

    // Encrypt DEK with KMS raw master key using AES-256-GCM
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', key.rawMasterKey, iv);
    const encrypted = Buffer.concat([cipher.update(plaintextKey), cipher.final()]);
    const tag = cipher.getAuthTag();

    // Ciphertext blob packs: [12-byte IV][16-byte Tag][encrypted key bytes]
    const ciphertext = Buffer.concat([iv, tag, encrypted]);
    return { plaintext: plaintextKey, ciphertext };
  }

  decrypt(
    keyIdOrArn: string,
    ciphertextBlob: Buffer,
    callerArn: string,
    identityPolicies: PolicyDocument[] = [],
  ): Buffer {
    this.apiCallCount++;
    const auth = this.evaluateAccess(keyIdOrArn, callerArn, 'kms:Decrypt', identityPolicies);
    if (!auth.allowed) {
      throw new Error(`AccessDeniedException: KMS access denied. Reason: ${auth.reason}`);
    }

    const key = this.getKey(keyIdOrArn)!;
    if (ciphertextBlob.length < 28) {
      throw new Error('InvalidCiphertextException: Ciphertext blob too short');
    }

    const iv = ciphertextBlob.subarray(0, 12);
    const tag = ciphertextBlob.subarray(12, 28);
    const encrypted = ciphertextBlob.subarray(28);

    const decipher = createDecipheriv('aes-256-gcm', key.rawMasterKey, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(encrypted), decipher.final()]);
  }
}

export function envelopeEncrypt(
  plaintext: Buffer,
  keyIdOrArn: string,
  kmsEngine: KmsEngine,
  callerArn: string,
  identityPolicies: PolicyDocument[] = [],
): { ciphertextPayload: Buffer; encryptedDataKey: Buffer; iv: Buffer; authTag: Buffer } {
  // 1. Request DEK from KMS
  const { plaintext: dek, ciphertext: encryptedDataKey } = kmsEngine.generateDataKey(
    keyIdOrArn,
    callerArn,
    identityPolicies,
  );

  // 2. Encrypt plaintext payload with local DEK
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', dek, iv);
  const ciphertextPayload = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const authTag = cipher.getAuthTag();

  // 3. Zero out plaintext DEK from memory
  dek.fill(0);

  return { ciphertextPayload, encryptedDataKey, iv, authTag };
}

export function envelopeDecrypt(
  payload: { ciphertextPayload: Buffer; encryptedDataKey: Buffer; iv: Buffer; authTag: Buffer },
  keyIdOrArn: string,
  kmsEngine: KmsEngine,
  callerArn: string,
  identityPolicies: PolicyDocument[] = [],
): Buffer {
  // 1. Decrypt DEK via KMS
  const dek = kmsEngine.decrypt(keyIdOrArn, payload.encryptedDataKey, callerArn, identityPolicies);

  // 2. Decrypt payload with DEK
  const decipher = createDecipheriv('aes-256-gcm', dek, payload.iv);
  decipher.setAuthTag(payload.authTag);
  const plaintext = Buffer.concat([decipher.update(payload.ciphertextPayload), decipher.final()]);

  // 3. Zero out plaintext DEK
  dek.fill(0);

  return plaintext;
}

export class S3BucketKeySimulation {
  public kmsEngine: KmsEngine;
  public keyId: string;
  public callerArn: string;
  public identityPolicies: PolicyDocument[];
  private readonly bucketKeyCache = new BucketKeyCache<Buffer>();

  constructor(
    kmsEngine: KmsEngine,
    keyId: string,
    callerArn: string,
    identityPolicies: PolicyDocument[] = [],
  ) {
    this.kmsEngine = kmsEngine;
    this.keyId = keyId;
    this.callerArn = callerArn;
    this.identityPolicies = identityPolicies;
  }

  putObjectWithoutBucketKey(key: string, data: Buffer): { key: string; bytes: number } {
    // Every PUT requests a unique KMS GenerateDataKey
    const { plaintext } = this.kmsEngine.generateDataKey(
      this.keyId,
      this.callerArn,
      this.identityPolicies,
    );
    plaintext.fill(0);
    return { key, bytes: data.length };
  }

  getObjectWithoutBucketKey(key: string, encryptedKeyBlob: Buffer): Buffer {
    // Every GET decrypts with KMS
    return this.kmsEngine.decrypt(
      this.keyId,
      encryptedKeyBlob,
      this.callerArn,
      this.identityPolicies,
    );
  }

  putObjectWithBucketKey(key: string, data: Buffer): { key: string; bytes: number } {
    // S3 negotiates a single bucket-level data key from KMS and caches it for the session
    const bucketDataKey = this.bucketKeyCache.resolve(() => {
      const { plaintext } = this.kmsEngine.generateDataKey(
        this.keyId,
        this.callerArn,
        this.identityPolicies,
      );
      return plaintext;
    });
    // Object key is derived locally using HMAC-SHA256 from bucket key and object path (0 KMS API calls)
    const derivedKey = createHmac('sha256', bucketDataKey).update(key).digest();
    derivedKey.fill(0);
    return { key, bytes: data.length };
  }
}

// ============================================================================
// 9. CloudWatch Embedded Metric Format (EMF) & Alarms Engine
// ============================================================================

export interface EmfMetricDefinition {
  Name: string;
  Unit?: string;
}

export interface EmfCloudWatchMetrics {
  Namespace: string;
  Dimensions: string[][];
  Metrics: EmfMetricDefinition[];
}

export interface EmfLogPayload {
  _aws: {
    Timestamp: number;
    CloudWatchMetrics: EmfCloudWatchMetrics[];
  };
  [key: string]: unknown;
}

export function formatEmf(params: {
  namespace: string;
  dimensions: Record<string, string>;
  metrics: Record<string, { value: number; unit?: string }>;
  customFields?: Record<string, unknown>;
  timestamp?: number;
}): string {
  const dimensionKeys = Object.keys(params.dimensions);
  const metricDefinitions: EmfMetricDefinition[] = [];
  const payload: Record<string, unknown> = {
    ...params.customFields,
    ...params.dimensions,
  };

  for (const [name, meta] of Object.entries(params.metrics)) {
    metricDefinitions.push({ Name: name, Unit: meta.unit });
    payload[name] = meta.value;
  }

  const emfEnvelope: EmfLogPayload = {
    _aws: {
      Timestamp: params.timestamp ?? Date.now(),
      CloudWatchMetrics: [
        {
          Namespace: params.namespace,
          Dimensions: [dimensionKeys],
          Metrics: metricDefinitions,
        },
      ],
    },
    ...payload,
  };

  return JSON.stringify(emfEnvelope);
}

export interface ExtractedMetric {
  namespace: string;
  name: string;
  value: number;
  unit?: string;
  dimensions: Record<string, string>;
  timestamp: number;
}

export function extractEmfMetrics(emfJsonLine: string): ExtractedMetric[] {
  const parsed = JSON.parse(emfJsonLine) as EmfLogPayload;
  if (!parsed._aws || !Array.isArray(parsed._aws.CloudWatchMetrics)) {
    throw new Error('Invalid EMF: missing _aws.CloudWatchMetrics block');
  }

  const timestamp = parsed._aws.Timestamp;
  const results: ExtractedMetric[] = [];

  for (const cwMetric of parsed._aws.CloudWatchMetrics) {
    const namespace = cwMetric.Namespace;
    const dimensionSets = cwMetric.Dimensions;

    for (const metricDef of cwMetric.Metrics) {
      const val = parsed[metricDef.Name];
      if (typeof val !== 'number') continue;

      for (const dimList of dimensionSets) {
        const dims: Record<string, string> = {};
        for (const dimKey of dimList) {
          dims[dimKey] = String(parsed[dimKey] ?? '');
        }
        results.push({
          namespace,
          name: metricDef.Name,
          value: val,
          unit: metricDef.Unit,
          dimensions: dims,
          timestamp,
        });
      }
    }
  }

  return results;
}

export type AlarmState = 'OK' | 'ALARM' | 'INSUFFICIENT_DATA';

export function evaluateMetricAlarm(
  config: {
    threshold: number;
    comparisonOperator:
      | 'GreaterThanThreshold'
      | 'GreaterThanOrEqualToThreshold'
      | 'LessThanThreshold'
      | 'LessThanOrEqualToThreshold';
    evaluationPeriods: number;
    datapointsToAlarm: number;
  },
  datapoints: number[],
): AlarmState {
  if (datapoints.length < config.evaluationPeriods) {
    return 'INSUFFICIENT_DATA';
  }

  const window = datapoints.slice(-config.evaluationPeriods);
  let breachCount = 0;

  for (const dp of window) {
    let breached = false;
    switch (config.comparisonOperator) {
      case 'GreaterThanThreshold':
        breached = dp > config.threshold;
        break;
      case 'GreaterThanOrEqualToThreshold':
        breached = dp >= config.threshold;
        break;
      case 'LessThanThreshold':
        breached = dp < config.threshold;
        break;
      case 'LessThanOrEqualToThreshold':
        breached = dp <= config.threshold;
        break;
    }
    if (breached) breachCount++;
  }

  return breachCount >= config.datapointsToAlarm ? 'ALARM' : 'OK';
}

export function evaluateCompositeAlarm(
  expression: string,
  alarmStates: Record<string, AlarmState>,
): AlarmState {
  const tokens = expression.match(
    /\b(?:ALARM|OK|INSUFFICIENT_DATA)\s*\(\s*["']?[^"')\s]+["']?\s*\)|\b(?:NOT|AND|OR)\b|[()]/g,
  );
  if (!tokens) return 'INSUFFICIENT_DATA';

  let pos = 0;

  function parsePrimary(): boolean {
    if (pos >= tokens!.length) return false;
    const token = tokens![pos++];
    if (!token) return false;

    if (token === '(') {
      const val = parseOr();
      if (tokens![pos] === ')') pos++;
      return val;
    }

    const funcMatch = token.match(
      /^(ALARM|OK|INSUFFICIENT_DATA)\s*\(\s*["']?([^"')\s]+)["']?\s*\)$/,
    );
    if (funcMatch && funcMatch[1] && funcMatch[2]) {
      const func = funcMatch[1];
      const name = funcMatch[2];
      const state = alarmStates[name] ?? 'INSUFFICIENT_DATA';
      if (func === 'ALARM') return state === 'ALARM';
      if (func === 'OK') return state === 'OK';
      if (func === 'INSUFFICIENT_DATA') return state === 'INSUFFICIENT_DATA';
    }

    return false;
  }

  function parseNot(): boolean {
    if (tokens![pos] === 'NOT') {
      pos++;
      return !parseNot();
    }
    return parsePrimary();
  }

  function parseAnd(): boolean {
    let left = parseNot();
    while (pos < tokens!.length && tokens![pos] === 'AND') {
      pos++;
      const right = parseNot();
      left = left && right;
    }
    return left;
  }

  function parseOr(): boolean {
    let left = parseAnd();
    while (pos < tokens!.length && tokens![pos] === 'OR') {
      pos++;
      const right = parseAnd();
      left = left || right;
    }
    return left;
  }

  const result = parseOr();
  return result ? 'ALARM' : 'OK';
}
