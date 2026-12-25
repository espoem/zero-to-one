import { Controller, Get, Module, StandardSchemaValidationPipe } from '@nestjs/common';
import { APP_PIPE, NestFactory } from '@nestjs/core';
import { Public } from '@nestjs/authentication';
import { InjectDrizzle } from '@nestjs/drizzle';
import { NodeAdapter } from '@nestjs/platform-node';
import {
  HealthCheck,
  HealthCheckService,
  HealthIndicatorService,
  TerminusModule,
  type HealthCheckResult,
} from '@nestjs/terminus';
import { sql } from 'drizzle-orm';
import { AuthModule } from './auth.ts';
import { BookingsModule } from './bookings.ts';
import { DatabaseModule, type Database } from './database.ts';
import { settings } from './settings.ts';

@Controller('health')
@Public()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly indicator: HealthIndicatorService,
    @InjectDrizzle() private readonly database: Database,
  ) {}

  @Get('live')
  @HealthCheck()
  live(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  /** The same pool as for the requests, so a full pool also counts as "not ready". */
  @Get('ready')
  @HealthCheck()
  ready(): Promise<HealthCheckResult> {
    const ping = async (): Promise<void> => {
      await this.database.execute(sql`SELECT 1 FROM rooms LIMIT 1`);
    };
    return this.health.check([
      () => this.indicator.check('database').attempt(ping).withTimeout('1s'),
    ]);
  }
}

@Module({
  imports: [
    DatabaseModule.forRoot({ delivers: false }),
    AuthModule,
    BookingsModule,
    TerminusModule.forRoot({ gracefulShutdownTimeoutMs: settings.SHUTDOWN_DELAY_MS }),
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_PIPE, useValue: new StandardSchemaValidationPipe() }],
})
class ApiModule {}

const app = await NestFactory.create(ApiModule, new NodeAdapter(), {
  logger: ['error', 'warn'],
});
app.enableShutdownHooks();
await app.listen(settings.PORT);
