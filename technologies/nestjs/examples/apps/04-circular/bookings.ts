import { Inject, Injectable, forwardRef } from '@nestjs/common';
import * as other from './rooms.ts';
import type { CircularRooms } from './rooms.ts';

@Injectable()
export class CircularBookings {
  constructor(@Inject(forwardRef(() => other.CircularRooms)) readonly rooms: CircularRooms) {}
}
