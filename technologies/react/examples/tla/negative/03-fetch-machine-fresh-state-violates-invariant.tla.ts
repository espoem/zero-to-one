// Expected failure: exit 12 (violates illegalEventsReturnSameState because the mutant returns a fresh object for ignored events).
// Bounds: 4 events ('FETCH' | 'RESOLVE' | 'REJECT' | 'RESET'), at most 3 dispatches from the idle state. RESOLVE carries data ['x'] and REJECT carries error 'e'. Unmodeled: payload shapes beyond one data item and one error string, React scheduling, StrictMode double invocation, and reducer rebasing (modeled separately in 03-update-queue).
// Implementation: technologies/react/examples/lib/03-fetch-machine.ts (fetchMachine).
import {
  fetchMachine,
  type FetchEvent,
  type FetchState,
} from './mutants/03-fetch-machine-fresh-state-bug.ts';

type EventKind = 'FETCH' | 'RESOLVE' | 'REJECT' | 'RESET';
type Status = 'idle' | 'loading' | 'success' | 'error';

let state: FetchState = { status: 'idle' };
let previousState: FetchState = { status: 'idle' };
let lastEvent: EventKind | 'NONE' = 'NONE';
let sameReference = false;
let reachedSuccessLegally = false;
let reachedErrorLegally = false;
let steps = 0;

const toEvent = (kind: EventKind): FetchEvent => {
  if (kind === 'RESOLVE') return { type: 'RESOLVE', data: ['x'] };
  if (kind === 'REJECT') return { type: 'REJECT', error: 'e' };
  return { type: kind };
};

const isLegalFrom = (status: Status, kind: EventKind): boolean =>
  status === 'loading'
    ? kind === 'RESOLVE' || kind === 'REJECT'
    : kind === 'FETCH' || kind === 'RESET';

export const dispatch = (kind: EventKind) => {
  if (steps >= 3) return;
  previousState = state;
  const previousStatus: Status = previousState.status;
  const next = fetchMachine(state, toEvent(kind));
  sameReference = next === state;
  if (previousStatus === 'loading' && kind === 'RESOLVE' && next.status === 'success') {
    reachedSuccessLegally = true;
  }
  if (previousStatus === 'loading' && kind === 'REJECT' && next.status === 'error') {
    reachedErrorLegally = true;
  }
  state = next;
  lastEvent = kind;
  steps += 1;
};

// Invariant: [Module 03 §6.2](../../../modules/03-state-hooks-and-closures.md#62-reducers-as-state-machines) — every illegal (state, event) pair returns the identical state object so useReducer can bail out.
export const illegalEventsReturnSameState = (): boolean =>
  lastEvent === 'NONE' || isLegalFrom(previousState.status, lastEvent) || sameReference;

// Invariant: [Module 03 §6.2](../../../modules/03-state-hooks-and-closures.md#62-reducers-as-state-machines) — success and error states are reachable only through a RESOLVE or REJECT while loading, never from idle or success.
export const noSuccessOrErrorWithoutLegalTransition = (): boolean =>
  (state.status !== 'success' || reachedSuccessLegally) &&
  (state.status !== 'error' || reachedErrorLegally);
