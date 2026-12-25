# NestJS Cheatsheet

NestJS 12. A version in brackets says since when.

## Start and build

| Task                          | Command or code                                          |
| ----------------------------- | -------------------------------------------------------- |
| New project                   | `npx @nestjs/cli new bookings`                           |
| New files                     | `nest generate module\|controller\|service rooms`        |
| Start with an HTTP server     | `await NestFactory.create(AppModule, new NodeAdapter())` |
| Start without a server        | `await NestFactory.createApplicationContext(AppModule)`  |
| Get an exception at the start | `{ abortOnError: false }`                                |
| Required compiler options     | `experimentalDecorators`, `emitDecoratorMetadata`        |
| Build with TypeScript 7.1     | `tsc -p tsconfig.json`, not `nest build`                 |
| Upgrade from 11               | `nest upgrade --dry-run`, then `nest upgrade`            |

## Requests and answers

| Task | Code |
| --- | --- |
| Values | `@Param('id')`, `@Query('q')`, `@Body()`, `@Headers('accept')`, `@Cookies('theme')` |
| Status and header | `@HttpCode(202)`, `@Header('Cache-Control', 'no-store')` |
| Error | `throw new NotFoundException('…')` |
| Response object, Nest still answers | `@Res({ passthrough: true })` |
| Stream | `async *rows() { yield row; }` (12.4) |
| Prefix | `app.setGlobalPrefix('api', { exclude: ['health'] })` |
| Versions | `app.enableVersioning({ type: VersioningType.URI })`, `@Version('2')` |
| Larger body | `app.useBodyParser('json', { limit: '1mb' })` |
| Raw bytes | `rawBody: true` and `@RawBody()` |
| Hidden routes with Express | `routeConflictPolicy: { duplicate: 'error', shadow: 'error' }` |
| Trusted proxy | `new NodeAdapter({ trustProxy: '10.0.0.0/8' })` |

## Providers

| Task | Code |
| --- | --- |
| Constant | `{ provide: LIMIT, useValue: 20 }` |
| Factory that waits | `{ provide: DB, inject: [Config], useFactory: async (c) => … }` |
| Optional argument of a factory | `inject: [{ token: LABEL, optional: true }]` |
| Second name for one object | `{ provide: 'STORE', useExisting: Store }` |
| Ask by token | `constructor(@Inject(LIMIT) limit: number)` |
| May be missing | `@Optional() @Inject(SENDER)` |
| Value of the current request | `AsyncLocalStorage` with `run` in a middleware |
| Shared object at run time | `moduleRef.get(Token, { strict: false })` |
| Request-scoped object | `await moduleRef.resolve(Token, contextId)` |
| Find classes by decorator | `DiscoveryService.createDecorator()`, `getProviders({ metadataKey })` |
| More log lines about dependencies | `NEST_DEBUG=true` |

## Modules

| Task | Code |
| --- | --- |
| Offer a service to others | `exports: [RoomsService]` |
| Pass on an import | `imports: [RoomsModule], exports: [RoomsModule]` |
| Visible everywhere | `@Global()` or `global: true` in a dynamic module |
| Module with options | `static register(o): DynamicModule { return { module: X, providers: […] } }` |
| Options that arrive later | `ConfigurableModuleBuilder`, `forRootAsync({ inject, useFactory })` |
| Compare dynamic modules by content | `moduleIdGeneratorAlgorithm: 'deep-hash'` |
| Circle between services | `@Inject(forwardRef(() => other.X)) x: X` with `import type { X }` |
| Read the module graph | `{ snapshot: true, preview: true }`, `get(SerializedGraph)` |
| Console | `await repl(AppModule)` |

## Validation and responses

| Task | Code |
| --- | --- |
| Switch schemas on | `app.useGlobalPipes(new StandardSchemaValidationPipe())` |
| Check a body | `@Body({ schema: createBooking }) booking: CreateBooking` |
| Switch classes on | `new ValidationPipe({ whitelist: true, transform: true })` |
| List of class objects | `@Body(new ParseArrayPipe({ items: CreateBooking }))` |
| Number from a path | `@Param('id', ParseIntPipe) id: number` |
| Flag from a query | `z.stringbool()`, never `z.coerce.boolean()` |
| Own error body | `exceptionFactory: (issues) => new UnprocessableEntityException(…)` |
| Shape of a response | `StandardSchemaSerializerInterceptor` and `@SerializeOptions({ schema })` |
| Class for a response | `@SerializeOptions({ type: PublicUser, excludeExtraneousValues: true })` |

## Way of a request

Middleware → guards → interceptors → pipes → method → interceptors backwards. An error goes to one filter.

| Task | Code |
| --- | --- |
| Global with injection | `{ provide: APP_GUARD, useClass: RolesGuard }`; also `APP_INTERCEPTOR`, `APP_PIPE`, `APP_FILTER` |
| Own rule on a route | `Reflector.createDecorator<string[]>()` |
| Read it, method before class | `reflector.getAllAndOverride(Roles, [context.getHandler(), context.getClass()])` |
| Current user as parameter | `createParamDecorator((_, context) => …)` |
| Several decorators in one | `applyDecorators(…)` |
| Middleware for everything | `consumer.apply(X).forRoutes('{*path}')` |
| Change the result | `next.handle().pipe(map(…))` |
| Always at the end | `finalize(() => …)` |
| Error with a code | `new ConflictException('…', { errorCode: 'ROOM_TAKEN', cause })` |
| Own answer for an error class | `@Catch(RoomTaken)` and `extends BaseExceptionFilter` |

## Settings, logs, lifecycle

| Task | Code |
| --- | --- |
| Settings of your own | `{ provide: SETTINGS, useFactory: () => schema.parse(process.env) }` |
| Settings with the package | `ConfigModule.forRoot({ isGlobal: true, validationSchema: schema })` |
| Typed access | `ConfigService<Settings, true>`, `config.get('PORT', { infer: true })` |
| JSON logs | `new ConsoleLogger({ json: true, redact: ['password'] })` |
| Log with fields | `this.logger.log('Booking created', { bookingId })` |
| Level from outside | `NEST_LOG_LEVEL='>=warn'` |
| Event in memory | `events.emit('booking.created', …)`, `@OnEvent('booking.created')` |
| Hooks after a signal | `app.enableShutdownHooks()` |

**Order of the end:** `onModuleDestroy` (not ready) → `beforeApplicationShutdown` (delay) → port closes, requests end → `onApplicationShutdown` (close the pool).

## Persistence

| Task | Code |
| --- | --- |
| Connect | `DrizzleModule.forRootAsync({ useFactory: () => ({ drizzle, connection: url }) })` |
| Get the database | `@InjectDrizzle() db` |
| Transaction | `db.transaction(async (tx) => { … })`, use only `tx` inside |
| No overlapping times | `EXCLUDE USING gist (room_id WITH =, int4range(a, b) WITH &&)`, error `23P01` |
| Change a number | `SET visits = visits + 1`, never read and write |
| Message with the data | `outbox.add(tx, { topic, payload })`, then `outbox.notify()` |
| Handle a message once | `@OnOutboxMessage(topic, { consumer })` and `context.processInTransaction(tx, work)` |
| Give up at once | `throw new NonRetryableMessageError('…')` |
| Outbox tables in production | `npx @nestjs/outbox migrate` |

## Security

| Task | Code |
| --- | --- |
| Hash and check a password | `hasher.hash(p)`, `hasher.verify(p, stored)`; `undefined` for an unknown user |
| Open a route | `@Public()` |
| Sign in with a cookie | `signInService.signIn(user.id, { method: 'password' })` |
| Tokens | `tokenService.issue(user.id, …)`, `tokenService.refresh(token)` |
| Current user | `@CurrentUser() user` |
| Rule on the route | `@Can(BookingPolicy, 'viewAll')` |
| Rule in the service | `authorization.authorize(BookingPolicy, 'view', user, booking)` |
| Headers and CSRF | `app.useSecurityHeaders()`, `app.enableCsrfProtection()` |
| Limit | `@Throttle({ default: { limit: 5, ttl: minutes(15) } })` |

**Order of imports:** `ThrottlerModule`, `AuthenticationModule`, `AuthorizationModule`.

## Queues, caching and resilience

| Task                            | Code                                                          |
| ------------------------------- | ------------------------------------------------------------- |
| Add a job                       | `queue.add('send', data, { jobId, attempts: 3 })`             |
| Do jobs                         | `@Processor('invoices')` on a class that extends `WorkerHost` |
| Give up on a job                | `throw new UnrecoverableError()`                              |
| Safe to repeat                  | `@Idempotent({ required: true })`                             |
| Limits for a partner            | `@Resilience('prices')` with a preset, `@Signal() signal`     |
| Limits in a service             | `resilience.preset('prices').execute(({ signal }) => …)`      |
| Cache                           | `cache.wrap(key, load, 60_000)`; `ttl` in milliseconds        |
| Schedule                        | `@Cron('0 2 * * *', { waitForCompletion: true })`             |
| Schedule with several processes | `@OnOneInstance()`, `@WithoutOverlapping()`                   |

**Order around a call:** fallback, retry, circuit breaker, timeout.

## Microservices

| Task | Code |
| --- | --- |
| Answer a request | `@MessagePattern('pay')` |
| Handle an event | `@EventPattern('booking.created')` |
| Ask | `firstValueFrom(client.send('pay', data).pipe(timeout(2_000)))` |
| Tell | `client.emit('booking.created', data)` |
| Report an error | `throw new RpcException({ code: 'ROOM_NOT_FOUND' })` |
| Send the request ID | `client.setOnDispatchHook((packet) => { packet.metadata = { … }; })` |
| HTTP and messages | `app.connectMicroservice(options, { inheritAppConfig: true })` |
| RabbitMQ without losses | `noAck: false`, `queueOptions: { durable: true }`, `channel.ack(message)` |
| gRPC errors | `GrpcNotFoundException` with `GrpcExceptionFilter` |

## API styles

| Task | Code |
| --- | --- |
| Document of the API | `SwaggerModule.setup('docs', app, () => SwaggerModule.createDocument(app, config))` |
| Describe an answer | `@ApiOkResponse({ type: Booking })`, `@ApiProperty()` |
| Events to the browser | `@Sse('live')` returns `Observable<MessageEvent>` |
| Last event of the client | `@Headers('last-event-id')` |
| WebSocket messages | `@WebSocketGateway({ path, verifyClient })`, `@SubscribeMessage('join')` |
| Plain WebSockets | `app.useWebSocketAdapter(new WsAdapter(app))` |
| Error on a socket | `throw new WsException('…')` |
| GraphQL field with its own query | `@ResolveField()` with a loader in `Scope.REQUEST` |
| Guards on nested fields | `fieldResolverEnhancers: ['guards']` |

## Tests and operations

| Task | Code |
| --- | --- |
| Application in a test | `Test.createTestingModule({ imports: [AppModule] }).compile()` |
| Replace a provider | `.overrideProvider(Token).useValue(fake)` |
| Replace a dynamic module | `.overrideModule(sameObject).useModule(Fake)` |
| Request without a port | `await app.inject('/rooms')` |
| Health check | `health.check([() => indicator.check('db').attempt(ping).withTimeout('1s')])` |
| Works, but not fully | `indicator.check('cache').degraded('off')` |
| Delay before the stop | `TerminusModule.forRoot({ gracefulShutdownTimeoutMs: 5_000 })` |
| Program without HTTP | `NestFactory.createApplicationContext(AppModule)` |
| Move to version 12 | `nest upgrade --dry-run`, then `nest upgrade` |
