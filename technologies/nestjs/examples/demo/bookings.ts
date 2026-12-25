import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  createParamDecorator,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  UnprocessableEntityException,
  type ExecutionContext,
} from '@nestjs/common';
import { CurrentUser, Public } from '@nestjs/authentication';
import { AuthorizationService, Can, Policy } from '@nestjs/authorization';
import { InjectDrizzle } from '@nestjs/drizzle';
import { Outbox } from '@nestjs/outbox';
import { and, asc, DrizzleQueryError, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { User } from './auth.ts';
import { bookings, roomDays, rooms, type Database, type Transaction } from './database.ts';

export type Booking = typeof bookings.$inferSelect;

/** What the worker gets. Dates are texts, because a message is JSON. */
export interface BookingMessage {
  id: number;
  roomId: number;
  ownerId: number;
  startsAt: string;
  endsAt: string;
}

// PostgreSQL refuses larger numbers and the year 0 with an error, and the client would get a 500.
const idInput = z
  .string()
  .regex(/^\d{1,10}$/)
  .transform(Number)
  .pipe(z.int32());
const timeInput = z.iso
  .datetime({ offset: true })
  .transform((text) => new Date(text))
  .pipe(z.date().min(new Date(0)));
const dayInput = z.iso.date().refine((day) => day >= '1970');

const newBooking = z
  .object({
    roomId: z.int32(),
    startsAt: timeInput,
    endsAt: timeInput,
  })
  .refine(
    ({ startsAt, endsAt }) => {
      const hours = (endsAt.getTime() - startsAt.getTime()) / 3_600_000;
      return hours > 0 && hours <= 8;
    },
    { path: ['endsAt'], message: 'A booking ends after its start and takes at most eight hours.' },
  );
type NewBooking = z.infer<typeof newBooking>;

/** The client creates one key for each booking and sends it again with each attempt. */
const RequestKey = createParamDecorator((_: unknown, context: ExecutionContext): string => {
  const key: unknown = context.switchToHttp().getRequest().headers['idempotency-key'];
  if (typeof key === 'string' && key.length >= 8 && key.length <= 100) return key;
  throw new BadRequestException('Send an Idempotency-Key with 8 to 100 characters.');
});

function isOverlap(error: unknown): boolean {
  const cause = error instanceof DrizzleQueryError ? error.cause : undefined;
  return cause !== undefined && 'code' in cause && cause.code === '23P01';
}

@Policy()
export class BookingPolicy {
  cancel(user: User, booking: Booking): boolean {
    return booking.ownerId === user.id || user.role === 'manager';
  }
  report(user: User | null): boolean {
    return user?.role === 'manager';
  }
}

@Injectable()
export class BookingsService {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly outbox: Outbox<Transaction>,
    private readonly authorization: AuthorizationService,
  ) {}

  /** The same key gives the same booking, however often the request comes. */
  async create(owner: User, requestKey: string, input: NewBooking): Promise<Booking> {
    try {
      return await this.database.transaction(async (tx) => {
        await this.lockRoom(tx, input.roomId);
        const [row] = await tx
          .insert(bookings)
          .values({ ...input, ownerId: owner.id, requestKey })
          .onConflictDoNothing({ target: [bookings.ownerId, bookings.requestKey] })
          .returning();
        if (!row) return await this.findEarlier(tx, owner.id, requestKey, input);
        await this.announce(tx, 'booking.created', row);
        return row;
      });
    } catch (error) {
      if (isOverlap(error)) throw new ConflictException('The room is taken at this time.');
      throw error;
    }
  }

  /**
   * Bookings of one room take turns. The constraint alone also keeps the data right, but two
   * inserts at the same moment can wait for each other. PostgreSQL then stops one of them with a
   * deadlock error.
   */
  private async lockRoom(tx: Transaction, id: number): Promise<void> {
    const [room] = await tx.select().from(rooms).where(eq(rooms.id, id)).for('no key update');
    if (!room) throw new UnprocessableEntityException('Unknown room.');
  }

  private async findEarlier(
    tx: Transaction,
    ownerId: number,
    requestKey: string,
    { roomId, startsAt, endsAt }: NewBooking,
  ): Promise<Booking> {
    const [earlier] = await tx
      .select()
      .from(bookings)
      .where(and(eq(bookings.ownerId, ownerId), eq(bookings.requestKey, requestKey)));
    const isSame =
      earlier?.roomId === roomId &&
      earlier.startsAt.getTime() === startsAt.getTime() &&
      earlier.endsAt.getTime() === endsAt.getTime();
    if (!isSame) throw new UnprocessableEntityException('This key belongs to another request.');
    return earlier;
  }

  async cancel(user: User, id: number): Promise<void> {
    const [booking] = await this.database.select().from(bookings).where(eq(bookings.id, id));
    // The same answer for "does not exist" and "is not yours".
    if (!booking || !(await this.authorization.can(BookingPolicy, 'cancel', user, booking))) {
      throw new NotFoundException();
    }
    await this.database.transaction(async (tx) => {
      const [row] = await tx
        .update(bookings)
        .set({ cancelledAt: sql`now()` })
        .where(and(eq(bookings.id, id), isNull(bookings.cancelledAt)))
        .returning();
      if (row) await this.announce(tx, 'booking.cancelled', row);
    });
  }

  /** The key keeps the messages of one booking in order. */
  private async announce(tx: Transaction, topic: string, booking: Booking): Promise<void> {
    const { id, roomId, ownerId, startsAt, endsAt } = booking;
    const payload = { id, roomId, ownerId, startsAt, endsAt };
    await this.outbox.add(tx, { topic, key: `booking-${id}`, payload });
  }

  findMine(owner: User): Promise<Booking[]> {
    return this.database
      .select()
      .from(bookings)
      .where(and(eq(bookings.ownerId, owner.id), isNull(bookings.cancelledAt)))
      .orderBy(asc(bookings.startsAt))
      .limit(100);
  }
}

@Controller('bookings')
@Can.Anyone()
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Post()
  create(
    @CurrentUser() user: User,
    @RequestKey() key: string,
    @Body({ schema: newBooking }) body: NewBooking,
  ): Promise<Booking> {
    return this.bookings.create(user, key, body);
  }

  @Get()
  findMine(@CurrentUser() user: User): Promise<Booking[]> {
    return this.bookings.findMine(user);
  }

  @Delete(':id')
  @HttpCode(204)
  cancel(@CurrentUser() user: User, @Param('id', { schema: idInput }) id: number): Promise<void> {
    return this.bookings.cancel(user, id);
  }
}

@Controller('rooms')
export class RoomsController {
  constructor(@InjectDrizzle() private readonly database: Database) {}

  @Get()
  @Public()
  findAll() {
    return this.database.select().from(rooms).orderBy(asc(rooms.name));
  }

  /** Everybody sees when a room is taken, and nobody sees by whom. */
  @Get(':id/times')
  @Public()
  times(
    @Param('id', { schema: idInput }) id: number,
    @Query('day', { schema: dayInput }) day: string,
  ) {
    const inDay = sql`tstzrange(${bookings.startsAt}, ${bookings.endsAt})
      && tstzrange(${day}::timestamp AT TIME ZONE 'UTC', (${day}::timestamp + interval '1 day') AT TIME ZONE 'UTC')`;
    return this.database
      .select({ startsAt: bookings.startsAt, endsAt: bookings.endsAt })
      .from(bookings)
      .where(and(eq(bookings.roomId, id), isNull(bookings.cancelledAt), inDay))
      .orderBy(asc(bookings.startsAt));
  }

  @Get('report')
  @Can(BookingPolicy, 'report')
  report() {
    return this.database
      .select()
      .from(roomDays)
      .orderBy(asc(roomDays.day), asc(roomDays.roomId))
      .limit(1_000);
  }
}

@Module({
  controllers: [BookingsController, RoomsController],
  providers: [BookingsService, BookingPolicy],
})
export class BookingsModule {}
