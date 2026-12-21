// Seeded-bug negative spec: imports a faithful mutant copy from negative/mutants/.
// Bounds: at most 2 runs; method in {GET, POST}; outcome in {ok, reset, http-error}; retries = 2.
// Unmodeled: real network timing, backoff/jitter, idempotency keys, and response body streaming.
// Implementation: technologies/nodejs/examples/lib/07-http-utils.ts (withRetry).
import { withRetry, HttpError } from './mutants/07-http-utils-bug.ts';

let runs = 0;
let callsThisRun = 0;
let postRetried = false;
let budgetExceeded = false;

export const run = async (method: 'GET' | 'POST', outcome: 'ok' | 'reset' | 'http-error') => {
  if (runs >= 2) return;
  runs += 1;
  callsThisRun = 0;
  try {
    await withRetry(
      method,
      async () => {
        callsThisRun += 1;
        if (outcome === 'ok') return 'ok';
        if (outcome === 'reset') {
          throw Object.assign(new Error('socket reset'), { code: 'ECONNRESET' });
        }
        throw new HttpError(500, 'server error');
      },
      { retries: 2 },
    );
  } catch {}
  if (method === 'POST' && callsThisRun > 1) postRetried = true;
  if (callsThisRun > 3) budgetExceeded = true;
};

// Invariant: [Module 07 §5.1](../../../modules/07-networking-and-http.md#51-retrying-safely) — a non-idempotent method is never retried, and no run exceeds the retry budget of retries + 1 attempts.
export const retriesRespectIdempotencyAndBudget = (): boolean =>
  !postRetried && !budgetExceeded && callsThisRun <= 3;
