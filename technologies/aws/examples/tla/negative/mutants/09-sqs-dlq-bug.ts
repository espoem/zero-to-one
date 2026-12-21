// Faithful copy of SqsQueueSimulation from technologies/aws/examples/lib/09-sqs-dlq.ts
// with one seeded bug: a message is routed to the DLQ on the maxReceiveCount-th receive instead of after it.
export interface SqsMessage {
  id: string;
  body: string;
  receiptHandle: string;
  receiveCount: number;
  sentAt: number;
  visibleAt: number;
}

export class SqsQueueSimulation {
  private messages: SqsMessage[] = [];
  private dlqMessages: SqsMessage[] = [];
  public readonly visibilityTimeoutSeconds: number;
  public readonly maxReceiveCount: number;
  private readonly deterministic: boolean;
  private tokenCounter = 0;

  constructor(
    options: {
      visibilityTimeoutSeconds?: number;
      maxReceiveCount?: number;
      deterministic?: boolean;
    } = {},
  ) {
    this.visibilityTimeoutSeconds = options.visibilityTimeoutSeconds ?? 30;
    this.maxReceiveCount = options.maxReceiveCount ?? 3;
    this.deterministic = options.deterministic ?? false;
  }

  private nextToken(prefix: string): string {
    if (this.deterministic) {
      this.tokenCounter += 1;
      return `${prefix}-${this.tokenCounter}`;
    }
    return `${prefix}-${Math.random().toString(36).substring(2, 9)}`;
  }

  public sendMessage(body: string, currentTime: number = Date.now()): SqsMessage {
    const msg: SqsMessage = {
      id: this.nextToken('msg'),
      body,
      receiptHandle: this.nextToken('rcpt'),
      receiveCount: 0,
      sentAt: currentTime,
      visibleAt: currentTime,
    };
    this.messages.push(msg);
    return msg;
  }

  public receiveMessages(maxBatchSize: number, currentTime: number = Date.now()): SqsMessage[] {
    const available: SqsMessage[] = [];
    const remaining: SqsMessage[] = [];

    for (const msg of this.messages) {
      if (currentTime >= msg.visibleAt) {
        msg.receiveCount += 1;
        if (msg.receiveCount >= this.maxReceiveCount) {
          // Seeded bug: off-by-one maxReceiveCount
          // Route to Dead-Letter Queue
          this.dlqMessages.push(msg);
        } else {
          msg.visibleAt = currentTime + this.visibilityTimeoutSeconds * 1000;
          msg.receiptHandle = this.nextToken('rcpt');
          if (available.length < maxBatchSize) {
            available.push(msg);
            remaining.push(msg);
          } else {
            msg.receiveCount -= 1; // Not delivered in this batch
            remaining.push(msg);
          }
        }
      } else {
        remaining.push(msg);
      }
    }

    this.messages = remaining;
    return available;
  }

  public deleteMessage(receiptHandle: string): boolean {
    const initialLen = this.messages.length;
    this.messages = this.messages.filter((m) => m.receiptHandle !== receiptHandle);
    return this.messages.length < initialLen;
  }

  public redriveDlq(): number {
    const count = this.dlqMessages.length;
    for (const msg of this.dlqMessages) {
      msg.receiveCount = 0;
      msg.visibleAt = Date.now();
      this.messages.push(msg);
    }
    this.dlqMessages = [];
    return count;
  }

  public getQueueLength(): { primary: number; dlq: number; inFlight: number } {
    const now = Date.now();
    const inFlight = this.messages.filter((m) => m.visibleAt > now).length;
    return {
      primary: this.messages.length,
      dlq: this.dlqMessages.length,
      inFlight,
    };
  }
}
