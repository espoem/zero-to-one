/**
 * Seeded-bug mutant of PubSubSubscriptionSimulator: ordered pull ignores inFlightKeys and delivers every key's messages concurrently.
 */

export interface PubSubMessage {
  id: string;
  data: string;
  orderingKey?: string;
  publishTimeMs: number;
  deliveryAttempts: number;
}

export class PubSubSubscriptionSimulatorBug {
  private messages: PubSubMessage[] = [];
  private deadLetterQueue: PubSubMessage[] = [];
  private inFlightKeys: Set<string> = new Set();
  public readonly enableMessageOrdering: boolean;
  public readonly ackDeadlineSeconds: number;
  public readonly maxDeliveryAttempts?: number;

  constructor(
    enableMessageOrdering: boolean = false,
    ackDeadlineSeconds: number = 10,
    maxDeliveryAttempts?: number,
  ) {
    this.enableMessageOrdering = enableMessageOrdering;
    this.ackDeadlineSeconds = ackDeadlineSeconds;
    this.maxDeliveryAttempts = maxDeliveryAttempts;
  }

  public publish(msg: Omit<PubSubMessage, 'deliveryAttempts'>): void {
    this.messages.push({
      ...msg,
      deliveryAttempts: 0,
    });
  }

  public pull(_nowMs: number = Date.now()): PubSubMessage[] {
    if (!this.enableMessageOrdering) {
      return this.messages.map((m) => {
        m.deliveryAttempts++;
        return m;
      });
    }

    const eligible: PubSubMessage[] = [];

    for (const msg of this.messages) {
      if (msg.orderingKey) {
        // Seeded bug: inFlightKeys is ignored, so all messages of an ordering key become eligible.
        this.inFlightKeys.add(msg.orderingKey);
        msg.deliveryAttempts++;
        eligible.push(msg);
      } else {
        msg.deliveryAttempts++;
        eligible.push(msg);
      }
    }

    return eligible;
  }

  public acknowledge(messageId: string): boolean {
    const idx = this.messages.findIndex((m) => m.id === messageId);
    if (idx !== -1) {
      const msg = this.messages[idx];
      if (msg?.orderingKey) {
        this.inFlightKeys.delete(msg.orderingKey);
      }
      this.messages.splice(idx, 1);
      return true;
    }
    return false;
  }

  public handleNackOrTimeout(messageId: string): { movedToDlq: boolean } {
    const msg = this.messages.find((m) => m.id === messageId);
    if (!msg) return { movedToDlq: false };

    if (msg.orderingKey) {
      this.inFlightKeys.delete(msg.orderingKey);
    }

    if (this.maxDeliveryAttempts && msg.deliveryAttempts >= this.maxDeliveryAttempts) {
      this.deadLetterQueue.push(msg);
      const idx = this.messages.findIndex((m) => m.id === messageId);
      if (idx !== -1) this.messages.splice(idx, 1);
      return { movedToDlq: true };
    }

    return { movedToDlq: false };
  }

  public getPendingCount(): number {
    return this.messages.length;
  }

  public getDlqCount(): number {
    return this.deadLetterQueue.length;
  }
}
