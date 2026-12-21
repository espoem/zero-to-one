// Faithful copy of PaymentService from architecture/system-design/examples/lib/system-design-models.ts
// with one seeded bug: charge() drops the duplicate active-order check across distinct idempotency keys.
export class IdempotencyConflictError extends Error {
  readonly statusCode = 409;
  constructor(key: string) {
    super(`409 Conflict: Idempotency key ${key} reused with different payload`);
    this.name = 'IdempotencyConflictError';
  }
}

export class DuplicateOrderError extends Error {
  readonly statusCode = 409;
  constructor(orderId: string, existingStatus: PaymentStatus) {
    super(
      `409 Conflict: Order ${orderId} already has an active or settled payment (${existingStatus})`,
    );
    this.name = 'DuplicateOrderError';
  }
}

export class PspTimeoutError extends Error {
  constructor() {
    super('PSP gateway request timed out — outcome unknown');
    this.name = 'PspTimeoutError';
  }
}

export type PaymentStatus = 'SUCCEEDED' | 'FAILED' | 'PENDING_RECONCILIATION';

export interface PaymentRequest {
  idempotencyKey: string;
  orderId: string;
  amountMinor: number;
  currency: string;
}

export interface PaymentRecord {
  paymentId: string;
  idempotencyKey: string;
  orderId: string;
  amountMinor: number;
  currency: string;
  status: PaymentStatus;
  pspCalls: number;
}

export interface PspClient {
  charge(orderId: string, amountMinor: number, currency: string): 'SUCCEEDED' | 'FAILED';
}

export class PaymentService {
  private readonly psp: PspClient;
  private readonly recordsByKey = new Map<string, PaymentRecord>();
  private readonly recordsByOrder = new Map<string, PaymentRecord>();
  private nextPaymentSeq = 1;

  constructor(psp: PspClient) {
    this.psp = psp;
  }

  charge(req: PaymentRequest): PaymentRecord {
    const existing = this.recordsByKey.get(req.idempotencyKey);
    if (existing) {
      if (
        existing.orderId !== req.orderId ||
        existing.amountMinor !== req.amountMinor ||
        existing.currency !== req.currency
      ) {
        throw new IdempotencyConflictError(req.idempotencyKey);
      }
      return { ...existing };
    }

    // Seeded bug: omits duplicate order check allowing double-charge with a new idempotencyKey.

    const paymentId = `pay_${this.nextPaymentSeq}`;
    this.nextPaymentSeq += 1;

    let status: PaymentStatus;
    try {
      status = this.psp.charge(req.orderId, req.amountMinor, req.currency);
    } catch (err) {
      if (err instanceof PspTimeoutError) {
        status = 'PENDING_RECONCILIATION';
      } else {
        throw err;
      }
    }

    const record: PaymentRecord = {
      paymentId,
      idempotencyKey: req.idempotencyKey,
      orderId: req.orderId,
      amountMinor: req.amountMinor,
      currency: req.currency,
      status,
      pspCalls: 1,
    };
    this.recordsByKey.set(req.idempotencyKey, record);
    this.recordsByOrder.set(req.orderId, record);
    return { ...record };
  }

  reconcileSettlement(settlements: Map<string, 'SUCCEEDED' | 'FAILED'>): number {
    let resolved = 0;
    for (const record of this.recordsByKey.values()) {
      if (record.status === 'PENDING_RECONCILIATION') {
        const settled = settlements.get(record.orderId);
        if (settled) {
          record.status = settled;
          resolved += 1;
        }
      }
    }
    return resolved;
  }
}
