import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { BrokenBookings } from './broken-bookings.ts';

@Injectable()
export class BrokenRooms {
  constructor(@Inject(forwardRef(() => BrokenBookings)) readonly bookings: BrokenBookings) {}
}
