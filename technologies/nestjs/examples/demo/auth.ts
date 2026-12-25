import {
  Body,
  Controller,
  HttpCode,
  Injectable,
  Module,
  Post,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthenticationModule,
  AuthenticationRegistry,
  JwtBearerProvider,
  PasswordHasher,
  Public,
  TokenService,
  type JwtClaims,
} from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { InjectDrizzle } from '@nestjs/drizzle';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { users, type Database } from './database.ts';
import { settings } from './settings.ts';

export type User = Pick<typeof users.$inferSelect, 'id' | 'email' | 'role'>;

@Injectable()
export class UsersRepository {
  constructor(
    @InjectDrizzle() private readonly database: Database,
    private readonly hasher: PasswordHasher,
  ) {}

  async findById(id: number): Promise<User | null> {
    const [user] = await this.database
      .select({ id: users.id, email: users.email, role: users.role })
      .from(users)
      .where(eq(users.id, id));
    return user ?? null;
  }

  /** Takes the same time for an unknown address and for a wrong password. */
  async check(email: string, password: string): Promise<number | undefined> {
    const [user] = await this.database.select().from(users).where(eq(users.email, email));
    const isValid = await this.hasher.verify(password, user?.passwordHash);
    return isValid ? user?.id : undefined;
  }
}

/** The role comes from the database for each request, so a change works at once. */
@Injectable()
export class TokenLogin extends JwtBearerProvider<User> {
  constructor(
    private readonly users: UsersRepository,
    registry: AuthenticationRegistry,
  ) {
    super({ realm: 'bookings' });
    registry.registerProvider(this);
  }
  async validate({ sub }: JwtClaims): Promise<User | null> {
    return sub ? this.users.findById(Number(sub)) : null;
  }
}

const credentials = z.object({ email: z.email(), password: z.string().max(128) });

@Public()
@Controller('auth')
export class AuthController {
  constructor(
    private readonly users: UsersRepository,
    private readonly tokens: TokenService,
  ) {}

  @Post('token')
  @HttpCode(200)
  async token(
    @Body({ schema: credentials }) { email, password }: z.infer<typeof credentials>,
  ): Promise<{ accessToken: string }> {
    const id = await this.users.check(email, password);
    if (id === undefined) throw new UnauthorizedException('Wrong address or password.');
    const { accessToken } = await this.tokens.issue(String(id), { method: 'password' });
    return { accessToken };
  }
}

@Module({
  imports: [
    AuthenticationModule.forRoot({
      // No refresh tokens: they need a table that all processes share.
      refreshToken: false,
      accessToken: {
        key: settings.TOKEN_KEY,
        issuer: 'https://bookings.example.com',
        audience: 'bookings',
        ttl: '15m',
      },
    }),
    AuthorizationModule.forRoot(),
  ],
  controllers: [AuthController],
  providers: [UsersRepository, TokenLogin],
})
export class AuthModule {}
