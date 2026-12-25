// Bounds: 2 orders, 1 piece in stock, each answer read at most 2 times, 2 possible answers of the provider.
// Unmodeled: prices, quantities, time, PostgreSQL, MongoDB and Kafka. The stock service and the provider are written here by hand; the real stock rules are Python code with their own tests.
// Implementation: architecture/order-platform/examples/tla/negative/mutants/order-saga-reopen-bug.ts (seeded bug).
// A crash needs no action of its own: every action is one transaction, and each one can happen again or never.
import {
  advance,
  stateToCharge,
  type OrderEvent,
  type OrderState,
} from './mutants/order-saga-reopen-bug.ts';

type Order = 0 | 1;
type Shelf = 'nothing' | 'held' | 'refused' | 'sold' | 'returned';

let orders: OrderState[] = ['placed', 'placed'];
/** The last message about each order that waits for the stock service. */
let announced: ('order.placed' | 'order.confirmed' | 'order.cancelled')[] = [
  'order.placed',
  'order.placed',
];
let shelf: Shelf[] = ['nothing', 'nothing'];
let provider: ('nothing' | 'paid' | 'declined')[] = ['nothing', 'nothing'];
let reads = [0, 0];
/** History: the state in which an order ended. */
let ended: (OrderState | 'open')[] = ['open', 'open'];

const receive = (order: Order, event: OrderEvent): void => {
  const step = advance(orders[order]!, event);
  if (step === null) return;
  orders[order] = step.state;
  if (step.announce !== null) announced[order] = step.announce;
  if (ended[order] === 'open' && step.state !== 'reserved') ended[order] = step.state;
};

/** One transaction of the stock service. A repeated message finds the stored result. */
export const stockReads = (order: Order) => {
  const message = announced[order];
  if (message === 'order.placed' && shelf[order] === 'nothing') {
    const isFree = !shelf.some((s) => s === 'held' || s === 'sold');
    shelf[order] = isFree ? 'held' : 'refused';
  }
  if (message === 'order.confirmed' && shelf[order] === 'held') shelf[order] = 'sold';
  if (message === 'order.cancelled' && shelf[order] === 'held') shelf[order] = 'returned';
};

/** The answer of the stock service stays in the topic, so it can be read again at any time. */
export const orderReadsAnswer = (order: Order) => {
  if (shelf[order] === 'nothing' || reads[order]! >= 2) return;
  reads[order] = reads[order]! + 1;
  receive(order, shelf[order] === 'refused' ? 'stock.refused' : 'stock.reserved');
};

/** The provider keeps its first answer for an order. */
export const charge = (order: Order, answer: 'paid' | 'declined') => {
  if (orders[order] === stateToCharge && provider[order] === 'nothing') provider[order] = answer;
};

/** The answer arrives now, late, twice, or never because the worker died. */
export const answerArrives = (order: Order) => {
  const answer = provider[order];
  if (answer === 'paid' || answer === 'declined') receive(order, answer);
};

// Invariant: [Architecture, the life of an order](../../../ARCHITECTURE.md#the-life-of-an-order) — nobody pays for pieces that the shelf does not hold.
export const nothingChargedWithoutPieces = (): boolean =>
  provider.every((p, order) => p !== 'paid' || shelf[order] === 'held' || shelf[order] === 'sold');

// Invariant: [Architecture, the life of an order](../../../ARCHITECTURE.md#the-life-of-an-order) — an order is confirmed only if it is paid.
export const confirmedMeansPaid = (): boolean =>
  orders.every((state, order) => state !== 'confirmed' || provider[order] === 'paid');

// Invariant: [Architecture, the life of an order](../../../ARCHITECTURE.md#the-life-of-an-order) — the stock service hears about the end of every order that holds pieces.
export const stockHearsTheEnd = (): boolean =>
  orders.every(
    (state, order) =>
      (state !== 'confirmed' && state !== 'cancelled') || announced[order] !== 'order.placed',
  );

// Invariant: [Architecture, the life of an order](../../../ARCHITECTURE.md#the-life-of-an-order) — a late or repeated message never opens an order again.
export const theEndIsFinal = (): boolean =>
  ended.every((end, order) => end === 'open' || orders[order] === end);
