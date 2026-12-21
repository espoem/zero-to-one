// Faithful copy of ApfQueueSimulator from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: assignQueue ignores the requester's shuffle-sharded hand and sends every request to queue 0.
function apfHash(input: string): number {
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) % 2147483647;
  }
  return hash;
}

export class ApfQueueSimulator {
  private queues: Array<{ requests: string[] }>;
  private totalQueues: number;
  private handSize: number;

  constructor(totalQueues = 64, handSize = 8) {
    this.totalQueues = totalQueues;
    this.handSize = handSize;
    this.queues = Array.from({ length: totalQueues }, () => ({ requests: [] }));
  }

  assignQueue(requesterKey: string, requestId: string): number {
    const queueIndices: number[] = [];
    let salt = 0;

    while (queueIndices.length < this.handSize) {
      const idx = apfHash(`${requesterKey}:${salt}`) % this.totalQueues;
      if (!queueIndices.includes(idx)) {
        queueIndices.push(idx);
      }
      salt++;
    }

    // Seeded bug: hand selection is discarded and all requests share queue 0.
    const bestQueue = 0;
    this.queues[bestQueue]!.requests.push(requestId);
    return bestQueue;
  }

  getQueueDepth(index: number): number {
    return this.queues[index]?.requests.length ?? 0;
  }
}
