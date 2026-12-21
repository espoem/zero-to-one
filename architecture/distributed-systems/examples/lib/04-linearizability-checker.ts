/**
 * Operation in an execution history.
 */
export interface Operation {
  id: number;
  type: 'read' | 'write';
  val: number;
  inv: number; // invocation timestamp
  res: number; // response timestamp
}

/**
 * State model for a single register:
 * Initial value is 0.
 * write(x) updates state to x and returns x.
 * read() returns current state.
 */
export class RegisterModel {
  static step(state: number, op: Operation): { valid: boolean; nextState: number } {
    if (op.type === 'write') {
      return { valid: true, nextState: op.val };
    }
    if (op.type === 'read') {
      return { valid: state === op.val, nextState: state };
    }
    return { valid: false, nextState: state };
  }
}

/**
 * Wing-Gong (WGL) Linearizability Checker with memoization.
 * Returns true if history is linearizable under RegisterModel.
 */
export function checkLinearizability(history: Operation[], initialVal = 0): boolean {
  // Sort operations by invocation time
  const ops = [...history].sort((a, b) => a.inv - b.inv);
  const memo = new Set<string>();

  function search(remainingOps: Operation[], currentState: number): boolean {
    if (remainingOps.length === 0) return true;

    // Memoization key: bitmask or sorted IDs + currentState
    const key = `${remainingOps.map((o) => o.id).join(',')}:${currentState}`;
    if (memo.has(key)) return false;

    // Find the minimal response time among all remaining operations
    let minRes = Infinity;
    for (const op of remainingOps) {
      if (op.res < minRes) minRes = op.res;
    }

    // Any operation whose invocation is <= minRes can be linearized next
    for (let i = 0; i < remainingOps.length; i++) {
      const candidate = remainingOps[i]!;
      if (candidate.inv <= minRes) {
        const { valid, nextState } = RegisterModel.step(currentState, candidate);
        if (valid) {
          const nextRemaining = [...remainingOps.slice(0, i), ...remainingOps.slice(i + 1)];
          if (search(nextRemaining, nextState)) {
            return true;
          }
        }
      }
    }

    memo.add(key);
    return false;
  }

  return search(ops, initialVal);
}
