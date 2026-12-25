import type { AddressInfo } from 'node:net';
import type { INestApplication, ModuleMetadata, Type } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NodeAdapter, type NestNodeApplication } from '@nestjs/platform-node';

/** Starts an application without a port and closes it when the test ends. */
export async function startApp(
  t: { after: (cleanup: () => Promise<void>) => void },
  module: Type | ModuleMetadata,
  configure?: (app: NestNodeApplication) => void,
): Promise<NestNodeApplication> {
  const app = await NestFactory.create(module, new NodeAdapter(), {
    logger: false,
    abortOnError: false,
  });
  configure?.(app);
  await app.init();
  t.after(() => app.close());
  return app;
}

/** Opens a free port and returns the address. Needed where a test looks at the connection itself. */
export async function listen(app: INestApplication): Promise<string> {
  await app.listen(0, '127.0.0.1');
  const { port } = app.getHttpServer().address() as AddressInfo;
  return `http://127.0.0.1:${port}`;
}
