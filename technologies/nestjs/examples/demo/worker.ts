import { Injectable, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { InjectDrizzle } from '@nestjs/drizzle';
import { OnOutboxMessage, type OutboxHandlerContext } from '@nestjs/outbox';
import { sql } from 'drizzle-orm';
import type { BookingMessage } from './bookings.ts';
import { DatabaseModule, roomDays, type Database, type Transaction } from './database.ts';
import { settings } from './settings.ts';

/** Adds up the booked minutes. The inbox and the sum change in one transaction. */
@Injectable()
export class RoomReport {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  @OnOutboxMessage(['booking.created', 'booking.cancelled'], { consumer: 'report' })
  async count(booking: BookingMessage, context: OutboxHandlerContext<Transaction>): Promise<void> {
    const length = (Date.parse(booking.endsAt) - Date.parse(booking.startsAt)) / 60_000;
    const minutes = context.message.topic === 'booking.created' ? length : -length;
    const day = booking.startsAt.slice(0, 10);
    await this.database.transaction(async (tx) => {
      await context.processInTransaction(tx, async () => {
        await tx
          .insert(roomDays)
          .values({ roomId: booking.roomId, day, minutes })
          .onConflictDoUpdate({
            target: [roomDays.roomId, roomDays.day],
            set: { minutes: sql`${roomDays.minutes} + excluded.minutes` },
          });
      });
    });
  }
}

/** The mail service is another system, so a mail can go out twice. The key lets it notice. */
@Injectable()
export class Mailer {
  @OnOutboxMessage(['booking.created', 'booking.cancelled'], { consumer: 'mail' })
  async send(booking: BookingMessage, { message, signal }: OutboxHandlerContext): Promise<void> {
    const answer = await fetch(settings.MAIL_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': message.id },
      body: JSON.stringify({ topic: message.topic, userId: booking.ownerId, booking: booking.id }),
      signal,
    });
    if (!answer.ok) throw new Error(`The mail service answered ${answer.status}.`);
  }
}

@Module({
  imports: [DatabaseModule.forRoot({ delivers: true })],
  providers: [RoomReport, Mailer],
})
class WorkerModule {}

const worker = await NestFactory.createApplicationContext(WorkerModule, {
  logger: ['error', 'warn'],
});
worker.enableShutdownHooks();
