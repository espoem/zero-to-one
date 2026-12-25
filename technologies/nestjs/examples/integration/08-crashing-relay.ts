import { Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import {
  BookingsModule,
  CalendarHandler,
  type Booking,
  type Transaction,
} from '../apps/08-bookings.ts';
import { connect } from './postgres.ts';

/** Dies after the effect is committed and before the relay can write it down. */
@Injectable()
class DyingHandler extends CalendarHandler {
  // A decorator belongs to one method. The method that replaces it needs its own.
  @OnOutboxMessage('booking.created', { consumer: 'calendar' })
  override async add(booking: Booking, context: OutboxHandlerContext<Transaction>): Promise<void> {
    await super.add(booking, context);
    process.kill(process.pid, 'SIGKILL');
  }
}

@Module({
  imports: [
    BookingsModule.forRoot({
      connect: () => connect(process.env.TEST_DATABASE!),
      relay: { lease: '1s', publishTimeout: '500ms' },
      calendar: DyingHandler,
    }),
  ],
})
class CrashingRelay {}

await NestFactory.createApplicationContext(CrashingRelay, { logger: ['error'] });
