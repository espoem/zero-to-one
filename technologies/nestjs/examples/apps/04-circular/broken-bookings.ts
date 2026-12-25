import { Inject, Injectable, forwardRef } from '@nestjs/common';
import { BrokenRooms } from './broken-rooms.ts';

// The compiler writes the type of the parameter into the file as a value: BrokenRooms.
// This line runs while broken-rooms.ts still waits, so the class does not exist yet.
@Injectable()
export class BrokenBookings {
  constructor(@Inject(forwardRef(() => BrokenRooms)) readonly rooms: BrokenRooms) {}
}
