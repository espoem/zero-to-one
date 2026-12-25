// Seeded-bug spec: the mutant differs in that the IDs start again after a lost connection (exit 12).
// Bounds: at most three requests from any number of callers; answers arrive in any order, late or never; the connection breaks at any time. Unmodeled: a server that answers twice, streams with several answers.
// Implementation: technologies/nestjs/examples/lib/11-calls.ts (begin, finish, disconnect).
import { begin, disconnect, finish, noCalls, type Calls } from './mutants/11-calls-same-ids.ts';

interface Request {
  id: number;
  answer: 'open' | 'on its way' | 'gone';
  /** How often the caller got a result. */
  ends: number;
}

let calls: Calls = noCalls;
let requests: Request[] = [];

const end = (request: Request): Request => ({ ...request, ends: request.ends + 1 });

export const call = () => {
  if (requests.length === 3) return;
  const next = begin(calls);
  calls = next.calls;
  requests = [...requests, { id: next.id, answer: 'open', ends: 0 }];
};

export const serverAnswers = (index: 0 | 1 | 2) => {
  if (requests[index]?.answer !== 'open') return;
  requests = requests.map((request, i) =>
    i === index ? { ...request, answer: 'on its way' } : request,
  );
};

export const answerArrives = (index: 0 | 1 | 2) => {
  const request = requests[index];
  if (!request || request.answer !== 'on its way') return;
  const next = finish(calls, request.id);
  calls = next.calls;
  const done: Request = { ...request, answer: 'gone' };
  requests = requests.map((other, i) => (i === index ? (next.known ? end(done) : done) : other));
};

export const timeout = (index: 0 | 1 | 2) => {
  const request = requests[index];
  // The timer of a call stops when the call ends.
  if (!request || request.ends > 0) return;
  const next = finish(calls, request.id);
  calls = next.calls;
  if (next.known) requests = requests.map((other, i) => (i === index ? end(other) : other));
};

export const connectionBreaks = () => {
  const next = disconnect(calls);
  calls = next.calls;
  requests = requests.map((request) =>
    request.ends === 0 && next.lost.includes(request.id) ? end(request) : request,
  );
};

// Invariant: [Module 11 §3](../../../modules/11-microservices-and-transports.md#3-one-connection-many-calls) — no caller gets two results.
export const endsOnce = (): boolean => requests.every((request) => request.ends <= 1);

// Invariant: [Module 11 §3](../../../modules/11-microservices-and-transports.md#3-one-connection-many-calls) — a call without a result is still waiting, so it can end.
export const nobodyIsForgotten = (): boolean =>
  requests.every((request) => request.ends > 0 || calls.waiting.includes(request.id));
