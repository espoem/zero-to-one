import { Inject, Injectable, forwardRef } from '@nestjs/common';
import * as other from './bookings.ts';
import type { CircularBookings } from './bookings.ts';

@Injectable()
export class CircularRooms {
  constructor(
    @Inject(forwardRef(() => other.CircularBookings)) readonly bookings: CircularBookings,
  ) {}
}
