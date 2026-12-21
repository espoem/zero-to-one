/**
 * Module 14 — pure finite-state machine behind `debounce()`.
 *
 * The five states mirror `DebounceState` in
 * `examples/14-strict-fp-es2024-vs-es6/lib/es2024/function.ts`: an explicit state
 * carries only the payload and timer fields valid in that state.
 */

export type DebounceEdge = 'trailing' | 'leading' | 'both';

export type DebounceStatus =
  | 'idle'
  | 'waitingTrailing'
  | 'coolingLeading'
  | 'coolingWithPending'
  | 'disposed';

export interface DebounceState {
  readonly status: DebounceStatus;
  readonly pending: string | null;
  readonly timerActive: boolean;
}

export type DebounceEffect = 'none' | 'setTimer' | 'resetTimer' | 'clearTimer';

export interface DebounceTransition {
  readonly state: DebounceState;
  readonly effect: DebounceEffect;
  readonly fired: string | null;
}

const IDLE: DebounceState = { status: 'idle', pending: null, timerActive: false };
const DISPOSED: DebounceState = { status: 'disposed', pending: null, timerActive: false };

/** Pure transition table for one debounce machine. */
export class DebounceMachine {
  readonly edge: DebounceEdge;
  private current: DebounceState = IDLE;

  constructor(edge: DebounceEdge) {
    this.edge = edge;
  }

  get state(): DebounceState {
    return this.current;
  }

  /** Invoke the debounced operation; returns the payload if it fires immediately. */
  invoke(payload: string): string | null {
    const s = this.current;
    switch (s.status) {
      case 'disposed':
        return null;
      case 'idle': {
        if (this.edge === 'trailing') {
          this.current = { status: 'waitingTrailing', pending: payload, timerActive: true };
          return null;
        }
        this.current = { status: 'coolingLeading', pending: null, timerActive: true };
        return payload;
      }
      case 'waitingTrailing':
        this.current = { status: 'waitingTrailing', pending: payload, timerActive: true };
        return null;
      case 'coolingLeading':
        if (this.edge === 'leading') {
          this.current = { status: 'coolingLeading', pending: null, timerActive: true };
        } else if (this.edge === 'both') {
          this.current = { status: 'coolingWithPending', pending: payload, timerActive: true };
        } else {
          this.current = { status: 'waitingTrailing', pending: payload, timerActive: true };
        }
        return null;
      case 'coolingWithPending':
        this.current = { status: 'coolingWithPending', pending: payload, timerActive: true };
        return null;
    }
  }

  /** The scheduled timer fires. */
  timerFires(): string | null {
    const s = this.current;
    switch (s.status) {
      case 'idle':
      case 'disposed':
        return null;
      case 'coolingLeading':
        this.current = IDLE;
        return null;
      case 'waitingTrailing':
      case 'coolingWithPending': {
        const payload = s.pending;
        this.current = IDLE;
        return payload;
      }
    }
  }

  /** Cancel any pending work and return to idle. */
  cancel(): void {
    if (this.current.status === 'idle' || this.current.status === 'disposed') return;
    this.current = IDLE;
  }

  /** Fire the pending invocation now, if any. */
  flush(): string | null {
    const s = this.current;
    switch (s.status) {
      case 'idle':
      case 'disposed':
        return null;
      case 'coolingLeading':
        this.current = IDLE;
        return null;
      case 'waitingTrailing':
      case 'coolingWithPending': {
        const payload = s.pending;
        // Seeded bug: status returns to idle but the pending payload is not cleared.
        this.current = { status: 'idle', pending: payload, timerActive: false };
        return payload;
      }
    }
  }

  /** Terminal disposal: clears the timer and rejects all later work. */
  dispose(): void {
    this.cancel();
    this.current = DISPOSED;
  }
}
