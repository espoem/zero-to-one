// Faithful copy of BrokerageOmsRms from architecture/system-design/examples/lib/case-studies-iv-models.ts
// with one seeded bug: cancelOrder() subtracts released margin from available instead of adding it.
import type { BrokerOrder } from '../../../lib/case-studies-iv-models.ts';

export class BrokerageOmsRms {
  availableMarginMinor: bigint;
  blockedMarginMinor = 0n;
  readonly orders = new Map<string, BrokerOrder>();

  constructor(initialMarginMinor: bigint) {
    if (initialMarginMinor < 0n) throw new RangeError('initialMarginMinor must be >= 0');
    this.availableMarginMinor = initialMarginMinor;
  }

  placeBuyOrder(
    clientOrderId: string,
    symbol: string,
    qty: number,
    limitPriceMinor: bigint,
  ): BrokerOrder {
    const existing = this.orders.get(clientOrderId);
    if (existing) return existing;
    if (qty <= 0 || limitPriceMinor <= 0n) {
      throw new RangeError('qty and limitPriceMinor must be positive');
    }

    const required = BigInt(qty) * limitPriceMinor;
    if (this.availableMarginMinor < required) {
      const rejected: BrokerOrder = {
        clientOrderId,
        symbol,
        qty,
        limitPriceMinor,
        reservedMarginMinor: 0n,
        filledQty: 0,
        state: 'REJECTED',
      };
      this.orders.set(clientOrderId, rejected);
      return rejected;
    }

    this.availableMarginMinor -= required;
    this.blockedMarginMinor += required;
    const order: BrokerOrder = {
      clientOrderId,
      symbol,
      qty,
      limitPriceMinor,
      reservedMarginMinor: required,
      filledQty: 0,
      state: 'OPEN',
    };
    this.orders.set(clientOrderId, order);
    return order;
  }

  applyExchangeFill(clientOrderId: string, fillQty: number): BrokerOrder {
    const order = this.orders.get(clientOrderId);
    if (!order) throw new Error(`Unknown order ${clientOrderId}`);
    if (order.state === 'FILLED' || order.state === 'CANCELLED' || order.state === 'REJECTED') {
      throw new Error(`Illegal fill on terminal order state ${order.state}`);
    }
    if (fillQty <= 0 || order.filledQty + fillQty > order.qty) {
      throw new RangeError('Invalid fill quantity');
    }
    order.filledQty += fillQty;
    order.state = order.filledQty === order.qty ? 'FILLED' : 'PARTIAL';
    return order;
  }

  cancelOrder(clientOrderId: string): BrokerOrder {
    const order = this.orders.get(clientOrderId);
    if (!order) throw new Error(`Unknown order ${clientOrderId}`);
    if (order.state === 'FILLED' || order.state === 'CANCELLED' || order.state === 'REJECTED') {
      throw new Error(`Cannot cancel terminal order in state ${order.state}`);
    }
    const unfilledQty = order.qty - order.filledQty;
    const releaseMargin = BigInt(unfilledQty) * order.limitPriceMinor;
    this.blockedMarginMinor -= releaseMargin;
    this.availableMarginMinor -= releaseMargin; // Seeded bug: debits available margin instead of releasing it.
    order.state = 'CANCELLED';
    return order;
  }
}
