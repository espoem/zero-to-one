// Pure stateful Azure models shared by node:test suites and TLA-ts bounded specs.
// This module has no Node built-in imports so TLA-ts can transpile it directly.

const SHA256_K: number[] = [
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
];

function rotr32(value: number, shift: number): number {
  return ((value >>> shift) | (value << (32 - shift))) >>> 0;
}

// Pure-JS SHA-256 so these state models carry no node:crypto import for TLA-ts.
function sha256Bytes(text: string): Uint8Array {
  const bytes = Array.from(new TextEncoder().encode(text));
  const bitLength = bytes.length * 8;
  bytes.push(0x80);
  while (bytes.length % 64 !== 56) bytes.push(0);
  const high = Math.floor(bitLength / 0x100000000) >>> 0;
  const low = bitLength >>> 0;
  for (let i = 0; i < 4; i++) bytes.push((high >>> (24 - i * 8)) & 0xff);
  for (let i = 0; i < 4; i++) bytes.push((low >>> (24 - i * 8)) & 0xff);

  const hash = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];

  for (let chunk = 0; chunk < bytes.length; chunk += 64) {
    const w: number[] = [];
    for (let i = 0; i < 16; i++) {
      const offset = chunk + i * 4;
      w.push(
        (((bytes[offset] ?? 0) << 24) |
          ((bytes[offset + 1] ?? 0) << 16) |
          ((bytes[offset + 2] ?? 0) << 8) |
          (bytes[offset + 3] ?? 0)) >>>
          0,
      );
    }
    for (let i = 16; i < 64; i++) {
      const s0 =
        (rotr32(w[i - 15] ?? 0, 7) ^ rotr32(w[i - 15] ?? 0, 18) ^ ((w[i - 15] ?? 0) >>> 3)) >>> 0;
      const s1 =
        (rotr32(w[i - 2] ?? 0, 17) ^ rotr32(w[i - 2] ?? 0, 19) ^ ((w[i - 2] ?? 0) >>> 10)) >>> 0;
      w.push((((w[i - 16] ?? 0) + s0 + (w[i - 7] ?? 0) + s1) >>> 0) >>> 0);
    }

    let [a, b, c, d, e, f, g, h] = hash;
    for (let i = 0; i < 64; i++) {
      const s1 = (rotr32(e ?? 0, 6) ^ rotr32(e ?? 0, 11) ^ rotr32(e ?? 0, 25)) >>> 0;
      const ch = (((e ?? 0) & (f ?? 0)) ^ (~(e ?? 0) & (g ?? 0))) >>> 0;
      const temp1 = ((((h ?? 0) + s1) >>> 0) + ch + (SHA256_K[i] ?? 0) + (w[i] ?? 0)) >>> 0;
      const s0 = (rotr32(a ?? 0, 2) ^ rotr32(a ?? 0, 13) ^ rotr32(a ?? 0, 22)) >>> 0;
      const maj = (((a ?? 0) & (b ?? 0)) ^ ((a ?? 0) & (c ?? 0)) ^ ((b ?? 0) & (c ?? 0))) >>> 0;
      const temp2 = (s0 + maj) >>> 0;

      h = g;
      g = f;
      f = e;
      e = ((d ?? 0) + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }

    hash[0] = ((hash[0] ?? 0) + (a ?? 0)) >>> 0;
    hash[1] = ((hash[1] ?? 0) + (b ?? 0)) >>> 0;
    hash[2] = ((hash[2] ?? 0) + (c ?? 0)) >>> 0;
    hash[3] = ((hash[3] ?? 0) + (d ?? 0)) >>> 0;
    hash[4] = ((hash[4] ?? 0) + (e ?? 0)) >>> 0;
    hash[5] = ((hash[5] ?? 0) + (f ?? 0)) >>> 0;
    hash[6] = ((hash[6] ?? 0) + (g ?? 0)) >>> 0;
    hash[7] = ((hash[7] ?? 0) + (h ?? 0)) >>> 0;
  }

  const out = new Uint8Array(32);
  for (let i = 0; i < 8; i++) {
    const word = hash[i] ?? 0;
    out[i * 4] = (word >>> 24) & 0xff;
    out[i * 4 + 1] = (word >>> 16) & 0xff;
    out[i * 4 + 2] = (word >>> 8) & 0xff;
    out[i * 4 + 3] = word & 0xff;
  }
  return out;
}

function sha256Hex(text: string): string {
  const bytes = sha256Bytes(text);
  const digits = '0123456789abcdef';
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    const byte = bytes[i] ?? 0;
    hex += digits[(byte >>> 4) & 0xf]! + digits[byte & 0xf]!;
  }
  return hex;
}

export const DEFAULT_DUPLICATE_DETECTION_WINDOW_MS = 10 * 60_000;
export const MIN_DUPLICATE_DETECTION_WINDOW_MS = 20_000;
export const MAX_DUPLICATE_DETECTION_WINDOW_MS = 7 * 24 * 60 * 60_000;

export interface SbStoredMessage {
  id: string;
  messageId: string;
  partitionKey: string | undefined;
  sessionId: string | undefined;
  body: string;
  deliveryCount: number;
  lockedUntilMs: number;
  lockToken: string | undefined;
  state: 'active' | 'locked' | 'completed' | 'deadletter';
  deadLetterReason: string | undefined;
}

export interface SbSendResult {
  accepted: boolean;
  deduplicated: boolean;
  message: SbStoredMessage | undefined;
}

export class ServiceBusQueue {
  lockDurationMs: number;
  maxDeliveryCount: number;
  duplicateDetectionWindowMs: number;
  messages: SbStoredMessage[] = [];
  deadLetter: SbStoredMessage[] = [];
  seenMessageIds: { dedupeKey: string; seenAtMs: number }[] = [];
  idCounter = 0;
  lockCounter = 0;

  constructor(options?: {
    lockDurationMs?: number;
    maxDeliveryCount?: number;
    duplicateDetectionWindowMs?: number;
  }) {
    this.lockDurationMs =
      options !== undefined && options.lockDurationMs !== undefined
        ? options.lockDurationMs
        : 60_000;
    this.maxDeliveryCount =
      options !== undefined && options.maxDeliveryCount !== undefined
        ? options.maxDeliveryCount
        : 10;
    const windowMs =
      options !== undefined && options.duplicateDetectionWindowMs !== undefined
        ? options.duplicateDetectionWindowMs
        : DEFAULT_DUPLICATE_DETECTION_WINDOW_MS;
    if (
      windowMs < MIN_DUPLICATE_DETECTION_WINDOW_MS ||
      windowMs > MAX_DUPLICATE_DETECTION_WINDOW_MS
    ) {
      throw new Error(
        'duplicateDetectionWindowMs must be between 20s (20000ms) and 7d (604800000ms)',
      );
    }
    this.duplicateDetectionWindowMs = windowMs;
  }

  send(
    body: string,
    options?: { messageId?: string; sessionId?: string; partitionKey?: string },
    nowMs = 0,
  ): SbSendResult {
    const messageId =
      options !== undefined && options.messageId !== undefined
        ? options.messageId
        : 'auto-' + this.idCounter;
    const partitionKey =
      options !== undefined && options.partitionKey !== undefined ? options.partitionKey : '';
    const dedupeKey = partitionKey + '|' + messageId;
    let seenIndex = -1;
    for (let i = 0; i < this.seenMessageIds.length; i += 1) {
      const entry = this.seenMessageIds[i]!;
      if (entry.dedupeKey === dedupeKey) {
        seenIndex = i;
      }
    }
    if (options !== undefined && options.messageId !== undefined && seenIndex !== -1) {
      const lastSeen = this.seenMessageIds[seenIndex]!.seenAtMs;
      if (nowMs - lastSeen < this.duplicateDetectionWindowMs) {
        // Service Bus accepts the send and silently drops the duplicate message.
        return { accepted: true, deduplicated: true, message: undefined };
      }
    }
    if (seenIndex === -1) {
      this.seenMessageIds.push({ dedupeKey, seenAtMs: nowMs });
    } else {
      this.seenMessageIds[seenIndex]!.seenAtMs = nowMs;
    }
    this.idCounter += 1;
    const message: SbStoredMessage = {
      id: 'msg-' + this.idCounter,
      messageId,
      partitionKey: options !== undefined ? options.partitionKey : undefined,
      sessionId: options !== undefined ? options.sessionId : undefined,
      body,
      deliveryCount: 0,
      lockedUntilMs: 0,
      lockToken: undefined,
      state: 'active',
      deadLetterReason: undefined,
    };
    this.messages.push(message);
    return { accepted: true, deduplicated: false, message };
  }

  lockHead(message: SbStoredMessage, nowMs: number): SbStoredMessage {
    this.lockCounter += 1;
    message.deliveryCount += 1;
    message.lockedUntilMs = nowMs + this.lockDurationMs;
    message.lockToken = 'lock-' + this.lockCounter;
    message.state = 'locked';
    return message;
  }

  receive(nowMs: number): SbStoredMessage | undefined {
    for (let i = 0; i < this.messages.length; i += 1) {
      const message = this.messages[i]!;
      if (message.state === 'active' && message.sessionId === undefined) {
        return this.lockHead(message, nowMs);
      }
    }
    return undefined;
  }

  /** Strict per-session FIFO: only the head of that session's queue is delivered. */
  receiveSession(sessionId: string, nowMs: number): SbStoredMessage | undefined {
    for (let i = 0; i < this.messages.length; i += 1) {
      const message = this.messages[i]!;
      if (
        message.sessionId === sessionId &&
        message.state !== 'completed' &&
        message.state !== 'deadletter'
      ) {
        if (message.state !== 'active') return undefined;
        return this.lockHead(message, nowMs);
      }
    }
    return undefined;
  }

  complete(lockToken: string, nowMs: number): { ok: boolean; error?: string } {
    for (let i = 0; i < this.messages.length; i += 1) {
      const message = this.messages[i]!;
      if (message.lockToken === lockToken) {
        if (message.state !== 'locked') {
          return { ok: false, error: 'MessageNotFound' };
        }
        if (nowMs > message.lockedUntilMs) {
          return { ok: false, error: 'MessageLockLost' };
        }
        message.state = 'completed';
        message.lockToken = undefined;
        return { ok: true };
      }
    }
    return { ok: false, error: 'MessageNotFound' };
  }

  /**
   * Sweeps expired locks: redelivers while under MaxDeliveryCount, else moves
   * the message to the DLQ with reason MaxDeliveryCountExceeded.
   */
  sweep(nowMs: number): { expired: number; redelivered: number; deadLettered: number } {
    let expired = 0;
    let redelivered = 0;
    let deadLettered = 0;
    const remaining: SbStoredMessage[] = [];
    for (let i = 0; i < this.messages.length; i += 1) {
      const message = this.messages[i]!;
      if (message.state === 'locked' && nowMs > message.lockedUntilMs) {
        expired += 1;
        if (message.deliveryCount >= this.maxDeliveryCount) {
          message.state = 'deadletter';
          message.deadLetterReason = 'MaxDeliveryCountExceeded';
          this.deadLetter.push(message);
          deadLettered += 1;
        } else {
          message.state = 'active';
          message.lockToken = undefined;
          message.lockedUntilMs = 0;
          remaining.push(message);
          redelivered += 1;
        }
      } else {
        remaining.push(message);
      }
    }
    this.messages = remaining;
    return { expired, redelivered, deadLettered };
  }

  pendingCount(): number {
    let count = 0;
    for (let i = 0; i < this.messages.length; i += 1) {
      if (this.messages[i]!.state !== 'completed') count += 1;
    }
    return count;
  }

  deadLetterCount(): number {
    return this.deadLetter.length;
  }

  deadLetterReason(id: string): string | undefined {
    for (let i = 0; i < this.deadLetter.length; i += 1) {
      if (this.deadLetter[i]!.id === id) return this.deadLetter[i]!.deadLetterReason;
    }
    return undefined;
  }
}

/** Models APIM `llm-token-limit` / `azure-openai-token-limit` token-bucket policy per counter key. */
export class ApimLlmTokenLimiter {
  tokensPerMinute: number;
  buckets: { counterKey: string; tokens: number; lastRefillMs: number }[] = [];

  constructor(tokensPerMinute: number) {
    if (tokensPerMinute <= 0) {
      throw new Error('tokensPerMinute must be positive');
    }
    this.tokensPerMinute = tokensPerMinute;
  }

  consume(
    counterKey: string,
    requestedTokens: number,
    nowMs: number,
  ): { allowed: boolean; status: number; remainingTokens: number; retryAfterSeconds: number } {
    let index = -1;
    for (let i = 0; i < this.buckets.length; i += 1) {
      if (this.buckets[i]!.counterKey === counterKey) index = i;
    }
    let tokens = this.tokensPerMinute;
    let lastRefillMs = nowMs;
    if (index !== -1) {
      tokens = this.buckets[index]!.tokens;
      lastRefillMs = this.buckets[index]!.lastRefillMs;
    }
    let elapsedMs = nowMs - lastRefillMs;
    if (elapsedMs < 0) elapsedMs = 0;
    let refilled = tokens + (elapsedMs / 60_000) * this.tokensPerMinute;
    if (refilled > this.tokensPerMinute) refilled = this.tokensPerMinute;
    if (requestedTokens > refilled) {
      if (index === -1) {
        this.buckets.push({ counterKey, tokens: refilled, lastRefillMs: nowMs });
      } else {
        this.buckets[index]!.tokens = refilled;
        this.buckets[index]!.lastRefillMs = nowMs;
      }
      const deficit = requestedTokens - refilled;
      let retryAfterSeconds = Math.ceil(deficit / (this.tokensPerMinute / 60));
      if (retryAfterSeconds < 1) retryAfterSeconds = 1;
      return {
        allowed: false,
        status: 429,
        remainingTokens: Math.floor(refilled),
        retryAfterSeconds,
      };
    }
    const remaining = refilled - requestedTokens;
    if (index === -1) {
      this.buckets.push({ counterKey, tokens: remaining, lastRefillMs: nowMs });
    } else {
      this.buckets[index]!.tokens = remaining;
      this.buckets[index]!.lastRefillMs = nowMs;
    }
    return {
      allowed: true,
      status: 200,
      remainingTokens: Math.floor(remaining),
      retryAfterSeconds: 0,
    };
  }
}

export type GeoRedundancy = 'LRS' | 'ZRS' | 'GRS' | 'GZRS' | 'RA-GRS' | 'RA-GZRS';

interface TimestampedWrite {
  content: string;
  atMs: number;
}

/** Simulates GRS/GZRS/RA-GRS/RA-GZRS async replication (typical lag <= 15 min) and failover. */
export class GeoReplicatedBlob {
  writes: TimestampedWrite[] = [];
  secondaryContent = '';
  lastSyncTimeMs = 0;
  redundancy: GeoRedundancy;

  constructor(options?: { redundancy?: GeoRedundancy }) {
    this.redundancy =
      options !== undefined && options.redundancy !== undefined ? options.redundancy : 'GRS';
  }

  write(content: string, nowMs: number): void {
    this.writes.push({ content, atMs: nowMs });
  }

  replicate(nowMs: number): void {
    if (this.writes.length > 0) {
      this.secondaryContent = this.writes[this.writes.length - 1]!.content;
    }
    this.lastSyncTimeMs = nowMs;
  }

  lastSyncTime(): number {
    return this.lastSyncTimeMs;
  }

  readPrimary(): string | undefined {
    if (this.writes.length === 0) return undefined;
    return this.writes[this.writes.length - 1]!.content;
  }

  readSecondary(): { status: number; content?: string; stale?: boolean; code?: string } {
    if (this.redundancy === 'LRS' || this.redundancy === 'ZRS') {
      return { status: 409, code: 'SecondaryNotAvailable' };
    }
    if (this.redundancy === 'GRS' || this.redundancy === 'GZRS') {
      return { status: 403, code: 'SecondaryReadNotAllowed' };
    }
    let latestAt = 0;
    if (this.writes.length > 0) {
      latestAt = this.writes[this.writes.length - 1]!.atMs;
    }
    return {
      status: 200,
      content: this.secondaryContent,
      stale: latestAt > this.lastSyncTimeMs,
    };
  }

  /** Customer-initiated unplanned failover loses writes after lastSyncTime. */
  unplannedFailover(nowMs: number): { lostWrites: number; newRedundancy: GeoRedundancy } {
    void nowMs;
    const kept: TimestampedWrite[] = [];
    let lost = 0;
    for (let i = 0; i < this.writes.length; i += 1) {
      const w = this.writes[i]!;
      if (w.atMs > this.lastSyncTimeMs) {
        lost += 1;
      } else {
        kept.push(w);
      }
    }
    this.writes = kept;
    this.secondaryContent = '';
    const demoted: GeoRedundancy =
      this.redundancy === 'GZRS' || this.redundancy === 'RA-GZRS' ? 'ZRS' : 'LRS';
    this.redundancy = demoted;
    return { lostWrites: lost, newRedundancy: demoted };
  }
}

export type CosmosConsistency =
  | 'Strong'
  | 'BoundedStaleness'
  | 'Session'
  | 'ConsistentPrefix'
  | 'Eventual';

export class CosmosConsistencyWorld {
  committed: string[] = [];
  replicaVisibleCount = 0;

  write(value: string): number {
    this.committed.push(value);
    return this.committed.length;
  }

  replicateAll(): void {
    this.replicaVisibleCount = this.committed.length;
  }

  setReplicaLag(versions: number): void {
    let visible = this.committed.length - versions;
    if (visible < 0) visible = 0;
    this.replicaVisibleCount = visible;
  }

  committedCount(): number {
    return this.committed.length;
  }

  replicaLag(): number {
    return this.committed.length - this.replicaVisibleCount;
  }

  read(options?: {
    consistency?: CosmosConsistency;
    sessionToken?: number;
    maxStalenessVersions?: number;
  }): { value: string | undefined; lsn: number; stale: boolean } {
    let consistency: CosmosConsistency = 'Eventual';
    let sessionToken = -1;
    let maxStalenessVersions = 100;
    if (options !== undefined) {
      if (options.consistency !== undefined) consistency = options.consistency;
      if (options.sessionToken !== undefined) sessionToken = options.sessionToken;
      if (options.maxStalenessVersions !== undefined) {
        maxStalenessVersions = options.maxStalenessVersions;
      }
    }
    const latest = this.committed.length;
    if (consistency === 'Strong') {
      const value = this.committed[latest - 1];
      return { value, lsn: latest, stale: false };
    }
    if (consistency === 'BoundedStaleness') {
      const bound = maxStalenessVersions;
      if (this.replicaLag() > bound) {
        throw new Error('BoundedStaleness violated');
      }
    }
    if (consistency === 'Session' && sessionToken >= 0) {
      let visible = sessionToken;
      if (visible > latest) visible = latest;
      if (visible < this.replicaVisibleCount) visible = this.replicaVisibleCount;
      const value = this.committed[visible - 1];
      return { value, lsn: visible, stale: visible < latest };
    }
    const value = this.committed[this.replicaVisibleCount - 1];
    return { value, lsn: this.replicaVisibleCount, stale: this.replicaVisibleCount < latest };
  }
}

export class SoftDeleteKeyVault {
  entries: {
    name: string;
    value: string;
    version: number;
    state: 'live' | 'deleted';
    deletedAtMs: number;
  }[] = [];
  vaultState: 'live' | 'deleted' | 'gone' = 'live';
  vaultDeletedAtMs = 0;
  retentionDays: number;
  purgeProtection: boolean;
  versionCounter = 0;

  constructor(options?: { retentionDays?: number; purgeProtection?: boolean }) {
    this.retentionDays =
      options !== undefined && options.retentionDays !== undefined ? options.retentionDays : 90;
    this.purgeProtection =
      options !== undefined && options.purgeProtection !== undefined
        ? options.purgeProtection
        : true;
  }

  setSecret(name: string, value: string): { status: number; version?: string; code?: string } {
    if (this.vaultState !== 'live') {
      return { status: 404, code: 'VaultNotFound' };
    }
    let index = -1;
    for (let i = 0; i < this.entries.length; i += 1) {
      if (this.entries[i]!.name === name) index = i;
    }
    if (index !== -1 && this.entries[index]!.state === 'deleted') {
      return { status: 409, code: 'SecretSoftDeleted: recover or purge first' };
    }
    this.versionCounter += 1;
    if (index !== -1) {
      this.entries[index]!.value = value;
      this.entries[index]!.version = this.versionCounter;
      this.entries[index]!.state = 'live';
      this.entries[index]!.deletedAtMs = 0;
    } else {
      this.entries.push({
        name,
        value,
        version: this.versionCounter,
        state: 'live',
        deletedAtMs: 0,
      });
    }
    return { status: 200, version: 'v' + this.versionCounter };
  }

  getSecret(name: string): { status: number; value?: string; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'live') {
        return { status: 200, value: entry.value };
      }
    }
    return { status: 404, code: 'SecretNotFound' };
  }

  deleteSecret(name: string, nowMs: number): { status: number; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'live') {
        entry.state = 'deleted';
        entry.deletedAtMs = nowMs;
        return { status: 200 };
      }
    }
    return { status: 404, code: 'SecretNotFound' };
  }

  recoverSecret(name: string, nowMs: number): { status: number; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'deleted') {
        const ageDays = (nowMs - entry.deletedAtMs) / (24 * 60 * 60 * 1000);
        if (ageDays > this.retentionDays) {
          return { status: 410, code: 'RetentionExpired' };
        }
        entry.state = 'live';
        entry.deletedAtMs = 0;
        return { status: 200 };
      }
    }
    return { status: 404, code: 'NothingToRecover' };
  }

  purgeSecret(name: string): { status: number; code?: string } {
    if (this.vaultState !== 'live') return { status: 404, code: 'VaultNotFound' };
    if (this.purgeProtection) {
      return { status: 409, code: 'PurgeProtectionEnabled' };
    }
    const kept: {
      name: string;
      value: string;
      version: number;
      state: 'live' | 'deleted';
      deletedAtMs: number;
    }[] = [];
    let removed = false;
    for (let i = 0; i < this.entries.length; i += 1) {
      const entry = this.entries[i]!;
      if (entry.name === name && entry.state === 'deleted' && !removed) {
        removed = true;
      } else {
        kept.push(entry);
      }
    }
    if (!removed) return { status: 404, code: 'NothingToPurge' };
    this.entries = kept;
    return { status: 200 };
  }

  deleteVault(nowMs: number): { status: number } {
    if (this.vaultState !== 'live') return { status: 404 };
    this.vaultState = 'deleted';
    this.vaultDeletedAtMs = nowMs;
    return { status: 200 };
  }

  /** After the retention window the platform removes the vault and its secrets. */
  private expireVault(nowMs: number): void {
    const ageDays = (nowMs - this.vaultDeletedAtMs) / (24 * 60 * 60 * 1000);
    if (this.vaultState === 'deleted' && ageDays > this.retentionDays) this.removeVault();
  }

  private removeVault(): void {
    this.vaultState = 'gone';
    this.entries = [];
  }

  /** The soft-deleted vault owns its name, with and without purge protection. */
  recreateVault(nowMs: number): { status: number; code: string } {
    this.expireVault(nowMs);
    if (this.vaultState !== 'gone') {
      return {
        status: 409,
        code: 'VaultAlreadyExists: recover it, or purge it if this is allowed',
      };
    }
    this.vaultState = 'live';
    return { status: 201, code: 'Created' };
  }

  purgeVault(): { status: number; code: string } {
    if (this.vaultState !== 'deleted') return { status: 404, code: 'NothingToPurge' };
    if (this.purgeProtection) return { status: 409, code: 'PurgeProtectionEnabled' };
    this.removeVault();
    return { status: 200, code: 'Purged' };
  }

  recoverVault(nowMs: number): { status: number; code: string } {
    this.expireVault(nowMs);
    if (this.vaultState !== 'deleted') {
      return { status: 404, code: 'NothingToRecover' };
    }
    this.vaultState = 'live';
    return { status: 200, code: 'Recovered' };
  }
}

/** Rolling-window weighted transaction throttle bucket for Azure Key Vault (default 2,000 / 10s). */
export class KeyVaultThrottleBucket {
  limit: number;
  windowMs: number;
  events: { atMs: number; weight: number }[] = [];

  constructor(options?: { limit?: number; windowMs?: number }) {
    this.limit = options !== undefined && options.limit !== undefined ? options.limit : 2_000;
    this.windowMs =
      options !== undefined && options.windowMs !== undefined ? options.windowMs : 10_000;
  }

  consume(
    weight = 1,
    nowMs = 0,
  ): {
    allowed: boolean;
    status: number;
    code?: string;
    remaining: number;
    retryAfterSeconds: number;
  } {
    const kept: { atMs: number; weight: number }[] = [];
    let used = 0;
    for (let i = 0; i < this.events.length; i += 1) {
      const e = this.events[i]!;
      if (nowMs - e.atMs < this.windowMs) {
        kept.push(e);
        used += e.weight;
      }
    }
    this.events = kept;
    if (used + weight > this.limit) {
      let waitMs = this.windowMs;
      if (this.events.length > 0) {
        const oldest = this.events[0]!;
        const candidate = oldest.atMs + this.windowMs - nowMs;
        waitMs = candidate > 1 ? candidate : 1;
      }
      let remaining = this.limit - used;
      if (remaining < 0) remaining = 0;
      return {
        allowed: false,
        status: 429,
        code: 'Throttled',
        remaining,
        retryAfterSeconds: Math.ceil(waitMs / 1000),
      };
    }
    this.events.push({ atMs: nowMs, weight });
    return {
      allowed: true,
      status: 200,
      remaining: this.limit - (used + weight),
      retryAfterSeconds: 0,
    };
  }
}

export class VersionedBlobStore {
  private blobs = new Map<string, { content: string; etag: string; version: number }>();

  putBlob(
    container: string,
    name: string,
    content: string,
    options?: { ifMatch?: string; ifNoneMatch?: string },
  ): { status: number; etag?: string; code?: string } {
    const key = `${container}/${name}`;
    const existing = this.blobs.get(key);
    if (options?.ifNoneMatch === '*') {
      if (existing) {
        return { status: 409, code: 'BlobAlreadyExists' };
      }
      const version = 1;
      const etag = `"${sha256Hex(`${key}:${version}:${content}`).slice(0, 16)}"`;
      this.blobs.set(key, { content, etag, version });
      return { status: 201, etag };
    }
    if (options?.ifNoneMatch !== undefined && existing && existing.etag === options.ifNoneMatch) {
      return { status: 412, code: 'ConditionNotMet' };
    }
    if (options?.ifMatch !== undefined) {
      if (!existing || existing.etag !== options.ifMatch) {
        return { status: 412, code: 'PreconditionFailed' };
      }
    }
    const version = (existing?.version ?? 0) + 1;
    const etag = `"${sha256Hex(`${key}:${version}:${content}`).slice(0, 16)}"`;
    this.blobs.set(key, { content, etag, version });
    return { status: 200, etag };
  }

  /** Create-once write using `If-None-Match: *`: returns 201 on create, 409 if already present. */
  createOnce(
    container: string,
    name: string,
    content: string,
  ): { status: number; etag?: string; code?: string } {
    return this.putBlob(container, name, content, { ifNoneMatch: '*' });
  }

  getBlob(container: string, name: string): { status: number; etag?: string; content?: string } {
    const existing = this.blobs.get(`${container}/${name}`);
    if (!existing) return { status: 404 };
    return { status: 200, etag: existing.etag, content: existing.content };
  }
}

export const LOGICAL_PARTITION_LIMIT_BYTES = 20 * 1024 * 1024 * 1024;

export class LogicalPartition {
  public bytesUsed = 0;

  write(sizeBytes: number): { status: number; substatus?: number; code?: string } {
    if (this.bytesUsed + sizeBytes > LOGICAL_PARTITION_LIMIT_BYTES) {
      return { status: 403, substatus: 1014, code: 'PartitionKeyRangeIsFull' };
    }
    this.bytesUsed += sizeBytes;
    return { status: 201 };
  }
}

export const MAX_PARTITION_RU_PER_SEC = 10_000;

export interface HpkQueryRouteResult {
  strategy: 'single-partition' | 'prefix-targeted' | 'fan-out';
  prefixLength: number;
  partitionsContacted: number;
  matchedLogicalPartitions: number;
}

export class HierarchicalPartitionCollection {
  private partitions = new Map<string, LogicalPartition>();
  public readonly keyPaths: string[];

  constructor(keyPaths: string[]) {
    this.keyPaths = keyPaths;
  }

  write(doc: Record<string, unknown>, sizeBytes: number): ReturnType<LogicalPartition['write']> {
    const key = this.keyPaths.map((p) => String(doc[p] ?? '')).join('!');
    let partition = this.partitions.get(key);
    if (!partition) {
      partition = new LogicalPartition();
      this.partitions.set(key, partition);
    }
    return partition.write(sizeBytes);
  }

  partitionCount(): number {
    return this.partitions.size;
  }

  maxUsageBytes(): number {
    let max = 0;
    for (const p of this.partitions.values()) {
      max = Math.max(max, p.bytesUsed);
    }
    return max;
  }

  /**
   * Routes a query using contiguous leading HPK prefix values.
   * Supplying leading `keyPaths[0]` (e.g. `tenantId`) targets only the partition(s)
   * holding that prefix; omitting `keyPaths[0]` forces a full fan-out across all
   * physical partitions.
   */
  routeQuery(filter: Record<string, string>, totalPhysicalPartitions: number): HpkQueryRouteResult {
    let prefixLength = 0;
    for (const path of this.keyPaths) {
      if (filter[path] === undefined) break;
      prefixLength += 1;
    }
    if (prefixLength === 0) {
      return {
        strategy: 'fan-out',
        prefixLength: 0,
        partitionsContacted: totalPhysicalPartitions,
        matchedLogicalPartitions: this.partitions.size,
      };
    }
    const prefixParts = this.keyPaths.slice(0, prefixLength).map((p) => filter[p] ?? '');
    const prefixJoined = prefixParts.join('!');
    let matchedLogical = 0;
    const physicalHits = new Set<number>();
    for (const key of this.partitions.keys()) {
      const parts = key.split('!');
      if (parts.slice(0, prefixLength).join('!') === prefixJoined) {
        matchedLogical += 1;
        // Subpartitions sharing the leading level co-locate on the leading-level hash range.
        physicalHits.add(hashPartitionKey(parts[0] ?? '', totalPhysicalPartitions));
      }
    }
    if (prefixLength === this.keyPaths.length) {
      return {
        strategy: 'single-partition',
        prefixLength,
        partitionsContacted: 1,
        matchedLogicalPartitions: Math.max(1, matchedLogical),
      };
    }
    return {
      strategy: 'prefix-targeted',
      prefixLength,
      partitionsContacted: Math.max(1, physicalHits.size),
      matchedLogicalPartitions: matchedLogical,
    };
  }
}

export function estimatePointReadRu(itemSizeKb = 1): number {
  return Math.max(1, Math.ceil(itemSizeKb));
}

export function estimateQueryRu(options: {
  partitionsContacted: number;
  baseRuPerPartition?: number;
  matchedItems?: number;
  itemSizeKb?: number;
}): number {
  const base = options.baseRuPerPartition ?? 2.8;
  const itemCharge =
    (options.matchedItems ?? 0) * Math.max(1, Math.ceil(options.itemSizeKb ?? 1)) * 0.5;
  return Number((options.partitionsContacted * base + itemCharge).toFixed(2));
}

function hashPartitionKey(key: string, buckets: number): number {
  const digest = sha256Bytes(key);
  return (digest[0] ?? 0) % buckets;
}

/** Models RU caps per physical partition plus SDK retry on 429. */
export class CosmosThroughputPool {
  public readonly totalRuPerSec: number;
  public readonly physicalPartitionCount: number;
  private usageByPartition = new Map<number, { windowMs: number; usedRu: number }>();

  constructor(options: { totalRuPerSec: number; physicalPartitionCount: number }) {
    this.totalRuPerSec = options.totalRuPerSec;
    this.physicalPartitionCount = options.physicalPartitionCount;
  }

  perPartitionCap(): number {
    return Math.min(
      MAX_PARTITION_RU_PER_SEC,
      Math.floor(this.totalRuPerSec / this.physicalPartitionCount),
    );
  }

  locatePartition(partitionKey: string): number {
    return hashPartitionKey(partitionKey, this.physicalPartitionCount);
  }

  consumeAt(
    partitionKey: string,
    ru: number,
    nowMs: number,
  ): { throttled: boolean; status: number; retryAfterMs: number } {
    const partition = this.locatePartition(partitionKey);
    const windowMs = Math.floor(nowMs / 1000) * 1000;
    const usage = this.usageByPartition.get(partition);
    const used = usage && usage.windowMs === windowMs ? usage.usedRu : 0;
    if (used + ru > this.perPartitionCap()) {
      return { throttled: true, status: 429, retryAfterMs: 100 };
    }
    this.usageByPartition.set(partition, { windowMs, usedRu: used + ru });
    return { throttled: false, status: 200, retryAfterMs: 0 };
  }

  /** SDK-style retry loop obeying x-ms-retry-after-ms on the virtual clock. */
  consumeWithRetry(
    partitionKey: string,
    ru: number,
    startMs: number,
    maxAttempts = 10,
  ): { ok: boolean; attempts: number; finishedAtMs: number } {
    let nowMs = startMs;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      const result = this.consumeAt(partitionKey, ru, nowMs);
      if (!result.throttled) {
        return { ok: true, attempts: attempt, finishedAtMs: nowMs };
      }
      nowMs += result.retryAfterMs + 1000;
    }
    return { ok: false, attempts: maxAttempts, finishedAtMs: nowMs };
  }
}

// Storage account naming policy and global-uniqueness registry shared by tests and TLA-ts.
export function validateStorageAccountName(name: string): { valid: boolean; reason: string } {
  if (name.length < 3 || name.length > 24) {
    return { valid: false, reason: 'Storage account names must be 3-24 characters long' };
  }
  if (!/^[a-z0-9]+$/.test(name)) {
    return {
      valid: false,
      reason: 'Storage account names must be lowercase alphanumeric (no hyphens)',
    };
  }
  return { valid: true, reason: 'Name is valid' };
}

export class StorageAccountNameRegistry {
  private taken = new Set<string>();

  register(name: string): { registered: boolean; reason: string } {
    const validity = validateStorageAccountName(name);
    if (!validity.valid) return { registered: false, reason: validity.reason };
    if (this.taken.has(name)) {
      return { registered: false, reason: 'NameAlreadyTaken: storage account DNS is global' };
    }
    this.taken.add(name);
    return { registered: true, reason: 'Registered' };
  }
}
