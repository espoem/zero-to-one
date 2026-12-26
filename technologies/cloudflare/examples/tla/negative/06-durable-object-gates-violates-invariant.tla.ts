// Seeded-bug spec: a failed request stays active (exit 12).
// Bounds: one actor, one request that may wait for external I/O that fails or ends well, one other request that may run in the meantime, at most 3 rounds.
// Unmodeled: output gates, blockConcurrencyWhile, and more than two requests at once.
// Implementation: technologies/cloudflare/examples/lib/edge-models.ts (DurableObjectActor).
import { DurableObjectActor } from './mutants/06-durable-object-gates-bug.ts';

let actor = new DurableObjectActor('gates');
let rounds = 0;

export const request = async (ioFails: boolean, otherRequest: boolean) => {
  if (rounds >= 3) return;
  rounds += 1;
  try {
    await actor.executeWithGates('a', async () => {
      if (otherRequest) await actor.executeWithGates('b');
      if (ioFails) throw new Error('fetch failed');
    });
  } catch {
    // The caller gets the error. The actor goes on.
  }
};

// Invariant: [Module 06 §2](../../../modules/06-durable-objects-and-actor-model.md#2-concurrency-control-input-gates-and-output-gates)
// When all requests have ended, no operation counts as active, also after a failed one.
export const endedRequestsAreNotActive = (): boolean =>
  rounds === 0 || actor.getCallLog().at(-1)!.endsWith('active=0');
