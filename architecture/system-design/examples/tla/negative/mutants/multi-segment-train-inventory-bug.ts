// Faithful copy of MultiSegmentTrainInventory from architecture/system-design/examples/lib/case-studies-iv-models.ts
// with one seeded bug: book() treats any seat as free because (mask & used) >= 0n is always true.
import { segmentMask, type RailBooking } from '../../../lib/case-studies-iv-models.ts';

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
      if ((this.seatMasks[seatId]! & mask) >= 0n) {
        // Seeded bug: bitwise AND is always non-negative, so overlap check always passes.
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
