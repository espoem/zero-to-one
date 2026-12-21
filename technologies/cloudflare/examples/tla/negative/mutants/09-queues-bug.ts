// Mutant: handleRetryOrDlq routes to the DLQ when attempts >= maxRetries instead of > maxRetries, dead-lettering one attempt early.

export interface QueueMessage<T> {
  id: string;
  body: T;
  attempts: number;
}

export class QueuesEngine<T> {
  public readonly deadLetterQueue: QueueMessage<T>[] = [];
  public readonly ackedMessages: string[] = [];
  public readonly maxRetries: number;

  constructor(maxRetries: number = 3) {
    this.maxRetries = maxRetries;
  }

  async processBatch(
    messages: QueueMessage<T>[],
    consumer: (msg: QueueMessage<T>, ctrl: { ack: () => void; retry: () => void }) => Promise<void>,
  ): Promise<void> {
    for (const msg of messages) {
      let isAcked = false;
      let isRetried = false;

      const ctrl = {
        ack: () => {
          isAcked = true;
        },
        retry: () => {
          isRetried = true;
        },
      };

      try {
        await consumer(msg, ctrl);
        if (isRetried || !isAcked) {
          this.handleRetryOrDlq(msg);
        } else {
          this.ackedMessages.push(msg.id);
        }
      } catch {
        this.handleRetryOrDlq(msg);
      }
    }
  }

  private handleRetryOrDlq(msg: QueueMessage<T>): void {
    msg.attempts++;
    if (msg.attempts >= this.maxRetries) {
      this.deadLetterQueue.push(msg);
    }
  }
}
