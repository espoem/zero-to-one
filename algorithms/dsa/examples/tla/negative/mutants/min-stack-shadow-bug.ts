// Seeded bug for the TLA-ts invariant check: push records the pushed value instead of the running minimum.
// Copied from ../../../lib/02b-queues-and-min-stack.ts; only the marked defect differs.
export class MinStack {
  private data: number[] = [];
  private mins: number[] = []; // mins[i] = min(data[0..i])
  push(x: number): void {
    this.data.push(x);
    this.mins.push(x);
  }
  pop(): number | undefined {
    this.mins.pop();
    return this.data.pop();
  }
  min(): number | undefined {
    return this.mins[this.mins.length - 1];
  }
}
