// Seeded-bug spec: the mutant ignores that a watched key was changed, so both clients sell the last piece (exit 12).
// Bounds: two clients that each want to sell one piece from a stock of 1, with up to two attempts each. Unmodeled: conditions of EXEC, lost connections, expiry of watched keys.
// Implementation: technologies/valkey/examples/lib/05-transaction-store.ts (TransactionStore, Transaction).
import {
  TransactionBug as Transaction,
  TransactionStore,
} from './mutants/05-transaction-store-ignore-watch.ts';

type Client = 0 | 1;

let store = new TransactionStore();
let transactions: Transaction[] = [new Transaction(store), new Transaction(store)];
let seen: number[] = [-1, -1];
let attempts: number[] = [0, 0];
let sold = 0;

const stock = (): number => Number(store.get('stock') ?? '1');

export const watchAndRead = (client: Client) => {
  if (seen[client] !== -1 || (attempts[client] as number) >= 2) return;
  (transactions[client] as Transaction).watch('stock');
  seen[client] = stock();
  attempts[client] = (attempts[client] as number) + 1;
};

export const sell = (client: Client) => {
  if (seen[client] === -1) return;
  const next = (seen[client] as number) - 1;
  seen[client] = -1;
  if (next < 0) return;
  const replies = (transactions[client] as Transaction).exec([
    { name: 'SET', key: 'stock', value: String(next) },
  ]);
  if (replies !== null) sold += 1;
};

// Invariant: [Module 05 §2](../../../modules/05-transactions-scripts-and-functions.md#2-read-decide-write) — nothing is sold twice.
export const nothingIsSoldTwice = (): boolean => sold + stock() === 1;
