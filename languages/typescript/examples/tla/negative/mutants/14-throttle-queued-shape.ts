/**
 * Module 14 — pure finite-state machine behind `throttle()`.
 *
 * Mirrors `ThrottleState` in
 * `examples/14-strict-fp-es2024-vs-es6/lib/es2024/function.ts`: calls during the
 * cooling interval collapse to one latest queued payload that fires when it ends.
 */

export type ThrottleStatus = 'idle' | 'cooling' | 'coolingWithQueued' | 'disposed';

export interface ThrottleState {
  readonly status: ThrottleStatus;
  readonly queued: string | null;
  readonly timerActive: boolean;
}

const IDLE: ThrottleState = { status: 'idle', queued: null, timerActive: false };
const DISPOSED: ThrottleState = { status: 'disposed', queued: null, timerActive: false };

/** Pure transition table for one throttle machine. */
export class ThrottleMachine {
  private current: ThrottleState = IDLE;

  get state(): ThrottleState {
    return this.current;
  }

  /** Invoke the throttled operation; returns the payload if it fires immediately. */
  invoke(payload: string): string | null {
    const s = this.current;
    switch (s.status) {
      case 'disposed':
        return null;
      case 'idle':
        this.current = { status: 'cooling', queued: null, timerActive: true };
        return payload;
      case 'cooling':
      case 'coolingWithQueued':
        this.current = { status: 'coolingWithQueued', queued: payload, timerActive: true };
        return null;
    }
  }

  /** The cooldown interval ends; a queued payload fires and starts the next interval. */
  timerFires(): string | null {
    const s = this.current;
    switch (s.status) {
      case 'idle':
      case 'disposed':
        return null;
      case 'cooling':
        this.current = IDLE;
        return null;
      case 'coolingWithQueued': {
        const payload = s.queued;
        // Seeded bug: the fired payload stays attached while the state claims `cooling`.
        this.current = { status: 'cooling', queued: payload, timerActive: true };
        return payload;
      }
    }
  }

  /** Cancel the cooldown and any queued payload. */
  cancel(): void {
    if (this.current.status === 'idle' || this.current.status === 'disposed') return;
    this.current = IDLE;
  }

  /** Terminal disposal: clears the timer and rejects all later work. */
  dispose(): void {
    this.cancel();
    this.current = DISPOSED;
  }
}
