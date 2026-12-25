# Module 05 — Validation and Serialization

TypeScript checks your code, not your clients. At run time, a request body can be anything. This module checks data on its way in, converts it into useful values, and makes sure that nothing secret leaves with a response.

**After this module you can:**

- check bodies, queries and parameters with a schema or with a class;
- convert texts into numbers, dates and booleans without surprises;
- give clients an error message that names every wrong field;
- control which fields a response contains.

**You need:** [Module 02](02-controllers-routing-and-requests.md).

---

## 1. Types are gone at run time

```typescript
@Post('bookings')
create(@Body() booking: CreateBooking) {}
```

Without validation, this method accepts `{ "title": 5, "isAdmin": true }`. The type is a promise that nobody keeps. Three things follow:

- **Check at the border.** Every value from outside passes a check before the first line of your code uses it. Behind the border, the types are true.
- **Copy, do not only check.** Take the declared fields into a new object. Otherwise a client can send `isAdmin` or `price`, and `repository.save({ ...body })` writes it into the database (_mass assignment_).
- **Limit everything.** Each text has a maximum length, each list a maximum number of items, each page a maximum size.

A check walks through the data and the description at the same time:

<!-- algorithm: CHECK-SHAPE lib=../examples/lib/05-check-shape.ts#checkShape -->

```text
CHECK-SHAPE(shape, value, path)
1   if shape is a list and value is a list within the length limit
2       for i = 1 to length(value)
3           // invariant: errors has the path of each wrong place in the items before i
4           copy[i] = CHECK-SHAPE(shape.item, value[i], path + i)
5       return copy
6   if shape is a record and value is a record
7       for each declared field
8           if value has the field or the field is required
9               copy[field] = CHECK-SHAPE(shape[field], value[field], path + field)
10      return copy                        // other fields of value are left out
11  if shape is simple and value fits: return value
12  add path to errors
```

**Optimizations:** The length of a list is checked before its items, so a list with a million entries costs nothing. The walk does not stop at the first error, so the client can repair everything at once. The price: a wrong input is as expensive as a right one, and only the limits keep it small.

Implementation: [TypeScript](../examples/lib/05-check-shape.ts), [Python](../examples/python/lib/check_shape.py) and [Scala](../examples/scala/lib/CheckShape.scala). In TypeScript, a property test compares it with Zod on random shapes and data.

---

## 2. Check with a schema

A schema is an object that describes the data. TypeScript derives the type from it, so you write everything once. Since version 12, Nest works with every library that follows the [Standard Schema](https://standardschema.dev/) convention: Zod, Valibot, ArkType and others.

```typescript
// main.ts
app.useGlobalPipes(new StandardSchemaValidationPipe());
```

```typescript
export const createBooking = z.object({
  title: z.string().trim().min(1).max(100),
  people: z.int().min(1).max(50),
  guests: z.array(z.object({ name: z.string().max(80) })).max(50).optional(),
});
export type CreateBooking = z.infer<typeof createBooking>;

@Post('bookings')
create(@Body({ schema: createBooking }) booking: CreateBooking) {}
```

A wrong body gives the status `400` and a list:

```json
{
  "statusCode": 400,
  "error": "Bad Request",
  "message": ["guests.0.name: Invalid input: expected string, received number"]
}
```

Things to know:

- The pipe checks only parameters **with** a `schema`. If you forget it, nothing complains. Look for `@Body()` without an argument in a review or with a lint rule.
- Unknown fields disappear with `z.object`. `z.strictObject` refuses them.
- Variants come from the schema: `.partial()` for an update, `.pick()`, `.omit()`, `.extend()`.
- Parameters of your own decorators need the option `validateCustomDecorators`.

---

## 3. Check with a class

Many projects describe the data with decorators of `class-validator`:

```typescript
export class CreateBooking {
  @IsString()
  @MaxLength(100)
  title!: string;

  @IsInt()
  @Min(1)
  people!: number;

  @IsOptional()
  @ValidateNested({ each: true })
  @Type(() => Guest) // without this line the guests are not checked
  guests?: Guest[];
}

app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
```

`whitelist` removes unknown fields; `forbidNonWhitelisted` refuses them. `transform` gives you a real object of the class. **Without `whitelist`, unknown fields pass.** `PartialType(CreateBooking)` from `@nestjs/mapped-types` builds the class for updates.

This way has gaps that a schema does not have:

| Code | Problem | Instead |
| --- | --- | --- |
| `@Body() all: CreateBooking[]` | The items are not checked | `new ParseArrayPipe({ items: CreateBooking })` |
| `@ValidateNested()` without `@Type` | The inner object is not checked | Add `@Type(() => Guest)` |
| `@IsOptional()` and `PartialType` | `null` passes too | `@ValidateIf((_, v) => v !== undefined)`; `PartialType(X, { skipNullProperties: false })` |
| `import type { CreateBooking }` | The class is gone, nothing is checked | A normal import |
| An interface as type | Nothing is checked | A class |

**Which one?** For new code, take a schema: one source for type and check, and fewer gaps. If a project has hundreds of classes, stay with them. Both pipes can run side by side.

---

## 4. Convert texts

Parameters and queries are texts. Small pipes convert one value:

```typescript
@Get(':id')
find(@Param('id', ParseIntPipe) id: number) {}
```

There are also `ParseUUIDPipe`, `ParseBoolPipe`, `ParseFloatPipe`, `ParseEnumPipe`, `ParseDatePipe`, `ParseArrayPipe` and `DefaultValuePipe`. They are strict: `12abc` gives a `400`. Two surprises remain. `ParseIntPipe` silently rounds numbers above 2^53, so keep large database IDs as text. `ParseDatePipe` accepts everything that `new Date()` understands, even `5`.

For a whole query, a schema is shorter:

```typescript
const listQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
  all: z.stringbool().default(false),
});
```

**Conversion is where the errors hide:**

| Input | Code | Result |
| --- | --- | --- |
| `all=false` | `z.coerce.boolean()` | `true`, because the text is not empty |
| `all=false` | `z.stringbool()` | `false` |
| `page=` | `z.coerce.number()` | `0` |
| `"isPrivate": "false"` | `ValidationPipe` with `enableImplicitConversion` | `true` |
| `/rooms/abc` | `ValidationPipe` with `transform`, type `number` | `NaN`, no error |

Leave `enableImplicitConversion` off. Use `ParseIntPipe` or a schema even if `transform` is on. A minimum like `.min(1)` catches the empty text.

---

## 5. The check is not the rule

The shape of the data belongs to the border. Business rules do not.

| Question | Where |
| --- | --- |
| Is `people` a whole number from 1 to 50? | Schema |
| Does the end come after the start? | Schema, with `.refine()` |
| Does the room have enough places? | Service, because it needs the database |
| Is the room still free? | Database constraint; between a check and the insert, someone else can book |

Do not send database queries from a validator. The answer can be old a millisecond later, and strangers can use it to make you work.

Useful status codes: `400` for wrong data, `409` for a conflict with the current state. Some teams use `422` for the right shape with a wrong meaning. Choose once and stay with it. With `exceptionFactory`, both pipes let you build your own error body.

---

## 6. Control what leaves

Returning a database row is easy and dangerous. The next column that somebody adds is public at once.

```typescript
@Controller('users')
@UseInterceptors(StandardSchemaSerializerInterceptor)
@SerializeOptions({ schema: z.object({ id: z.int(), name: z.string() }) })
export class UsersController {
  @Get(':id')
  find(@Param('id', ParseIntPipe) id: number) {
    return this.users.find(id); // passwordHash stays here
  }
}
```

The schema is a list of what may go out. A new column stays inside until somebody adds it.

- For a list, give the schema of **one item**. Nest applies it to each.
- For a page like `{ items, total }`, write a schema for the whole object. With the schema of an item, the answer is a `500`.
- A response that does not fit gives a `500` and a log entry. That is right: the mistake is yours, not the client's.

The older way uses classes: `@Exclude()` on a field and the `ClassSerializerInterceptor`. It has a hole. It works only for objects **of this class**. A plain row from the database passes with all fields. Make it safe with `@SerializeOptions({ type: PublicUser, excludeExtraneousValues: true })` and `@Expose()` on each public field.

**What JSON does to your values:**

| Value             | In the response                         |
| ----------------- | --------------------------------------- |
| `Date`            | Text in UTC                             |
| `undefined`       | The field is missing                    |
| `NaN`, `Infinity` | `null`                                  |
| `BigInt`          | Error, status `500`; convert it to text |

---

## 7. Then vs now

| Then | Now |
| --- | --- |
| Schemas only with a self-made pipe or a community package | `StandardSchemaValidationPipe` and the `schema` option, since 12 |
| Response shape only with `class-transformer` | `StandardSchemaSerializerInterceptor`, since 12 |
| Error messages of `ValidationPipe` as a flat list | `errorFormat: 'grouped'` gives them by field, since 12 |

To move from classes to schemas, register both pipes and change one route after the other. Watch two differences: a schema refuses `null` where `@IsOptional()` accepted it, and the error texts change. Tell your clients if they read them.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: Free bookings**

- **Naive assumption / failure mode:** The class for bookings has no field `price`, so the team believes that no client can set it.
- **Mechanism and observable signal:** `ValidationPipe` runs without `whitelist`, the extra field passes, and `save({ ...booking })` writes a price of 0; accounting finds bookings that nobody can explain.
- **Production practice and trade-off:** Use a schema or `whitelist: true`, and name the fields in the insert; `forbidNonWhitelisted` finds typing errors of clients too, but breaks those that send more than they should.

**Case 2: The setting that nobody can turn off**

- **Naive assumption / failure mode:** The search page sends `onlyFree=false`, and the query uses `z.coerce.boolean()`.
- **Mechanism and observable signal:** The text `false` is not empty and becomes `true`; users see too few rooms, and no log shows an error.
- **Production practice and trade-off:** Use `z.stringbool()` and test each flag with the text `false`; it also refuses unknown words like `maybe`, so old links may get a `400`.

## Expert and Niche Boundary Cases

- **Row without a class — Trigger:** a route with `ClassSerializerInterceptor` returns a plain row and not an object of the class. **Observable signal:** `passwordHash` is in the response, although the field has `@Exclude()`. **Blast radius:** all clients of the route. **Decision/containment rule:** use a list of allowed fields and never a list of forbidden ones. Proof: [`../examples/05-validation.test.ts`](../examples/05-validation.test.ts) › `"Exclude protects only objects of the class"`.
- **NaN as an ID — Trigger:** `transform: true` and a parameter of type `number` without a pipe. **Observable signal:** `/rooms/abc` reaches the service, and the database reports an error with status `500`. **Blast radius:** the route. **Decision/containment rule:** each number from a path gets `ParseIntPipe` or a schema. Proof: [`../examples/05-validation.test.ts`](../examples/05-validation.test.ts) › `"transform converts a parameter but does not check it"`.
- **Schema of an item for a page — Trigger:** a route changes from a list to `{ items, total }` and keeps its schema. **Observable signal:** every response is a `500`. **Blast radius:** the route, at once. **Decision/containment rule:** one test for each route that reads the real response. Proof: [`../examples/05-validation.test.ts`](../examples/05-validation.test.ts) › `"a response schema lets only declared fields out"`.
- **Huge list — Trigger:** a client sends a list with a million items to a schema without a maximum. **Observable signal:** the process answers nobody while it checks. **Blast radius:** all requests of the process. **Decision/containment rule:** every list and text has a maximum, and the body has a size limit. Proof: [`../examples/05-check-shape.test.ts`](../examples/05-check-shape.test.ts) › `"a list that is too long is refused without a look at its items"`.

## Continuity

- **Previous module:** [Module 04: Modules and Circular Dependencies](04-modules-and-circular-dependencies.md)
- **Next module:** [Module 06: Guards, Interceptors, Filters and Middleware](06-guards-interceptors-filters-and-middleware.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 5 of the ordered route.
- **Cross-track ownership:** optional reading: [typescript · Module 11](../../../languages/typescript/modules/11-runtime-boundaries-validation.md) compares ways to check data at run time. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. Why is a TypeScript type not enough for a request body?</summary>

Types do not exist at run time. Without a pipe, the method receives whatever the client sent. See [§ 1](#1-types-are-gone-at-run-time).
</details>

<details><summary>2. What is mass assignment, and how do you prevent it?</summary>

A client sends fields that it must not set, and the code writes the whole body into the database. Copy only declared fields: a schema, or `whitelist`. See [§ 1](#1-types-are-gone-at-run-time).
</details>

<details><summary>3. Schema or class? Compare them.</summary>

A schema gives type and check from one source and covers lists and inner objects. Classes fit existing projects, but have gaps, for example lists and `null`. See [§ 3](#3-check-with-a-class).
</details>

<details><summary>4. The query has `active=false`, but your code sees `true`. Why?</summary>

A conversion with the rules of JavaScript: a text that is not empty is `true`. Use `z.stringbool()` or `ParseBoolPipe`. See [§ 4](#4-convert-texts).
</details>

<details><summary>5. Where do you check that a room is still free?</summary>

In the database, with a constraint. A check before the insert can be outdated when the insert runs. See [§ 5](#5-the-check-is-not-the-rule).
</details>

<details><summary>6. How do you make sure that a new database column does not appear in the API?</summary>

A response schema that lists the public fields. See [§ 6](#6-control-what-leaves).
</details>

<details><summary>7. Why does `@Exclude()` sometimes not work?</summary>

It works only for objects of the class. Plain rows pass unchanged. See [§ 6](#6-control-what-leaves).
</details>

<details><summary>8. A response does not match its schema. Which status do you expect, and why?</summary>

`500`. The server made the mistake, and the client cannot repair it. See [§ 6](#6-control-what-leaves).
</details>
