// Extracted contract gate from 05-testing-quality-gates-and-merge-trains.test.ts.
export function contractGate(contracts: ReadonlyArray<{ consumer: string; verified: boolean }>): {
  allowed: boolean;
  blockedBy: string[];
} {
  const blockedBy = contracts.filter((c) => !c.verified).map((c) => c.consumer);
  return { allowed: blockedBy.length === 0, blockedBy };
}
