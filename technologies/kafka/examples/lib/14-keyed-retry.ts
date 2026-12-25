export interface KeyedEvent {
  readonly key: string;
  readonly sequence: number;
}

interface Waiting {
  readonly events: KeyedEvent[];
  attempts: number;
}

/**
 * Lets the events of other keys pass while a failed event waits for its next attempt. Later events
 * of the same key wait behind it, so that each key keeps its order.
 */
export class KeyedRetry {
  private readonly waiting = new Map<string, Waiting>();
  private readonly maxAttempts: number;

  constructor(maxAttempts: number) {
    this.maxAttempts = maxAttempts;
  }

  /** May this new event be handled now? If not, it waits behind the others of its key. */
  admit(event: KeyedEvent): boolean {
    const waiting = this.waiting.get(event.key);
    if (waiting === undefined) return true;
    waiting.events.push(event);
    return false;
  }

  /** The first attempt failed for an event that was admitted. */
  failed(event: KeyedEvent): void {
    this.waiting.set(event.key, { events: [event], attempts: 1 });
  }

  /** The event of this key to try next, or `undefined` if none waits or a person must decide. */
  due(key: string): KeyedEvent | undefined {
    const waiting = this.waiting.get(key);
    if (waiting === undefined || waiting.attempts >= this.maxAttempts) return undefined;
    return waiting.events[0];
  }

  /** Reports the result of trying `due(key)`. */
  retried(key: string, succeeded: boolean): void {
    const waiting = this.waiting.get(key);
    if (waiting === undefined || waiting.attempts >= this.maxAttempts) return;
    if (succeeded) this.removeFirst(key);
    else waiting.attempts += 1;
  }

  /** A person repaired the cause: the first event may be tried again. */
  resume(key: string): void {
    const waiting = this.waiting.get(key);
    if (waiting !== undefined) waiting.attempts = 0;
  }

  /** A person gives up the first event. Returns it for the dead-letter topic. */
  skip(key: string): KeyedEvent | undefined {
    const first = this.waiting.get(key)?.events[0];
    this.removeFirst(key);
    return first;
  }

  waitingFor(key: string): number {
    return this.waiting.get(key)?.events.length ?? 0;
  }

  private removeFirst(key: string): void {
    const waiting = this.waiting.get(key);
    if (waiting === undefined) return;
    waiting.events.shift();
    waiting.attempts = 0;
    if (waiting.events.length === 0) this.waiting.delete(key);
  }
}
