// Mutant: ServiceBusQueue dead-letters on the first expired lock, before MaxDeliveryCount is reached.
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

export class ServiceBusQueueBug {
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
        // Seeded bug: ignores maxDeliveryCount and dead-letters on the first expiry.
        if (message.deliveryCount >= 1) {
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
