import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  type Operation,
  RegisterModel,
  checkLinearizability,
} from './lib/04-linearizability-checker.ts';

export { type Operation, RegisterModel, checkLinearizability };

describe('Module 04: Linearizability Checker (WGL Algorithm)', () => {
  test('Verifies valid concurrent linearizable history', () => {
    // Op 1: Write(100) from t=1 to t=10
    // Op 2: Read(100) from t=5 to t=15 (concurrent with write)
    // Op 3: Read(100) from t=12 to t=20 (starts after write finished)
    const history: Operation[] = [
      { id: 1, type: 'write', val: 100, inv: 1, res: 10 },
      { id: 2, type: 'read', val: 100, inv: 5, res: 15 },
      { id: 3, type: 'read', val: 100, inv: 12, res: 20 },
    ];

    assert.equal(checkLinearizability(history, 0), true);
  });

  test('Catches non-linearizable history (stale read after write completed)', () => {
    // Op 1: Write(100) from t=1 to t=10 (COMPLETED at t=10)
    // Op 2: Read() from t=12 to t=18 (Invoked AFTER write completed, but returns stale 0!)
    const invalidHistory: Operation[] = [
      { id: 1, type: 'write', val: 100, inv: 1, res: 10 },
      { id: 2, type: 'read', val: 0, inv: 12, res: 18 },
    ];

    assert.equal(checkLinearizability(invalidHistory, 0), false);
  });

  test('Catches new-then-old anomaly across concurrent readers', () => {
    // Write(1) takes place from t=1 to t=20
    // Reader A reads 1 from t=5 to t=10 (observes new value)
    // Reader B reads 0 from t=12 to t=15 (invoked AFTER Reader A finished, but observes old value!)
    const staleHistory: Operation[] = [
      { id: 1, type: 'write', val: 1, inv: 1, res: 20 },
      { id: 2, type: 'read', val: 1, inv: 5, res: 10 },
      { id: 3, type: 'read', val: 0, inv: 12, res: 15 },
    ];

    // Must be rejected: Reader B observed 0 after Reader A observed 1 in real time
    assert.equal(checkLinearizability(staleHistory, 0), false);
  });
});
