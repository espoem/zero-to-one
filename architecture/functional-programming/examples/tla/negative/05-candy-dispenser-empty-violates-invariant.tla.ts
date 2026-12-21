// Seeded bug: stepMachine omits m.candies <= 0 guard, violating candyCountBounded (expected exit 12).
// Bounds: initial Machine has locked = true, candies = 2, coins = 0; up to 6 sequential transitions
// with inputs drawn from 'Coin' | 'Turn'; step cap stops exploration after 6 transitions.
// Unmodeled: unbounded candy inventories, integer overflow on coins, concurrent callers.
// Implementation: architecture/functional-programming/examples/lib/02-laziness-and-state.ts (stepMachine).
import { type Machine, stepMachine } from './mutants/05-candy-dispenser-no-empty-guard.ts';

const INITIAL_CANDIES = 2;

let machine: Machine = { locked: true, candies: INITIAL_CANDIES, coins: 0 };
let steps = 0;
let changedWhileEmpty = false;

export const press = (input: 'Coin' | 'Turn'): void => {
  if (steps >= 6) return;
  const prev = machine;
  const next = stepMachine(input)(prev);
  if (
    prev.candies === 0 &&
    (next.locked !== prev.locked || next.candies !== prev.candies || next.coins !== prev.coins)
  ) {
    changedWhileEmpty = true;
  }
  machine = next;
  steps += 1;
};

// Invariant: [Module 05 §6](../../../modules/05-purely-functional-state-and-combinators.md#6-finite-state-machines-mealy-machines-and-production-protocols)
// Candy count stays bounded within [0, INITIAL_CANDIES] and empty machines ignore all subsequent inputs.
export const candyCountBounded = (): boolean =>
  machine.candies >= 0 && machine.candies <= INITIAL_CANDIES && !changedWhileEmpty;

// Invariant: [Module 05 §6](../../../modules/05-purely-functional-state-and-combinators.md#6-finite-state-machines-mealy-machines-and-production-protocols)
// Every accepted coin either unlocked the machine (locked == false) or paid for a dispensed candy.
export const coinsMatchDispensed = (): boolean =>
  machine.coins >= 0 &&
  machine.coins === INITIAL_CANDIES - machine.candies + (machine.locked ? 0 : 1);
