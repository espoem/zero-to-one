# Module 01 — Application Model and Build

NestJS is a framework for server programs in TypeScript. It gives a program a fixed structure, creates its objects and connects them. This module shows a complete small application, what happens when it starts, and how TypeScript 7.1 turns it into something Node.js can run.

**After this module you can:**

- name the parts of a Nest application and say what each one is for;
- start an application with and without an HTTP server;
- explain how Nest knows what a constructor needs;
- build a project with TypeScript 7.1;
- recognise the errors that come from a wrong build.

**You need:** TypeScript classes, `async`/`await`, and a terminal. You do not need another web framework.

---

## 1. The parts

A program for room bookings has to receive requests, apply rules and store data. Nest gives each job its own kind of class:

| Part       | Job                                                  | Marked with     |
| ---------- | ---------------------------------------------------- | --------------- |
| Controller | Receives a request and returns an answer             | `@Controller()` |
| Provider   | Does the work: rules, data, mail                     | `@Injectable()` |
| Module     | Says which controllers and providers belong together | `@Module()`     |

The words with `@` are **decorators**. A decorator is a function that runs when the class is defined. It attaches a note to the class, and Nest reads these notes at the start.

```mermaid
flowchart LR
    C["Client"] -->|"GET /rooms/blue"| H["HTTP adapter"]
    H --> R["RoomsController"]
    R --> P["RoomsService"]
    subgraph M["RoomsModule"]
        R
        P
    end
```

You never write `new RoomsController(...)`. You say what a class needs, and Nest creates the objects and passes them in. This is called **dependency injection**. The part of Nest that does it is the **container**.

---

## 2. A complete application

```typescript
@Injectable()
export class RoomsService {
  private readonly rooms = [{ id: 'blue', seats: 4 }];

  one(id: string) {
    const room = this.rooms.find((candidate) => candidate.id === id);
    if (!room) throw new NotFoundException(`Room ${id} does not exist`);
    return room;
  }
}

@Controller('rooms')
export class RoomsController {
  constructor(private readonly rooms: RoomsService) {}

  @Get(':id')
  one(@Param('id') id: string) {
    return this.rooms.one(id);
  }
}

@Module({ controllers: [RoomsController], providers: [RoomsService] })
export class RoomsModule {}

@Module({ imports: [RoomsModule] })
export class AppModule {}
```

And the file that starts it:

```typescript
const app = await NestFactory.create(AppModule, new NodeAdapter());
app.enableShutdownHooks();
await app.listen(process.env.PORT ?? 3000);
```

The returned object becomes JSON. The `NotFoundException` becomes an answer with status 404. The complete files are [01-rooms.ts](../examples/apps/01-rooms.ts) and [01-main.ts](../examples/apps/01-main.ts). Run them with:

```bash
npm ci
npm run build
node dist/apps/01-main.js &   # stop it later with: kill %1
sleep 2
curl http://localhost:3000/rooms/blue
```

`AppModule` is the **root module**. Nest starts there and follows `imports` to find everything else. A class that no module lists does not exist for Nest.

**The adapter.** Nest does not speak HTTP itself. An adapter connects it to a server:

| Adapter | Built on | Use it when |
| --- | --- | --- |
| `NodeAdapter` | The `node:http` module | You start a new project; recommended since 12.3 |
| `ExpressAdapter` | Express | You need an Express function that `NodeAdapter` does not have |
| `FastifyAdapter` | Fastify | You want plugins for Fastify |

Without the second argument Nest still uses Express. This changes in version 13. The examples of this track always pass `NodeAdapter`, also in tests. [Module 02](02-controllers-routing-and-requests.md) shows where the adapters behave differently.

---

## 3. What happens at the start

```mermaid
flowchart TD
    A["Load the files: decorators attach their notes"] --> B["Scan: follow imports from the root module"]
    B --> C["Create the objects, dependencies first"]
    C --> D["Register the routes and call the init hooks"]
    D --> E["Listen on the port"]
```

`NestFactory.create()` does the scan and creates the objects. `app.init()` registers the routes and calls the hooks. `app.listen()` calls `init()` if you have not done it, and opens the port. So a test can call `init()` and send requests without a port.

Creating the objects is the interesting step. A controller needs a service, the service needs a database client, and so on. Each object must exist before the first one that needs it:

<!-- algorithm: CREATE-ALL lib=../examples/lib/01-creation-order.ts#creationOrder -->

```text
CREATE-ALL(needs)
1   created = empty list
2   path = empty list                          // the classes that we are inside of
3   for each class in needs
4       // invariant: everything that a class in created needs stands before it
5       CREATE(class)
6   return created

CREATE(class)
1   if class is in created, return
2   if class is in path, fail with "circular"
3   if class is not in needs, fail with "unknown"
4   append class to path
5   for each needed in needs[class]
6       CREATE(needed)
7   remove class from path
8   append class to created
```

**Optimizations:** The list `created` makes sure that each class is handled once, so the time grows with the number of dependencies and not with the number of ways through them. The price is that all users of a class share one object. For a service without state this is what you want; [Module 03](03-providers-and-scopes.md) shows the other choices.

Implementation: [TypeScript](../examples/lib/01-creation-order.ts), [Python](../examples/python/lib/creation_order.py) and [Scala](../examples/scala/lib/CreationOrder.scala). The two failures are also the two most common errors of a Nest start: `UnknownDependenciesException` and `CircularDependencyException`. Nest itself creates independent objects at the same time, so do not rely on an order between classes that do not need each other.

---

## 4. How Nest knows what a constructor needs

JavaScript has no types at run time. Yet Nest reads `constructor(private readonly rooms: RoomsService)` and passes the right object. The compiler makes this possible. With two options it writes the types of the constructor into the output:

```json
{
  "experimentalDecorators": true,
  "emitDecoratorMetadata": true
}
```

The compiled file then contains a line like this:

```javascript
__metadata('design:paramtypes', [RoomsService]);
```

Nest looks up this list and uses each class as the key for its container. Three things follow from it.

**An interface does not work.** It exists only in TypeScript. The compiler writes `Object` in its place, and the start fails:

```text
Nest can't resolve dependencies of the Report (?).
```

Use a class as the type, or give the provider a name and ask for it with `@Inject('CLOCK')` ([Module 03](03-providers-and-scopes.md)).

**`import type` does not work either.** It removes the class from the output. The compiler writes `Function`. Import classes that you inject with a normal `import`.

**Tools that translate decorators but do not write this list are not enough.** `esbuild` and `tsx` are examples. This error is worse, because the start succeeds: a class without a list looks like a class that needs nothing. The dependency is `undefined`, and the first request fails with `Cannot read properties of undefined`.

---

## 5. Build with TypeScript 7.1

Node.js can run many `.ts` files directly by removing the types. This does not work for Nest: decorators and `constructor(private readonly …)` are not JavaScript, so Node.js stops with a syntax error. Nest programs need a compile step.

```json
{
  "compilerOptions": {
    "target": "es2024",
    "module": "nodenext",
    "strict": true,
    "experimentalDecorators": true,
    "emitDecoratorMetadata": true,
    "rewriteRelativeImportExtensions": true,
    "verbatimModuleSyntax": true,
    "rootDir": "src",
    "outDir": "dist"
  }
}
```

| Option | Why |
| --- | --- |
| `module: nodenext` | Follows the rules of Node.js; together with `"type": "module"` in `package.json` it writes ES modules |
| `rewriteRelativeImportExtensions` | You import `./rooms.ts`, and the output says `./rooms.js` |
| `verbatimModuleSyntax` | An import stays unless you write `import type`, so you see what remains |

Most Nest projects write `./rooms.js` in the source instead, because the output has this name. Both styles work. Choose one for a project.

**The Nest command line tool** creates projects and files:

```bash
npx @nestjs/cli new bookings --package-manager npm --no-observe
cd bookings
npx nest generate module rooms
npx nest start --watch
```

`nest new` creates ES modules with Vitest, or CommonJS with Jest if you ask for it (`--type cjs`). Without `--no-observe` it also adds the monitoring package of the Nest team. It sends nothing until you link it.

**TypeScript 7.1 and `nest build`.** The tool uses the programming interface of the TypeScript compiler. TypeScript 7 is a new program with another interface, and the support in the tool is not released (checked on 2026-12-24). You have two choices:

- keep TypeScript 6 in projects that use `nest build` and `nest start`;
- call `tsc` yourself, as this track does: `tsc -p tsconfig.json && node dist/main.js`.

The compiled code is the same. You lose the watch mode of the tool and its plugins, which read your types and add descriptions for OpenAPI and GraphQL ([Module 12](12-openapi-websockets-and-graphql.md)).

**Faster compilers.** `nest start -b swc` uses SWC, which does not check types. Run `tsc --noEmit` next to it. If you use another tool, check that it writes `design:paramtypes`; esbuild does not.

**Clean the output.** `tsc` does not delete old files from `dist`. A test or a migration that you renamed stays there and still runs. Delete `dist` before each build.

---

## 6. ES modules

Since version 12 all Nest packages are ES modules. Your own program can be either:

| Your program | What to know |
| --- | --- |
| ES modules | File extensions in relative imports, `import.meta.dirname` in place of `__dirname`, `await` at the top level |
| CommonJS | Works, because Node.js can load ES modules with `require()` since 20.19 and 22.12 |

You do not have to change an old CommonJS program to use Nest 12. Two places need care: AWS Lambda turns off `require()` for ES modules in its Node.js 20, 22 and 24 environments, and Jest can load the packages only with Node.js 24.9 or later.

---

## 7. Programs without a server

A script that imports data or a worker for a queue needs the same services, but no port:

```typescript
const context = await NestFactory.createApplicationContext(AppModule);
await context.get(RoomsService).importFrom('rooms.csv');
await context.close();
```

Call `close()`. Open database connections keep the process alive, and the hooks for the shutdown run only there.

A very small program can skip the module class. `create` also accepts the content of a module:

```typescript
const app = await NestFactory.create({ controllers: [PingController] }, new NodeAdapter());
```

**Errors at the start.** By default Nest writes the error to the log and ends the process with code 1. This is right for a server: the platform sees the failure and keeps the old version. In a test you want the exception instead, so pass `abortOnError: false`.

---

## 8. When to use Nest

Nest fits when several people work on one server for years. Everybody finds the same structure, and tests can replace any part. The price is more files, decorators that hide some of the work, and a start that takes longer than that of a small program.

Take a smaller tool when the program has two or three routes, when each millisecond of the start counts, or when the team does not want classes.

---

## 9. Then vs now

| Then | Now |
| --- | --- |
| CommonJS packages up to version 11 | ES modules since 12 |
| New projects with Jest and ESLint | Vitest for ES modules, oxlint for all |
| Express was the recommended server | `NodeAdapter` recommended since 12.3, the default in 13 |
| `NestFactory.create<NestExpressApplication>(…)` | The type follows from the adapter that you pass (since 12.6) |
| Update each package by hand | `nest upgrade` from 11 to 12 |

`nest upgrade --dry-run` shows the changes first. It moves all `@nestjs/*` packages together. Do the same when you upgrade by hand: mixed major versions are not supported.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The service that was undefined**

- **Naive assumption / failure mode:** To make the tests faster, a team replaces `tsc` with a quicker tool that translates decorators but writes no metadata, and the application still starts.
- **Mechanism and observable signal:** Without `design:paramtypes` Nest sees constructors that need nothing and calls them without arguments; every request ends with status 500 and `Cannot read properties of undefined` in the log.
- **Production practice and trade-off:** Use a compiler that writes the metadata and keep one test that sends a real request through the application; the test costs some milliseconds of start time and finds the error in every class that this request uses.

**Case 2: The test that nobody could find**

- **Naive assumption / failure mode:** Somebody renames a test file, and the build server compiles into the same `dist` folder as before.
- **Mechanism and observable signal:** `tsc` writes new files but never deletes old ones, so the old test still runs against new code; it fails although no such file exists in the source.
- **Production practice and trade-off:** Delete `dist` at the start of each build; you give up incremental output, which matters little because TypeScript 7 compiles a project of this size in less than a second.

## Expert and Niche Boundary Cases

- **Interface as a type — Trigger:** a constructor asks for an interface to stay independent of a class. **Observable signal:** the start fails with `can't resolve dependencies of the Report (?)`, and the message shows `Object`. **Blast radius:** the whole application does not start. **Decision/containment rule:** use an abstract class or a named token. Proof: [`../examples/01-application-model.test.ts`](../examples/01-application-model.test.ts) › `"an interface in a constructor leaves only Object, and the start fails"`.
- **No metadata — Trigger:** the build tool does not write constructor types. **Observable signal:** the start succeeds, and dependencies are `undefined` in the first request. **Blast radius:** every class with a constructor argument. **Decision/containment rule:** test one real request against the output that you deploy. Proof: [`../examples/01-application-model.test.ts`](../examples/01-application-model.test.ts) › `"without stored types the start succeeds and the dependency is undefined"`.
- **An error ends the process — Trigger:** a program calls `NestFactory.create()` inside `try` and `catch` to handle a wrong configuration. **Observable signal:** the process ends with code 1, and the `catch` block never runs. **Blast radius:** scripts and tests that start several applications. **Decision/containment rule:** pass `abortOnError: false` where you want to handle the error. Proof: [`../examples/01-application-model.test.ts`](../examples/01-application-model.test.ts) › `"a mistake in the modules ends the process with an error code"`.

## Continuity

- **Next module:** [Module 02: Controllers, Routing and Requests](02-controllers-routing-and-requests.md)
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) — stop 1 of the ordered route.
- **Cross-track ownership:** optional reading: [typescript · Module 10](../../../languages/typescript/modules/10-type-safe-api-design-patterns.md#lesson-106-typing-decorators) covers both kinds of decorators. This track explains everything you need for Nest.

---

## Interview Drill

<details><summary>1. What does a module do in Nest?</summary>

It lists controllers and providers that belong together, says which other modules it needs, and which of its providers others may use. Nest starts at the root module and finds everything through `imports`. See [§ 2](#2-a-complete-application).
</details>

<details><summary>2. How does Nest know which object to pass to a constructor?</summary>

The TypeScript compiler writes the types of the constructor into the output (`emitDecoratorMetadata`). Nest reads this list and uses each class as a key in its container. See [§ 4](#4-how-nest-knows-what-a-constructor-needs).
</details>

<details><summary>3. Why can you not inject an interface?</summary>

An interface does not exist at run time, so the list contains only `Object`. Use a class or a named token. See [§ 4](#4-how-nest-knows-what-a-constructor-needs).
</details>

<details><summary>4. Can Node.js run a Nest program directly from TypeScript files?</summary>

No. Node.js only removes types. Decorators and parameter properties need a real translation, and without the metadata Nest cannot connect the classes. See [§ 5](#5-build-with-typescript-71).
</details>

<details><summary>5. What is the difference between `create`, `init` and `listen`?</summary>

`create` scans the modules and creates the objects. `init` registers the routes and calls the hooks. `listen` calls `init` if needed and opens the port. Tests usually stop after `init`. See [§ 3](#3-what-happens-at-the-start).
</details>

<details><summary>6. Which HTTP adapter would you choose for a new project?</summary>

`NodeAdapter`: it is recommended since 12.3 and becomes the default in 13. Express if a package needs functions that only Express has, Fastify for its plugins. See [§ 2](#2-a-complete-application).
</details>

<details><summary>7. A CommonJS project wants to move to Nest 12. Must it change to ES modules?</summary>

No. Current Node.js versions load ES modules with `require()`. Check the Node.js version, Jest and AWS Lambda. See [§ 6](#6-es-modules).
</details>

<details><summary>8. How do you use the services of an application in a script?</summary>

`NestFactory.createApplicationContext(AppModule)` creates the objects without a server. Take the service with `get()`, and call `close()` at the end. See [§ 7](#7-programs-without-a-server).
</details>
