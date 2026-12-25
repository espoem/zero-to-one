// The life of an order. Pure: no database, no network, no clock.
// Every step runs in the transaction that changes the order, so this file decides everything.

export type OrderState = 'placed' | 'reserved' | 'refused' | 'confirmed' | 'cancelled';

/** The first two come from the stock service, the last two from the payment provider. */
export type OrderEvent = 'stock.reserved' | 'stock.refused' | 'paid' | 'declined';

export interface Step {
  readonly state: OrderState;
  /** What the stock service must hear, in the same transaction as the new state. */
  readonly announce: 'order.confirmed' | 'order.cancelled' | null;
}

/** No order can get here. If one does, a program is wrong, and a repetition would not help. */
export class ImpossibleEvent extends Error {}

/** Returns the next step, or null if the order already knows this event. */
export function advance(state: OrderState, event: OrderEvent): Step | null {
  switch (event) {
    case 'stock.reserved':
      if (state === 'placed') return { state: 'reserved', announce: null };
      if (state !== 'refused') return { state: 'reserved', announce: null };
      break;
    case 'stock.refused':
      if (state === 'placed') return { state: 'refused', announce: null };
      if (state === 'refused') return null;
      break;
    case 'paid':
      if (state === 'reserved') return { state: 'confirmed', announce: 'order.confirmed' };
      if (state === 'confirmed') return null;
      break;
    case 'declined':
      if (state === 'reserved') return { state: 'cancelled', announce: 'order.cancelled' };
      if (state === 'cancelled') return null;
      break;
  }
  throw new ImpossibleEvent(`${event} for an order that is ${state}`);
}

/** Only pieces that wait on the shelf may be charged. */
export const stateToCharge: OrderState = 'reserved';
