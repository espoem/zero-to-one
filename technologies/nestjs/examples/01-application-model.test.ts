import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { Controller, Get, Injectable, type ModuleMetadata } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { AppModule, RoomsController, RoomsService } from './apps/01-rooms.ts';
import { startApp } from './support.ts';

const quiet = { logger: false, abortOnError: false } as const;

test('a request reaches the controller and the service', async (t) => {
  const app = await startApp(t, AppModule);
  const found = await app.inject({ method: 'GET', url: '/rooms/blue' });
  assert.deepEqual([found.statusCode, found.json()], [200, { id: 'blue', seats: 4 }]);

  const missing = await app.inject({ method: 'GET', url: '/rooms/red' });
  assert.deepEqual(missing.json(), {
    message: 'Room red does not exist',
    error: 'Not Found',
    statusCode: 404,
  });
});

test('the compiler stores the types of the constructor for Nest', () => {
  assert.deepEqual(Reflect.getMetadata('design:paramtypes', RoomsController), [RoomsService]);
});

test('an interface in a constructor leaves only Object, and the start fails', async () => {
  interface Clock {
    now(): number;
  }
  @Injectable()
  class Report {
    constructor(readonly clock: Clock) {}
  }
  assert.deepEqual(Reflect.getMetadata('design:paramtypes', Report), [Object]);
  await assert.rejects(
    NestFactory.createApplicationContext({ providers: [Report] }, quiet),
    /can't resolve dependencies of the Report \(\?\)/,
  );
});

test('without stored types the start succeeds and the dependency is undefined', async () => {
  // What a tool leaves behind that removes types but does not write metadata.
  class Report {
    readonly rooms: RoomsService | undefined;
    constructor(rooms?: RoomsService) {
      this.rooms = rooms;
    }
  }
  Injectable()(Report);
  const providers: ModuleMetadata['providers'] = [RoomsService, Report];
  const context = await NestFactory.createApplicationContext({ providers }, quiet);
  assert.equal(context.get(Report).rooms, undefined);
  await context.close();
});

test('an application without a server uses the same classes', async () => {
  const context = await NestFactory.createApplicationContext(AppModule, quiet);
  assert.equal(context.get(RoomsService).all().length, 2);
  assert.equal(context.get(RoomsService), context.get(RoomsService));
  await context.close();
});

test('a small application needs no module class', async (t) => {
  @Controller()
  class Ping {
    @Get('ping')
    ping(): { ok: boolean } {
      return { ok: true };
    }
  }
  const app = await startApp(t, { controllers: [Ping] });
  assert.deepEqual((await app.inject({ method: 'GET', url: '/ping' })).json(), { ok: true });
});

test('a mistake in the modules ends the process with an error code', () => {
  const file = path.join(import.meta.dirname, 'apps/01-broken-main.js');
  const result = spawnSync(process.execPath, [file], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /can't resolve dependencies of the RoomsController \(\?\)/);
});
