import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Catch,
  Controller,
  Get,
  UseFilters,
  UseGuards,
  UseInterceptors,
  type ArgumentsHost,
  type CallHandler,
  type CanActivate,
  type ExceptionFilter,
  type NestInterceptor,
} from '@nestjs/common';
import fc from 'fast-check';
import { tap } from 'rxjs';
import { Forbidden, runPipeline } from './lib/06-pipeline.ts';
import { startApp } from './support.ts';

/** `true` lets the request pass, `false` stops it with an error. */
const level = fc.record({
  guards: fc.array(fc.boolean(), { maxLength: 2 }),
  interceptors: fc.array(fc.boolean(), { maxLength: 2 }),
  hasFilter: fc.boolean(),
});
const plans = fc.record({
  levels: fc.tuple(level, level, level),
  handler: fc.boolean(),
});
type Plan = typeof plans extends fc.Arbitrary<infer P> ? P : never;
const NAMES = ['global', 'controller', 'route'];

/** The names of all steps, in the order in which our function runs them. */
async function own({ levels, handler }: Plan): Promise<string[]> {
  const log: string[] = [];
  const each = <T, R>(
    pick: (l: Plan['levels'][number]) => T[],
    make: (t: T, n: string) => R,
  ): R[] => levels.flatMap((l, i) => pick(l).map((item, k) => make(item, `${NAMES[i]}${k}`)));
  const run = runPipeline<null, void>(
    {
      guards: each(
        (l) => l.guards,
        (passes, name) => () => {
          log.push(`guard ${name}`);
          return passes;
        },
      ),
      interceptors: each(
        (l) => l.interceptors,
        (passes, name) => async (_context, next) => {
          log.push(`in ${name}`);
          if (!passes) throw new Error(name);
          await next();
          log.push(`out ${name}`);
        },
      ),
      handler: async () => {
        log.push('handler');
        if (!handler) throw new Error('handler');
      },
      filters: each(
        (l) => (l.hasFilter ? [true] : []),
        (_, name) => ({ fits: () => true, answer: () => void log.push(`filter ${name}`) }),
      ).reverse(),
    },
    null,
  );
  await run.catch(() => log.push('no filter'));
  return log;
}

test('Nest runs the same steps in the same order', async () => {
  const property = fc.asyncProperty(plans, async (plan) => {
    const log: string[] = [];
    const parts = (i: 0 | 1 | 2) => ({
      guards: plan.levels[i].guards.map((passes, k): CanActivate => ({
        canActivate() {
          log.push(`guard ${NAMES[i]}${k}`);
          return passes;
        },
      })),
      interceptors: plan.levels[i].interceptors.map((passes, k): NestInterceptor => ({
        intercept(_context, next: CallHandler) {
          log.push(`in ${NAMES[i]}${k}`);
          if (!passes) throw new Error(`${k}`);
          return next.handle().pipe(tap(() => log.push(`out ${NAMES[i]}${k}`)));
        },
      })),
      filters: (plan.levels[i].hasFilter ? [0] : []).map((k): ExceptionFilter => {
        @Catch()
        class Filter implements ExceptionFilter {
          catch(_error: unknown, host: ArgumentsHost): void {
            log.push(`filter ${NAMES[i]}${k}`);
            host.switchToHttp().getResponse().end();
          }
        }
        return new Filter();
      }),
    });
    const [everywhere, controller, route] = [parts(0), parts(1), parts(2)];

    @Controller()
    @UseGuards(...controller.guards)
    @UseInterceptors(...controller.interceptors)
    @UseFilters(...controller.filters)
    class Example {
      @Get()
      @UseGuards(...route.guards)
      @UseInterceptors(...route.interceptors)
      @UseFilters(...route.filters)
      handle(): void {
        log.push('handler');
        if (!plan.handler) throw new Error('handler');
      }
    }
    let close = async (): Promise<void> => {};
    const scope = { after: (cleanup: typeof close) => (close = cleanup) };
    const app = await startApp(scope, { controllers: [Example] }, (nest) =>
      nest
        .useGlobalGuards(...everywhere.guards)
        .useGlobalInterceptors(...everywhere.interceptors)
        .useGlobalFilters(...everywhere.filters),
    );
    await app.inject({ method: 'GET', url: '/' });
    await close();
    const expected = await own(plan);
    assert.deepEqual(
      log,
      expected.filter((step) => step !== 'no filter'),
    );
  });
  await fc.assert(property, { numRuns: 60 });
});

test('a refused request reaches no interceptor', async () => {
  const seen: unknown[] = [];
  const result = await runPipeline(
    {
      guards: [() => false],
      interceptors: [
        async (_context, next) => {
          seen.push('interceptor');
          return next();
        },
      ],
      handler: async () => 'secret',
      filters: [{ fits: (error) => error instanceof Forbidden, answer: () => 'refused' }],
    },
    null,
  );
  assert.deepEqual([result, seen], ['refused', []]);
});

test('an interceptor can answer without the handler', async () => {
  const handler = (): Promise<string> => assert.fail('the handler must not run');
  const fromCache = async (): Promise<string> => 'cached';
  const pipeline = { guards: [], interceptors: [fromCache], handler, filters: [] };
  assert.equal(await runPipeline(pipeline, null), 'cached');
});
