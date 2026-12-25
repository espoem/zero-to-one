import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  Body,
  ClassSerializerInterceptor,
  Controller,
  Get,
  Param,
  ParseArrayPipe,
  ParseDatePipe,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  SerializeOptions,
  StandardSchemaSerializerInterceptor,
  StandardSchemaValidationPipe,
  UseInterceptors,
  ValidationPipe,
  type INestApplication,
  type ValidationPipeOptions,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PartialType } from '@nestjs/mapped-types';
import { Exclude, Expose, Type } from 'class-transformer';
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { z } from 'zod';
import { startApp } from './support.ts';

type App = Awaited<ReturnType<typeof startApp>>;

const send = async (
  app: App,
  method: 'GET' | 'POST' | 'PATCH',
  url: string,
  payload?: object,
): Promise<{ status: number; body: unknown }> => {
  const response = await app.inject({ method, url, ...(payload && { payload }) });
  return { status: response.statusCode, body: response.json() };
};

const message = (body: unknown): unknown => (body as { message: unknown }).message;

class Guest {
  @IsString()
  name!: string;
}

class CreateBooking {
  @IsString()
  @MaxLength(20)
  title!: string;

  @IsInt()
  @Min(1)
  @Max(9)
  people!: number;

  @IsOptional()
  @IsBoolean()
  isPrivate?: boolean;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => Guest)
  guests?: Guest[];
}

class UpdateBooking extends PartialType(CreateBooking) {}

class WithoutType {
  @ValidateNested()
  guest!: Guest;
}

@Controller()
class ClassesController {
  @Post('bookings')
  create(@Body() booking: CreateBooking): object {
    return { class: booking.constructor.name, ...booking };
  }
  @Patch('bookings')
  update(@Body() booking: UpdateBooking): object {
    return booking;
  }
  @Post('list')
  list(@Body() bookings: CreateBooking[]): object {
    return bookings;
  }
  @Post('checked-list')
  checkedList(@Body(new ParseArrayPipe({ items: CreateBooking })) all: CreateBooking[]): object {
    return all;
  }
  @Post('nested')
  nested(@Body() booking: WithoutType): object {
    return booking;
  }
  @Get('rooms/:id')
  room(@Param('id') id: number): object {
    return { type: typeof id, isNaN: Number.isNaN(id) };
  }
}

const withClasses = (options: ValidationPipeOptions) => (app: INestApplication) =>
  app.useGlobalPipes(new ValidationPipe(options));

const valid = { title: 'Standup', people: 2 };

test('without a pipe the type of the parameter is only a promise', async (t) => {
  const app = await startApp(t, { controllers: [ClassesController] });
  const wrong = { title: 5, isAdmin: true };
  assert.deepEqual(await send(app, 'POST', '/bookings', wrong), {
    status: 201,
    body: { class: 'Object', ...wrong },
  });
});

test('whitelist removes fields that the class does not declare', async (t) => {
  const pipe = withClasses({ whitelist: true, transform: true });
  const app = await startApp(t, { controllers: [ClassesController] }, pipe);
  const { body } = await send(app, 'POST', '/bookings', { ...valid, isAdmin: true });
  assert.deepEqual(body, { class: 'CreateBooking', ...valid });
});

test('the grouped format has one entry for each field', async (t) => {
  const pipe = withClasses({ errorFormat: 'grouped', forbidNonWhitelisted: true, whitelist: true });
  const app = await startApp(t, { controllers: [ClassesController] }, pipe);
  const input = { ...valid, isAdmin: true, guests: [{ name: 1 }] };
  const { status, body } = await send(app, 'POST', '/bookings', input);
  assert.equal(status, 400);
  assert.deepEqual(message(body), {
    isAdmin: ['property isAdmin should not exist'],
    'guests.0.name': ['name must be a string'],
  });
});

test('three places that class validation does not check', async (t) => {
  const pipe = withClasses({ whitelist: true });
  const app = await startApp(t, { controllers: [ClassesController] }, pipe);
  const wrong = [{ title: 5 }];
  assert.equal((await send(app, 'POST', '/list', wrong)).status, 201);
  assert.equal((await send(app, 'POST', '/checked-list', wrong)).status, 400);
  assert.equal((await send(app, 'POST', '/nested', { guest: { name: 5 } })).status, 201);
  assert.deepEqual(await send(app, 'PATCH', '/bookings', { title: null }), {
    status: 200,
    body: { title: null },
  });
});

test('implicit conversion turns the text false into true', async (t) => {
  const input = { ...valid, isPrivate: 'false' };
  const strict = await startApp(
    t,
    { controllers: [ClassesController] },
    withClasses({ transform: true }),
  );
  assert.equal((await send(strict, 'POST', '/bookings', input)).status, 400);
  const transformOptions = { enableImplicitConversion: true };
  const loose = await startApp(
    t,
    { controllers: [ClassesController] },
    withClasses({ transform: true, transformOptions }),
  );
  const { body } = await send(loose, 'POST', '/bookings', input);
  assert.equal((body as CreateBooking).isPrivate, true);
});

test('transform converts a parameter but does not check it', async (t) => {
  const pipe = withClasses({ transform: true });
  const app = await startApp(t, { controllers: [ClassesController] }, pipe);
  const { status, body } = await send(app, 'GET', '/rooms/abc');
  assert.deepEqual({ status, body }, { status: 200, body: { type: 'number', isNaN: true } });
});

test('the small pipes are strict, with two surprises', async (t) => {
  @Controller()
  class PipesController {
    @Get('int/:value')
    int(@Param('value', ParseIntPipe) value: number): object {
      return { value };
    }
    @Get('date/:value')
    date(@Param('value', ParseDatePipe) value: Date): object {
      return { year: value.getFullYear() };
    }
  }
  const app = await startApp(t, { controllers: [PipesController] });
  for (const wrong of ['int/12abc', 'int/1e3', 'date/2026-02-30']) {
    assert.equal((await send(app, 'GET', `/${wrong}`)).status, 400, wrong);
  }
  const large = await send(app, 'GET', '/int/9007199254740993');
  assert.deepEqual(large.body, { value: 9007199254740992 });
  assert.deepEqual((await send(app, 'GET', '/date/5')).body, { year: 2001 });
});

const bookingSchema = z.object({
  title: z.string().max(20),
  people: z.int().min(1).max(9),
  guests: z
    .array(z.object({ name: z.string() }))
    .max(9)
    .optional(),
});
const pageSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  all: z.stringbool().default(false),
});
const carelessSchema = z.object({ page: z.coerce.number(), all: z.coerce.boolean() });

@Controller()
class SchemasController {
  @Post('bookings')
  create(@Body({ schema: bookingSchema }) booking: z.infer<typeof bookingSchema>): object {
    return booking;
  }
  @Patch('bookings')
  update(@Body({ schema: bookingSchema.partial() }) booking: object): object {
    return booking;
  }
  @Get('bookings')
  list(@Query({ schema: pageSchema }) query: z.infer<typeof pageSchema>): object {
    return query;
  }
  @Get('careless')
  careless(@Query({ schema: carelessSchema }) query: z.infer<typeof carelessSchema>): object {
    return query;
  }
}

const withSchemas = (app: INestApplication): INestApplication =>
  app.useGlobalPipes(new StandardSchemaValidationPipe());

test('a schema checks, converts and cleans in one step', async (t) => {
  const app = await startApp(t, { controllers: [SchemasController] }, withSchemas);
  const created = await send(app, 'POST', '/bookings', { ...valid, isAdmin: true });
  assert.deepEqual(created, { status: 201, body: valid });
  const query = await send(app, 'GET', '/bookings?page=2&all=false');
  assert.deepEqual(query.body, { page: 2, all: false });
  assert.deepEqual((await send(app, 'GET', '/bookings')).body, { page: 1, all: false });
  const wrong = await send(app, 'POST', '/bookings', { ...valid, guests: [{ name: 1 }] });
  assert.deepEqual(message(wrong.body), [
    'guests.0.name: Invalid input: expected string, received number',
  ]);
  assert.equal((await send(app, 'PATCH', '/bookings', { title: null })).status, 400);
});

test('coerce follows the rules of JavaScript', async (t) => {
  const app = await startApp(t, { controllers: [SchemasController] }, withSchemas);
  const { body } = await send(app, 'GET', '/careless?page=&all=false');
  assert.deepEqual(body, { page: 0, all: true });
});

const row = { id: 7, name: 'Ada', passwordHash: 'secret' };

test('Exclude protects only objects of the class', async (t) => {
  class User {
    id!: number;
    name!: string;
    @Exclude()
    passwordHash!: string;
  }
  class PublicUser {
    @Expose()
    id!: number;
    @Expose()
    name!: string;
  }
  @Controller()
  class UsersController {
    @Get('instance')
    instance(): object {
      return Object.assign(new User(), row);
    }
    @Get('row')
    row(): object {
      return row;
    }
    @Get('typed')
    @SerializeOptions({ type: PublicUser, excludeExtraneousValues: true })
    typed(): object {
      return row;
    }
  }
  const app = await startApp(t, { controllers: [UsersController] }, (nest) =>
    nest.useGlobalInterceptors(new ClassSerializerInterceptor(nest.get(Reflector))),
  );
  assert.deepEqual((await send(app, 'GET', '/instance')).body, { id: 7, name: 'Ada' });
  assert.deepEqual((await send(app, 'GET', '/row')).body, row);
  assert.deepEqual((await send(app, 'GET', '/typed')).body, { id: 7, name: 'Ada' });
});

test('a response schema lets only declared fields out', async (t) => {
  @Controller()
  @UseInterceptors(StandardSchemaSerializerInterceptor)
  @SerializeOptions({ schema: z.object({ id: z.int(), name: z.string() }) })
  class UsersController {
    @Get('one')
    one(): object {
      return row;
    }
    @Get('many')
    many(): object {
      return [row];
    }
    @Get('page')
    page(): object {
      return { items: [row], total: 1 };
    }
  }
  const app = await startApp(t, { controllers: [UsersController] });
  assert.deepEqual((await send(app, 'GET', '/one')).body, { id: 7, name: 'Ada' });
  assert.deepEqual((await send(app, 'GET', '/many')).body, [{ id: 7, name: 'Ada' }]);
  assert.equal((await send(app, 'GET', '/page')).status, 500);
});

test('JSON cannot carry every value', async (t) => {
  @Controller()
  class ValuesController {
    @Get('some')
    some(): object {
      return { at: new Date(0), missing: undefined, count: Number.NaN };
    }
    @Get('large')
    large(): object {
      return { id: 9007199254740993n };
    }
  }
  const app = await startApp(t, { controllers: [ValuesController] });
  assert.deepEqual((await send(app, 'GET', '/some')).body, {
    at: '1970-01-01T00:00:00.000Z',
    count: null,
  });
  assert.equal((await send(app, 'GET', '/large')).status, 500);
});
