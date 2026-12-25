import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Controller, Get, Param } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ExpressAdapter } from '@nestjs/platform-express';
import { NodeAdapter } from '@nestjs/platform-node';
import { listen } from './support.ts';

const quiet = { logger: false, abortOnError: false } as const;

@Controller('rooms')
class Rooms {
  @Get(':id')
  one(@Param('id') id: string): string {
    return `room ${id}`;
  }

  @Get('free')
  free(): string {
    return 'free rooms';
  }
}

const rooms = { controllers: [Rooms] };

test('Express takes the first route that fits, the Node adapter the most specific one', async (t) => {
  const node = await NestFactory.create(rooms, new NodeAdapter(), quiet);
  const express = await NestFactory.create(rooms, new ExpressAdapter(), quiet);
  t.after(() => Promise.all([node.close(), express.close()]));
  const [onNode, onExpress] = [await listen(node), await listen(express)];

  assert.equal(await (await fetch(`${onNode}/rooms/free`)).text(), 'free rooms');
  assert.equal(await (await fetch(`${onExpress}/rooms/free`)).text(), 'room free');
});

test('the adapters differ in case, type of a text, ETag and long parameters', async (t) => {
  const node = await NestFactory.create(rooms, new NodeAdapter(), quiet);
  const express = await NestFactory.create(rooms, new ExpressAdapter(), quiet);
  t.after(() => Promise.all([node.close(), express.close()]));
  const [onNode, onExpress] = [await listen(node), await listen(express)];

  const status = async (url: string): Promise<number> => (await fetch(url)).status;
  assert.deepEqual(
    [await status(`${onNode}/ROOMS/a`), await status(`${onExpress}/ROOMS/a`)],
    [404, 200],
  );
  const long = `/rooms/${'x'.repeat(101)}`;
  assert.deepEqual([await status(onNode + long), await status(onExpress + long)], [414, 200]);

  const [a, b] = [await fetch(`${onNode}/rooms/a`), await fetch(`${onExpress}/rooms/a`)];
  assert.equal(a.headers.get('content-type'), 'text/plain; charset=utf-8');
  assert.equal(b.headers.get('content-type'), 'text/html; charset=utf-8');
  assert.deepEqual([a.headers.has('etag'), b.headers.has('etag')], [false, true]);
});

test('Nest can report a hidden route at the start, or sort the routes', async (t) => {
  const strict = await NestFactory.create(rooms, new ExpressAdapter(), {
    ...quiet,
    routeConflictPolicy: { duplicate: 'error', shadow: 'error' },
  });
  await assert.rejects(strict.init(), /GET \/rooms\/free .* is shadowed by GET \/rooms\/:id/);
  await strict.close();

  const sorted = await NestFactory.create(rooms, new ExpressAdapter(), {
    ...quiet,
    routeResolutionStrategy: 'specificity',
  });
  t.after(() => sorted.close());
  assert.equal(await (await fetch(`${await listen(sorted)}/rooms/free`)).text(), 'free rooms');
});
