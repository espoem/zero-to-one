export interface MessageEnvelope {
  id: string;
  body: string;
  idempotencyKey: string;
  receiveCount: number;
  visibleAfter: number;
}

export class CloudQueue {
  public readonly visibilityTimeoutMs: number;
  public readonly maxReceiveCount: number;
  private messages: MessageEnvelope[] = [];
  public deadLetterQueue: MessageEnvelope[] = [];
  private processedKeys = new Set<string>();

  constructor(visibilityTimeoutMs: number, maxReceiveCount: number) {
    this.visibilityTimeoutMs = visibilityTimeoutMs;
    this.maxReceiveCount = maxReceiveCount;
  }

  public enqueue(
    body: string,
    idempotencyKey: string,
    now: number = Date.now(),
    id?: string,
  ): void {
    const msg: MessageEnvelope = {
      id: id ?? `msg-${Math.random().toString(36).slice(2, 9)}`,
      body,
      idempotencyKey,
      receiveCount: 0,
      visibleAfter: now,
    };
    this.messages.push(msg);
  }

  public receive(now: number = Date.now()): MessageEnvelope | null {
    const index = this.messages.findIndex((m) => m.visibleAfter <= now);
    if (index === -1) return null;

    const msg = this.messages[index]!;
    msg.receiveCount++;
    if (msg.receiveCount >= this.maxReceiveCount) {
      this.messages.splice(index, 1);
      this.deadLetterQueue.push(msg);
      return null;
    }

    msg.visibleAfter = now + this.visibilityTimeoutMs;
    return msg;
  }

  public acknowledge(
    messageId: string,
    idempotencyKey: string,
  ): { processed: boolean; duplicate: boolean } {
    const idx = this.messages.findIndex((m) => m.id === messageId);
    if (idx !== -1) {
      this.messages.splice(idx, 1);
    }
    if (this.processedKeys.has(idempotencyKey)) {
      return { processed: false, duplicate: true };
    }
    this.processedKeys.add(idempotencyKey);
    return { processed: true, duplicate: false };
  }
}
