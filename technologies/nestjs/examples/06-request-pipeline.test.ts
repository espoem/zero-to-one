import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import {
  BadRequestException,
  Catch,
  ConflictException,
  Controller,
  Get,
  HttpException,
  Injectable,
  Module,
  Query,
  RequestTimeoutException,
  UseFilters,
  UseGuards,
  UseInterceptors,
  UsePipes,
  applyDecorators,
  createParamDecorator,
  type ArgumentsHost,
  type CallHandler,
  type CanActivate,
  type ExceptionFilter,
  type ExecutionContext,
  type MiddlewareConsumer,
  type NestInterceptor,
  type NestModule,
  type PipeTransform,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, BaseExceptionFilter, Reflector } from '@nestjs/core';
import { catchError, map, tap, throwError, timeout } from 'rxjs';
import { startApp } from './support.ts';

type App = Awaited<ReturnType<typeof startApp>>;
type Next = (error?: Error) => void;
interface Incoming {
  headers: Record<string, string | undefined>;
  user?: { name: string; roles: string[] };
}

const get = async (
  app: App,
  url: string,
  headers: Record<string, string> = {},
): Promise<{ status: number; body: string }> => {
  const response = await app.inject({ method: 'GET', url, headers });
  return { status: response.statusCode, body: response.body };
};

/** A filter that answers with a fixed text. */
function answer(text: string, ...types: Array<new (...args: never[]) => Error>): ExceptionFilter {
  @Catch(...types)
  class Fixed implements ExceptionFilter {
    catch(_error: unknown, host: ArgumentsHost): void {
      host.switchToHttp().getResponse().end(text);
    }
  }
  return new Fixed();
}

test('parameter pipes run level by level, the last parameter first', async (t) => {
  const log: string[] = [];
  const pipe = (name: string): PipeTransform => ({
    transform(value: unknown, { data }) {
      log.push(`${name} ${data}`);
      return value;
    },
  });
  @Controller()
  @UsePipes(pipe('controller'))
  class Example {
    @Get()
    @UsePipes(pipe('route'))
    find(@Query('from', pipe('own')) _from: string, @Query('to', pipe('own')) _to: string): void {}
  }
  const app = await startApp(t, { controllers: [Example] }, (nest) =>
    nest.useGlobalPipes(pipe('global')),
  );
  await get(app, '/');
  const levels = ['global', 'controller', 'route', 'own'];
  assert.deepEqual(
    log,
    levels.flatMap((name) => [`${name} to`, `${name} from`]),
  );
});

test('an error in a middleware reaches only global filters', async (t) => {
  @Controller()
  @UseFilters(answer('controller'))
  class Example {
    @Get()
    find(): void {
      throw new Error('handler');
    }
  }
  @Module({ controllers: [Example] })
  class ExampleModule implements NestModule {
    configure(consumer: MiddlewareConsumer): void {
      consumer
        .apply(({ headers }: Incoming, _response: unknown, next: Next) => {
          if (headers['x-broken']) throw new BadRequestException();
          next();
        })
        .forRoutes(Example);
    }
  }
  const app = await startApp(t, { imports: [ExampleModule] }, (nest) =>
    nest.useGlobalFilters(answer('global')),
  );
  assert.equal((await get(app, '/')).body, 'controller');
  assert.equal((await get(app, '/', { 'x-broken': '1' })).body, 'global');
  assert.equal((await get(app, '/missing')).body, 'global');
});

test('the filter that is registered last is asked first', async (t) => {
  const every = answer('every');
  const http = answer('http', HttpException);
  @Controller()
  class Example {
    @Get('right')
    @UseFilters(every, http)
    right(): void {
      throw new ConflictException();
    }
    @Get('wrong')
    @UseFilters(http, every)
    wrong(): void {
      throw new ConflictException();
    }
  }
  const app = await startApp(t, { controllers: [Example] });
  assert.equal((await get(app, '/right')).body, 'http');
  assert.equal((await get(app, '/wrong')).body, 'every');
});

const Roles = Reflector.createDecorator<string[]>();
const Public = Reflector.createDecorator<void, boolean>({ transform: () => true });

@Injectable()
class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}
  canActivate(context: ExecutionContext): boolean {
    const places = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride(Public, places)) return true;
    const needed = this.reflector.getAllAndOverride(Roles, places);
    if (!needed) return false; // a route without a rule is closed
    const { user } = context.switchToHttp().getRequest<Incoming>();
    return needed.some((role) => user?.roles.includes(role));
  }
}

const CurrentUser = createParamDecorator(
  (_: unknown, context: ExecutionContext) =>
    context.switchToHttp().getRequest<Incoming>().user?.name ?? 'nobody',
);

const AdminOnly = (): MethodDecorator => applyDecorators(Roles(['admin']));

test('a guard reads the rules of the route and closes the rest', async (t) => {
  @Controller()
  class Example {
    @Get('open')
    @Public()
    open(@CurrentUser() name: string): string {
      return name;
    }
    @Get('admin')
    @AdminOnly()
    admin(@CurrentUser() name: string): string {
      return name;
    }
    @Get('forgotten')
    forgotten(): string {
      return 'secret';
    }
  }
  const providers = [{ provide: APP_GUARD, useClass: RolesGuard }];
  const app = await startApp(t, { controllers: [Example], providers }, (nest) =>
    nest.use((request: Incoming, _response: unknown, next: Next) => {
      const name = request.headers['x-user'];
      if (name) request.user = { name, roles: name === 'ada' ? ['admin'] : [] };
      next();
    }),
  );
  assert.deepEqual(await get(app, '/open'), { status: 200, body: 'nobody' });
  assert.deepEqual(await get(app, '/admin', { 'x-user': 'ada' }), { status: 200, body: 'ada' });
  assert.equal((await get(app, '/admin', { 'x-user': 'bob' })).status, 403);
  assert.equal((await get(app, '/forgotten', { 'x-user': 'ada' })).status, 403);
});

test('an interceptor does not see refused requests', async (t) => {
  const measured: string[] = [];
  const measure: NestInterceptor = {
    intercept: (context: ExecutionContext, next: CallHandler) =>
      next.handle().pipe(tap(() => measured.push(context.getHandler().name))),
  };
  const refuse: CanActivate = { canActivate: () => false };
  @Controller()
  class Example {
    @Get('good')
    good(): void {}
    @Get('refused')
    @UseGuards(refuse)
    refused(): void {}
  }
  const app = await startApp(t, { controllers: [Example] }, (nest) =>
    nest.useGlobalInterceptors(measure),
  );
  await get(app, '/good');
  assert.equal((await get(app, '/refused')).status, 403);
  assert.deepEqual(measured, ['good']);
});

test('a timeout answers the client but does not stop the work', async (t) => {
  const work = Promise.withResolvers<string>();
  const limit: NestInterceptor = {
    intercept: (_context: ExecutionContext, next: CallHandler) =>
      next.handle().pipe(
        timeout(10),
        catchError(() => throwError(() => new RequestTimeoutException())),
      ),
  };
  @Controller()
  class Example {
    @Get()
    @UseInterceptors(limit)
    async slow(): Promise<void> {
      await sleep(40);
      work.resolve('booking saved');
    }
  }
  const app = await startApp(t, { controllers: [Example] });
  assert.equal((await get(app, '/')).status, 408);
  assert.equal(await work.promise, 'booking saved');
});

test('an interceptor can wrap each answer', async (t) => {
  const wrap: NestInterceptor = {
    intercept: (_context: ExecutionContext, next: CallHandler) =>
      next.handle().pipe(map((data: unknown) => ({ data }))),
  };
  @Controller()
  @UseInterceptors(wrap)
  class Example {
    @Get()
    find(): number[] {
      return [1];
    }
  }
  const app = await startApp(t, { controllers: [Example] });
  assert.equal((await get(app, '/')).body, '{"data":[1]}');
});

class RoomTaken extends Error {}

/** Translates an error of the domain, so that services know nothing about HTTP. */
@Catch(RoomTaken)
class RoomTakenFilter extends BaseExceptionFilter {
  override catch(cause: RoomTaken, host: ArgumentsHost): void {
    const options = { errorCode: 'ROOM_TAKEN', cause };
    super.catch(new ConflictException('The room is taken', options), host);
  }
}

test('a filter translates errors and hides their cause', async (t) => {
  @Controller()
  class Example {
    @Get('known')
    known(): void {
      throw new RoomTaken('duplicate key bookings_pkey');
    }
    @Get('unknown')
    unknown(): void {
      throw new Error('duplicate key bookings_pkey');
    }
  }
  const providers = [{ provide: APP_FILTER, useClass: RoomTakenFilter }];
  const app = await startApp(t, { controllers: [Example], providers });
  assert.deepEqual(JSON.parse((await get(app, '/known')).body), {
    statusCode: 409,
    error: 'Conflict',
    message: 'The room is taken',
    errorCode: 'ROOM_TAKEN',
  });
  assert.deepEqual(JSON.parse((await get(app, '/unknown')).body), {
    statusCode: 500,
    message: 'Internal server error',
  });
});
