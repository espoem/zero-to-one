// Executable domain models for Module 28 (Canonical Designs IV):
// 1. IRCTC multi-segment journey bitmask inventory + RAC/Waitlist promotion
// 2. UPI 4-party interoperable payment switch (idempotency, timeout pending, ReqChkTxn reconciliation)
// 3. Zoom WebRTC topology bandwidth & transcoding cost model (P2P Mesh vs SFU vs MCU vs Cascaded SFU)
// 4. LinkedIn bidirectional k-hop social graph BFS & mutual connections
// 5. Zerodha Kite pre-trade RMS margin reservation & strict order state machine
// 6. Google Search document-partitioned scatter-gather Top-K merge

// ============================================================================
// 1. IRCTC Multi-Segment Seat Inventory (Bitmask) & RAC/WL Promotion
// ============================================================================

export function segmentMask(originIdx: number, destIdx: number, totalStops: number): bigint {
  if (!Number.isInteger(originIdx) || !Number.isInteger(destIdx) || !Number.isInteger(totalStops)) {
    throw new RangeError('Stop indices and totalStops must be integers');
  }
  if (totalStops < 2 || originIdx < 0 || destIdx <= originIdx || destIdx >= totalStops) {
    throw new RangeError(`Invalid journey leg [${originIdx}, ${destIdx}) for ${totalStops} stops`);
  }
  const legCount = BigInt(destIdx - originIdx);
  return ((1n << legCount) - 1n) << BigInt(originIdx);
}

export interface RailBooking {
  readonly pnr: string;
  readonly originIdx: number;
  readonly destIdx: number;
  readonly mask: bigint;
  status: 'CONFIRMED' | 'WAITLIST' | 'CANCELLED';
  seatId: number | null;
}

export class MultiSegmentTrainInventory {
  readonly totalStops: number;
  readonly seatMasks: bigint[];
  readonly bookings = new Map<string, RailBooking>();
  readonly waitlist: RailBooking[] = [];

  constructor(seatCount: number, totalStops: number) {
    if (seatCount <= 0 || totalStops < 2) {
      throw new RangeError('seatCount must be > 0 and totalStops >= 2');
    }
    this.totalStops = totalStops;
    this.seatMasks = Array.from({ length: seatCount }, () => 0n);
  }

  book(pnr: string, originIdx: number, destIdx: number): RailBooking {
    const existing = this.bookings.get(pnr);
    if (existing) {
      if (existing.originIdx !== originIdx || existing.destIdx !== destIdx) {
        throw new Error(`PNR ${pnr} already exists with different itinerary`);
      }
      return existing;
    }

    const mask = segmentMask(originIdx, destIdx, this.totalStops);
    for (let seatId = 0; seatId < this.seatMasks.length; seatId++) {
      if ((this.seatMasks[seatId]! & mask) === 0n) {
        this.seatMasks[seatId] = this.seatMasks[seatId]! | mask;
        const booking: RailBooking = {
          pnr,
          originIdx,
          destIdx,
          mask,
          status: 'CONFIRMED',
          seatId,
        };
        this.bookings.set(pnr, booking);
        return booking;
      }
    }

    const wl: RailBooking = {
      pnr,
      originIdx,
      destIdx,
      mask,
      status: 'WAITLIST',
      seatId: null,
    };
    this.bookings.set(pnr, wl);
    this.waitlist.push(wl);
    return wl;
  }

  cancel(pnr: string): readonly string[] {
    const booking = this.bookings.get(pnr);
    if (!booking || booking.status === 'CANCELLED') {
      return [];
    }

    const promoted: string[] = [];
    if (booking.status === 'WAITLIST') {
      booking.status = 'CANCELLED';
      const idx = this.waitlist.indexOf(booking);
      if (idx >= 0) this.waitlist.splice(idx, 1);
      return promoted;
    }

    const freedSeat = booking.seatId!;
    this.seatMasks[freedSeat] = this.seatMasks[freedSeat]! & ~booking.mask;
    booking.status = 'CANCELLED';
    booking.seatId = null;

    // Promote FIFO waitlist entries whose journey mask now fits on the freed seat
    let i = 0;
    while (i < this.waitlist.length) {
      const candidate = this.waitlist[i]!;
      if ((this.seatMasks[freedSeat]! & candidate.mask) === 0n) {
        this.seatMasks[freedSeat] = this.seatMasks[freedSeat]! | candidate.mask;
        candidate.status = 'CONFIRMED';
        candidate.seatId = freedSeat;
        this.waitlist.splice(i, 1);
        promoted.push(candidate.pnr);
      } else {
        i++;
      }
    }
    return promoted;
  }

  verifyNoOverlaps(): boolean {
    const recomputed = Array.from({ length: this.seatMasks.length }, () => 0n);
    for (const b of this.bookings.values()) {
      if (b.status !== 'CONFIRMED') continue;
      if (b.seatId === null) return false;
      if ((recomputed[b.seatId]! & b.mask) !== 0n) return false;
      recomputed[b.seatId] = recomputed[b.seatId]! | b.mask;
    }
    return recomputed.every((m, idx) => m === this.seatMasks[idx]);
  }
}

// ============================================================================
// 2. UPI 4-Party Interoperable Payment Switch (Idempotency & Reconciliation)
// ============================================================================

export type UpiTxnStatus = 'SUCCESS' | 'FAILED' | 'PENDING_CREDIT' | 'REVERSED';

export interface UpiTxnRecord {
  readonly txnId: string;
  readonly payerVpa: string;
  readonly payeeVpa: string;
  readonly amountMinor: bigint;
  status: UpiTxnStatus;
}

export interface UpiFaultInjection {
  readonly remitterDecline?: boolean;
  readonly beneficiaryTimeout?: boolean;
  readonly beneficiaryActualCreditOnTimeout?: boolean;
}

export class UpiPaymentSwitch {
  readonly balances = new Map<string, bigint>();
  readonly txns = new Map<string, UpiTxnRecord>();
  private readonly beneficiaryLedger = new Map<string, boolean>();

  constructor(initialAccounts: Readonly<Record<string, bigint>>) {
    for (const [vpa, bal] of Object.entries(initialAccounts)) {
      this.balances.set(vpa, bal);
    }
  }

  totalMoney(): bigint {
    let sum = 0n;
    for (const bal of this.balances.values()) sum += bal;
    return sum;
  }

  initiatePay(
    txnId: string,
    payerVpa: string,
    payeeVpa: string,
    amountMinor: bigint,
    fault: UpiFaultInjection = {},
  ): UpiTxnRecord {
    if (amountMinor <= 0n) throw new RangeError('amountMinor must be positive');
    if (payerVpa === payeeVpa) throw new RangeError('payer and payee must differ');
    if (!this.balances.has(payerVpa) || !this.balances.has(payeeVpa)) {
      throw new Error('Unknown VPA');
    }

    const existing = this.txns.get(txnId);
    if (existing) {
      if (
        existing.payerVpa !== payerVpa ||
        existing.payeeVpa !== payeeVpa ||
        existing.amountMinor !== amountMinor
      ) {
        throw new Error(`Idempotency conflict on txnId ${txnId}`);
      }
      return existing;
    }

    const payerBal = this.balances.get(payerVpa)!;
    if (fault.remitterDecline || payerBal < amountMinor) {
      const failed: UpiTxnRecord = { txnId, payerVpa, payeeVpa, amountMinor, status: 'FAILED' };
      this.txns.set(txnId, failed);
      return failed;
    }

    // Step 1: Remitter bank debits payer
    this.balances.set(payerVpa, payerBal - amountMinor);

    // Step 2: Route credit to beneficiary bank
    if (fault.beneficiaryTimeout) {
      if (fault.beneficiaryActualCreditOnTimeout) {
        // Beneficiary applied credit, but ACK was lost in transit
        this.balances.set(payeeVpa, this.balances.get(payeeVpa)! + amountMinor);
        this.beneficiaryLedger.set(txnId, true);
      } else {
        this.beneficiaryLedger.set(txnId, false);
      }
      const pending: UpiTxnRecord = {
        txnId,
        payerVpa,
        payeeVpa,
        amountMinor,
        status: 'PENDING_CREDIT',
      };
      this.txns.set(txnId, pending);
      return pending;
    }

    this.balances.set(payeeVpa, this.balances.get(payeeVpa)! + amountMinor);
    this.beneficiaryLedger.set(txnId, true);
    const ok: UpiTxnRecord = { txnId, payerVpa, payeeVpa, amountMinor, status: 'SUCCESS' };
    this.txns.set(txnId, ok);
    return ok;
  }

  /** NPCI ReqChkTxn reconciliation: resolves PENDING_CREDIT without double-debit or money creation. */
  reconcile(txnId: string): UpiTxnRecord {
    const rec = this.txns.get(txnId);
    if (!rec) throw new Error(`Unknown txnId ${txnId}`);
    if (rec.status !== 'PENDING_CREDIT') return rec;

    const beneficiaryCredited = this.beneficiaryLedger.get(txnId) === true;
    if (beneficiaryCredited) {
      rec.status = 'SUCCESS';
    } else {
      // Auto-reverse debit back to remitter bank
      this.balances.set(rec.payerVpa, this.balances.get(rec.payerVpa)! + rec.amountMinor);
      rec.status = 'REVERSED';
    }
    return rec;
  }
}

// ============================================================================
// 3. Zoom WebRTC Topology Bandwidth & Compute Scaling Model
// ============================================================================

export interface ConferencingCost {
  readonly clientUploadMbps: number;
  readonly clientDownloadMbps: number;
  readonly serverEgressMbps: number;
  readonly serverDecodes: number;
  readonly serverEncodes: number;
}

export function conferencingCost(
  topology: 'mesh' | 'sfu' | 'sfu-simulcast' | 'mcu',
  participants: number,
  streamMbps: number,
  activeSpeakers = 4,
): ConferencingCost {
  if (participants < 2 || streamMbps <= 0) {
    throw new RangeError('participants >= 2 and streamMbps > 0 required');
  }
  const others = participants - 1;
  switch (topology) {
    case 'mesh':
      return {
        clientUploadMbps: others * streamMbps,
        clientDownloadMbps: others * streamMbps,
        serverEgressMbps: 0,
        serverDecodes: 0,
        serverEncodes: 0,
      };
    case 'sfu':
      return {
        clientUploadMbps: streamMbps,
        clientDownloadMbps: others * streamMbps,
        serverEgressMbps: participants * others * streamMbps,
        serverDecodes: 0,
        serverEncodes: 0,
      };
    case 'sfu-simulcast': {
      // Client uploads 3 simulcast layers (~1.4x single HD), downloads active speakers at HD + thumbnails at 0.15x
      const hdReceives = Math.min(others, activeSpeakers);
      const thumbReceives = Math.max(0, others - hdReceives);
      const perClientDown = hdReceives * streamMbps + thumbReceives * (streamMbps * 0.15);
      return {
        clientUploadMbps: streamMbps * 1.4,
        clientDownloadMbps: perClientDown,
        serverEgressMbps: participants * perClientDown,
        serverDecodes: 0,
        serverEncodes: 0,
      };
    }
    case 'mcu':
      return {
        clientUploadMbps: streamMbps,
        clientDownloadMbps: streamMbps,
        serverEgressMbps: participants * streamMbps,
        serverDecodes: participants,
        serverEncodes: participants,
      };
  }
}

// ============================================================================
// 4. LinkedIn Bidirectional k-Hop Social Graph BFS & Mutual Connections
// ============================================================================

export type AdjacencyGraph = ReadonlyMap<string, ReadonlySet<string>>;

export function naiveBfsDegree(
  graph: AdjacencyGraph,
  src: string,
  dst: string,
  maxDepth = 3,
): { readonly degree: number | null; readonly visitedCount: number } {
  if (src === dst) return { degree: 0, visitedCount: 1 };
  const visited = new Set<string>([src]);
  let frontier: string[] = [src];
  for (let depth = 1; depth <= maxDepth; depth++) {
    const next: string[] = [];
    for (const u of frontier) {
      for (const v of graph.get(u) ?? []) {
        if (v === dst) return { degree: depth, visitedCount: visited.size + 1 };
        if (!visited.has(v)) {
          visited.add(v);
          next.push(v);
        }
      }
    }
    if (next.length === 0) break;
    frontier = next;
  }
  return { degree: null, visitedCount: visited.size };
}

export function bidirectionalBfsDegree(
  graph: AdjacencyGraph,
  src: string,
  dst: string,
  maxDepth = 3,
): { readonly degree: number | null; readonly visitedCount: number } {
  if (src === dst) return { degree: 0, visitedCount: 1 };
  let frontA = new Set<string>([src]);
  let frontB = new Set<string>([dst]);
  const distA = new Map<string, number>([[src, 0]]);
  const distB = new Map<string, number>([[dst, 0]]);
  let depthA = 0;
  let depthB = 0;

  while (frontA.size > 0 && frontB.size > 0 && depthA + depthB < maxDepth) {
    // Always expand the smaller frontier
    if (frontA.size <= frontB.size) {
      depthA++;
      const next = new Set<string>();
      for (const u of frontA) {
        for (const v of graph.get(u) ?? []) {
          if (distB.has(v)) {
            const total = depthA + distB.get(v)!;
            if (total <= maxDepth) {
              return { degree: total, visitedCount: distA.size + distB.size };
            }
          }
          if (!distA.has(v)) {
            distA.set(v, depthA);
            next.add(v);
          }
        }
      }
      frontA = next;
    } else {
      depthB++;
      const next = new Set<string>();
      for (const u of frontB) {
        for (const v of graph.get(u) ?? []) {
          if (distA.has(v)) {
            const total = depthB + distA.get(v)!;
            if (total <= maxDepth) {
              return { degree: total, visitedCount: distA.size + distB.size };
            }
          }
          if (!distB.has(v)) {
            distB.set(v, depthB);
            next.add(v);
          }
        }
      }
      frontB = next;
    }
  }
  return { degree: null, visitedCount: distA.size + distB.size };
}

export function mutualConnections(graph: AdjacencyGraph, a: string, b: string): string[] {
  const setA = graph.get(a);
  const setB = graph.get(b);
  if (!setA || !setB) return [];
  const [smaller, larger] = setA.size <= setB.size ? [setA, setB] : [setB, setA];
  const out: string[] = [];
  for (const id of smaller) {
    if (larger.has(id)) out.push(id);
  }
  return out.sort();
}

// ============================================================================
// 5. Zerodha Kite Pre-Trade RMS Margin Reservation & Strict Order State Machine
// ============================================================================

export type BrokerOrderState = 'OPEN' | 'PARTIAL' | 'FILLED' | 'CANCELLED' | 'REJECTED';

export interface BrokerOrder {
  readonly clientOrderId: string;
  readonly symbol: string;
  readonly qty: number;
  readonly limitPriceMinor: bigint;
  readonly reservedMarginMinor: bigint;
  filledQty: number;
  state: BrokerOrderState;
}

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
    this.availableMarginMinor += releaseMargin;
    order.state = 'CANCELLED';
    return order;
  }
}

// ============================================================================
// 6. Google Search Document-Partitioned Scatter-Gather Top-K Merge
// ============================================================================

export interface ScoredDoc {
  readonly docId: string;
  readonly score: number;
}

function compareDocs(a: ScoredDoc, b: ScoredDoc): number {
  if (b.score !== a.score) return b.score - a.score;
  return a.docId < b.docId ? -1 : a.docId > b.docId ? 1 : 0;
}

export function scatterGatherTopK(
  shards: readonly (readonly ScoredDoc[])[],
  k: number,
): readonly ScoredDoc[] {
  if (k <= 0) return [];
  const candidates: ScoredDoc[] = [];
  for (const shard of shards) {
    const localTop = [...shard].sort(compareDocs).slice(0, k);
    candidates.push(...localTop);
  }
  return candidates.sort(compareDocs).slice(0, k);
}

export function centralizedTopK(docs: readonly ScoredDoc[], k: number): readonly ScoredDoc[] {
  if (k <= 0) return [];
  return [...docs].sort(compareDocs).slice(0, k);
}
