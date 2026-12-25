import {
  Body,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Module,
  NotFoundException,
  Param,
  ParseIntPipe,
  Post,
  UnauthorizedException,
  type OnModuleInit,
} from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import {
  AuthenticationModule,
  AuthenticationRegistry,
  CurrentUser,
  JwtBearerProvider,
  PasswordHasher,
  Public,
  SessionCookieProvider,
  SignInService,
  TokenService,
  type JwtClaims,
  type SessionRecord,
} from '@nestjs/authentication';
import { AuthorizationModule, AuthorizationService, Can, Policy } from '@nestjs/authorization';
import { minutes, Throttle, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { z } from 'zod';

export interface User {
  id: string;
  email: string;
  role: 'guest' | 'manager';
}

export interface Booking {
  id: number;
  ownerId: string;
  room: string;
}

/** Stands in for the users table. The hash of the password never leaves this class. */
@Injectable()
export class UsersRepository implements OnModuleInit {
  private readonly users: readonly User[] = [
    { id: 'u-ada', email: 'ada@example.com', role: 'guest' },
    { id: 'u-bob', email: 'bob@example.com', role: 'guest' },
    { id: 'u-eve', email: 'eve@example.com', role: 'manager' },
  ];
  private passwordHash = '';

  constructor(private readonly hasher: PasswordHasher) {}

  async onModuleInit(): Promise<void> {
    this.passwordHash = await this.hasher.hash('correct horse');
  }

  findById(id: string): User | null {
    return this.users.find((user) => user.id === id) ?? null;
  }

  /** Takes the same time for an unknown address and for a wrong password. */
  async check(email: string, password: string): Promise<User | null> {
    const user = this.users.find((candidate) => candidate.email === email);
    const valid = await this.hasher.verify(password, user && this.passwordHash);
    return user && valid ? user : null;
  }
}

/** For browsers. */
@Injectable()
export class SessionLogin extends SessionCookieProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super();
    registry.registerProvider(this);
  }
  validate(session: SessionRecord): User | null {
    return this.users.findById(session.userId);
  }
}

/** For mobile applications and scripts. */
@Injectable()
export class TokenLogin extends JwtBearerProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'bookings' });
    registry.registerProvider(this, { order: 1 });
  }
  validate({ sub }: JwtClaims): User | null {
    return sub ? this.users.findById(sub) : null;
  }
}

const credentials = z.object({ email: z.email(), password: z.string().max(128) });
type Credentials = z.infer<typeof credentials>;

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly users: UsersRepository,
    private readonly signIn: SignInService,
    private readonly tokens: TokenService,
  ) {}

  @Post('session')
  @HttpCode(204)
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  async session(@Body({ schema: credentials }) body: Credentials): Promise<void> {
    const user = await this.check(body);
    await this.signIn.signIn(user.id, { method: 'password' });
  }

  @Post('token')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: minutes(15) } })
  async token(@Body({ schema: credentials }) body: Credentials): Promise<unknown> {
    const user = await this.check(body);
    return this.tokens.issue(user.id, { method: 'password' });
  }

  @Post('refresh')
  @HttpCode(200)
  refresh(@Body('refreshToken') refreshToken: string): Promise<unknown> {
    return this.tokens.refresh(refreshToken);
  }

  private async check({ email, password }: Credentials): Promise<User> {
    const user = await this.users.check(email, password);
    if (!user) throw new UnauthorizedException('Wrong address or password.');
    return user;
  }
}

@Policy()
export class BookingPolicy {
  viewAll(user: User | null): boolean {
    return user?.role === 'manager';
  }
  view(user: User, booking: Booking): boolean {
    return booking.ownerId === user.id || user.role === 'manager';
  }
}

@Injectable()
export class BookingsService {
  private readonly bookings: readonly Booking[] = [
    { id: 1, ownerId: 'u-ada', room: 'Oak' },
    { id: 2, ownerId: 'u-bob', room: 'Elm' },
  ];

  constructor(private readonly authorization: AuthorizationService) {}

  findAll(): readonly Booking[] {
    return this.bookings;
  }

  async findOne(user: User, id: number): Promise<Booking> {
    const booking = this.bookings.find((candidate) => candidate.id === id);
    // The same answer for "does not exist" and "is not yours".
    if (!booking || !(await this.authorization.can(BookingPolicy, 'view', user, booking))) {
      throw new NotFoundException();
    }
    return booking;
  }
}

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookings: BookingsService) {}

  @Get()
  @Can(BookingPolicy, 'viewAll')
  findAll(): readonly Booking[] {
    return this.bookings.findAll();
  }

  @Get(':id')
  @Can.Anyone()
  findOne(@CurrentUser() user: User, @Param('id', ParseIntPipe) id: number): Promise<Booking> {
    return this.bookings.findOne(user, id);
  }

  /** Nobody has written a rule for this route, so nobody may call it. */
  @Get(':id/invoice')
  invoice(): string {
    return 'secret';
  }
}

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: minutes(1), limit: 100 }]),
    // First who it is, then what they may do. The order of the imports is the order of the guards.
    AuthenticationModule.forRoot({
      password: { logN: 10 }, // only for fast tests; leave it out
      session: { absoluteTtl: '14d', idleTtl: '3d' },
      accessToken: {
        key: 'only-for-this-example-0123456789abcdef',
        issuer: 'https://bookings.example.com',
        audience: 'bookings',
        ttl: '15m',
      },
    }),
    AuthorizationModule.forRoot(),
  ],
  controllers: [AuthController, BookingsController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    UsersRepository,
    SessionLogin,
    TokenLogin,
    BookingsService,
    BookingPolicy,
  ],
})
export class SecureBookingsModule {}
