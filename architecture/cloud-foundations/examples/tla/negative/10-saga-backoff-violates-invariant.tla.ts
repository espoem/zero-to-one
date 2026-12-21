// Seeded-bug negative spec: backoff discards the MaxInterval cap and exceeds 5000ms at attempt 6 (expected exit 12).
// Bounds: 3 saga steps (ReserveInventory, AuthorizePayment, DispatchOrder); failure scenario in
// {none, payment, dispatch} with at most one run; backoff attempt in {0, 1, 2, 6} with baseMs=100, maxMs=5000 and jitter disabled.
// Unmodeled: real RPC latency, compensating-transaction failures, duplicate compensations, randomized full-jitter distribution.
// Implementation: architecture/cloud-foundations/examples/lib/cloud-models.ts (SagaCoordinator).
import { SagaCoordinator, type SagaStep } from './mutants/10-saga-backoff-uncapped.ts';

let scenario: 'none' | 'success' | 'fail-payment' | 'fail-dispatch' = 'none';
let runSuccess = true;
let failedAtStep = 'none';
let executedSteps: string[] = [];
let compensatedLog: string[] = [];
let runs = 0;
let backoffDone = false;
let lastAttempt: 0 | 1 | 2 | 6 = 0;
let lastBackoff = 0;

export async function runSaga(failAt: 'none' | 'payment' | 'dispatch'): Promise<void> {
  if (runs >= 1) return;
  const coordinator = new SagaCoordinator();
  const log: string[] = [];
  const steps: SagaStep[] = [
    {
      name: 'ReserveInventory',
      execute: async () => true,
      compensate: async () => {
        log.push('ReleaseInventory');
      },
    },
    {
      name: 'AuthorizePayment',
      execute: async () => failAt !== 'payment',
      compensate: async () => {
        log.push('RefundPayment');
      },
    },
    {
      name: 'DispatchOrder',
      execute: async () => failAt !== 'dispatch',
      compensate: async () => {
        log.push('CancelDispatch');
      },
    },
  ];
  const result = await coordinator.run(steps);
  scenario =
    failAt === 'none' ? 'success' : failAt === 'payment' ? 'fail-payment' : 'fail-dispatch';
  runSuccess = result.success;
  failedAtStep = result.failedAt ?? 'none';
  executedSteps = [...coordinator.executedSteps];
  compensatedLog = log;
  runs += 1;
}

export function probeBackoff(attempt: 0 | 1 | 2 | 6): void {
  if (backoffDone) return;
  lastAttempt = attempt;
  lastBackoff = SagaCoordinator.calculateExponentialBackoff(attempt, 100, 5000, false);
  backoffDone = true;
}

// Invariant: [Module 10 §3](../../../modules/10-serverless-and-durable-workflows.md#3-the-distributed-saga-pattern-compensating-transactions)
// A failed saga compensates only already-executed steps, strictly in reverse execution order, while a successful saga performs no compensations.
export function sagaCompensatesInReverseOrder(): boolean {
  if (runs === 0) return true;
  if (scenario === 'success') {
    return (
      runSuccess &&
      executedSteps.length === 3 &&
      executedSteps[0] === 'ReserveInventory' &&
      executedSteps[1] === 'AuthorizePayment' &&
      executedSteps[2] === 'DispatchOrder' &&
      compensatedLog.length === 0
    );
  }
  if (scenario === 'fail-payment') {
    return (
      !runSuccess &&
      failedAtStep === 'AuthorizePayment' &&
      executedSteps.length === 1 &&
      executedSteps[0] === 'ReserveInventory' &&
      compensatedLog.length === 1 &&
      compensatedLog[0] === 'ReleaseInventory'
    );
  }
  if (scenario === 'fail-dispatch') {
    return (
      !runSuccess &&
      failedAtStep === 'DispatchOrder' &&
      executedSteps.length === 2 &&
      compensatedLog.length === 2 &&
      compensatedLog[0] === 'RefundPayment' &&
      compensatedLog[1] === 'ReleaseInventory'
    );
  }
  return false;
}

// Invariant: [Module 10 §4](../../../modules/10-serverless-and-durable-workflows.md#4-retries-timeouts-and-exponential-backoff-with-jitter)
// Deterministic exponential backoff doubles per attempt and never exceeds the configured MaxInterval cap of 5000ms.
export function backoffObeysCap(): boolean {
  if (!backoffDone) return true;
  const expectedByAttempt: Record<number, number> = { 0: 100, 1: 200, 2: 400, 6: 5000 };
  return lastBackoff === expectedByAttempt[lastAttempt] && lastBackoff <= 5000;
}
