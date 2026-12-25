# NestJS Glossary

Terms of the [NestJS track](README.md) in English with Czech equivalents. Czech teams often use the English word; where that is usual, the table gives both. The track repeats the general terms its reader needs.

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Access token** | **Přístupový token (_access token_)** | A short-lived signed proof that a client sends with each request. | [NestJS: Authentication](https://docs.nestjs.com/security/authentication) |
| **Adapter** | **Adaptér** | The part that connects Nest to an HTTP server, for example `node:http`, Express or Fastify. | [NestJS: HTTP adapters](https://docs.nestjs.com/http/performance) |
| **Application context** | **Aplikační kontext** | A started application without a server. Scripts and workers use it. | [NestJS: Standalone applications](https://docs.nestjs.com/application-context) |
| **AsyncLocalStorage** | **Úložiště AsyncLocalStorage** | A tool of Node.js that keeps a value for everything that a function starts, across every `await`. | [NestJS: Async Local Storage](https://docs.nestjs.com/recipes/async-local-storage) |
| **Authentication** | **Autentizace** | Finds out who sends the request. | [NestJS: Authentication](https://docs.nestjs.com/security/authentication) |
| **Authorization** | **Autorizace** | Decides whether the user may do something. | [NestJS: Authorization](https://docs.nestjs.com/security/authorization) |
| **Back pressure** | **Zpětný tlak (_backpressure_)** | The receiver sets the speed: the sender waits until the receiver can take more. | [NestJS: Streaming responses](https://docs.nestjs.com/http/streaming-responses) |
| **Barrel file** | **Souhrnný soubor exportů (_barrel_)** | A file that exports the content of a whole folder. | [NestJS: Circular dependency](https://docs.nestjs.com/fundamentals/circular-dependency) |
| **Bulkhead** | **Přepážka (_bulkhead_)** | Limits how many calls of one kind run at the same time. | [NestJS: Resilience](https://docs.nestjs.com/reliability/resilience) |
| **Circuit breaker** | **Jistič (_circuit breaker_)** | Stops calls to a service that fails, and tries again after a pause. | [NestJS: Resilience](https://docs.nestjs.com/reliability/resilience) |
| **Circular dependency** | **Kruhová závislost** | Two parts need each other, directly or through others. | [NestJS: Circular dependency](https://docs.nestjs.com/fundamentals/circular-dependency) |
| **Cold start** | **Studený start (_cold start_)** | The first request waits until the program has started. | [NestJS: Serverless](https://docs.nestjs.com/faq/serverless) |
| **Command Query Responsibility Segregation (CQRS)** | **Oddělení příkazů a dotazů (_CQRS_)** | Separate models for changes and for reading. | [NestJS: CQRS](https://docs.nestjs.com/recipes/cqrs) |
| **Connection pool** | **Fond spojení (_connection pool_)** | A few open connections that all queries share. | [NestJS: Drizzle](https://docs.nestjs.com/data/drizzle) |
| **Container** | **Kontejner závislostí** | The part of Nest that creates objects and passes them to the classes that need them. | [NestJS: Custom providers](https://docs.nestjs.com/fundamentals/dependency-injection) |
| **Controller** | **Kontroler (_controller_)** | A class that receives requests and returns answers. | [NestJS: Controllers](https://docs.nestjs.com/controllers) |
| **Cross-Origin Resource Sharing (CORS)** | **Sdílení zdrojů mezi původy (_CORS_)** | Tells browsers which other sites may read an answer. | [NestJS: CORS](https://docs.nestjs.com/security/cors) |
| **Cross-site request forgery (CSRF)** | **Podvržení požadavku mezi weby (_CSRF_)** | Another site makes the browser of a signed-in user send a request. | [NestJS: CSRF](https://docs.nestjs.com/security/csrf) |
| **Data transfer object (DTO)** | **Objekt pro přenos dat (_DTO_)** | The shape of the data that a request or a response carries. | [NestJS: Validation](https://docs.nestjs.com/application/validation) |
| **Dead letter** | **Nedoručitelná zpráva (_dead letter_)** | A message that failed too often and waits for a person. | [NestJS: Outbox](https://docs.nestjs.com/reliability/outbox) |
| **Decorator** | **Dekorátor** | A function that runs when a class is defined and attaches information to it. | [TypeScript: Decorators](https://www.typescriptlang.org/docs/handbook/decorators.html) |
| **Dependency injection** | **Vkládání závislostí (_dependency injection_)** | A class says what it needs, and somebody else creates and passes it. | [NestJS: Providers](https://docs.nestjs.com/providers) |
| **Durable provider** | **Trvalý poskytovatel (_durable provider_)** | A request-scoped provider that Nest creates once for a group of requests, for example for a tenant. | [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes) |
| **Dynamic module** | **Dynamický modul** | A module description that a method returns as an object, usually with options. | [NestJS: Dynamic modules](https://docs.nestjs.com/fundamentals/dynamic-modules) |
| **Event** | **Událost (_event_)** | A message about something that has happened; nobody waits for an answer. | [NestJS: Microservices](https://docs.nestjs.com/microservices/basics) |
| **Event emitter** | **Emitor událostí** | Calls all listeners of an event in the same process. | [NestJS: Events](https://docs.nestjs.com/application/events) |
| **Exception filter** | **Filtr výjimek** | Turns an error of a request into an answer. | [NestJS: Exception filters](https://docs.nestjs.com/exception-filters) |
| **Execution context** | **Kontext vykonávání** | Says which method of which class handles the request, and gives its arguments. | [NestJS: Execution context](https://docs.nestjs.com/fundamentals/execution-context) |
| **Factory provider** | **Tovární poskytovatel** | A provider whose object is the result of a function. | [NestJS: Custom providers](https://docs.nestjs.com/fundamentals/custom-providers) |
| **Fencing token** | **Ochranný token (_fencing token_)** | A number that grows with each lock, so that late writes can be refused. | [NestJS: Locks](https://docs.nestjs.com/reliability/locks) |
| **Forward reference** | **Dopředná reference** | A function that names a class later, when it exists. | [NestJS: Circular dependency](https://docs.nestjs.com/fundamentals/circular-dependency) |
| **Gateway** | **Brána (_gateway_)** | A class that handles the messages of WebSocket clients. | [NestJS: Gateways](https://docs.nestjs.com/websockets/gateways) |
| **Global module** | **Globální modul** | A module whose exports are visible everywhere without an import. | [NestJS: Modules](https://docs.nestjs.com/modules) |
| **Global prefix** | **Globální předpona cest** | A text in front of all routes, for example `/api`. | [NestJS: Global prefix](https://docs.nestjs.com/faq/global-prefix) |
| **Graceful shutdown** | **Řízené ukončení (_graceful shutdown_)** | The process takes no new work and ends the open work before it stops. | [NestJS: Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events) |
| **Guard** | **Strážce (_guard_)** | Decides whether a request may go on. | [NestJS: Guards](https://docs.nestjs.com/guards) |
| **Hybrid application** | **Hybridní aplikace** | An application that serves HTTP and messages. | [NestJS: Hybrid application](https://docs.nestjs.com/faq/hybrid-application) |
| **Idempotency key** | **Idempotentní klíč (_idempotency key_)** | A value from the client that marks repeated requests as the same one. | [NestJS: Idempotency](https://docs.nestjs.com/reliability/idempotency) |
| **Inbox** | **Schránka přijatých zpráv (_inbox_)** | A table with the IDs of messages that a consumer has already processed. | [NestJS: Outbox](https://docs.nestjs.com/reliability/outbox) |
| **Injection token** | **Injekční token** | The key of a provider in the container: a class, a symbol or a text. | [NestJS: Custom providers](https://docs.nestjs.com/fundamentals/custom-providers) |
| **Interceptor** | **Zachytávač (_interceptor_)** | Wraps a method: it runs before it and sees its result. | [NestJS: Interceptors](https://docs.nestjs.com/interceptors) |
| **Lazy loading** | **Odložené načítání modulu** | A module is loaded when the program needs it, not at the start. | [NestJS: Lazy-loading modules](https://docs.nestjs.com/fundamentals/lazy-loading-modules) |
| **Lease** | **Časově omezené převzetí (_lease_)** | The right to work on a message until a certain time. | [NestJS: Outbox](https://docs.nestjs.com/reliability/outbox) |
| **Lifecycle hook** | **Háček životního cyklu (_lifecycle hook_)** | A method that Nest calls at a certain moment of the start or the end. | [NestJS: Lifecycle events](https://docs.nestjs.com/fundamentals/lifecycle-events) |
| **Liveness check** | **Kontrola běhu (_liveness_)** | A question of the platform: must this process be restarted? | [NestJS: Health checks](https://docs.nestjs.com/reliability/terminus) |
| **Loader** | **Dávkové načítání (_loader_)** | Collects keys and loads all rows with one query. | [NestJS: GraphQL](https://docs.nestjs.com/graphql/quick-start) |
| **Log level** | **Úroveň logování** | The importance of a log line; lines below the chosen level are not written. | [NestJS: Logger](https://docs.nestjs.com/application/logger) |
| **Mass assignment** | **Hromadné přiřazení** | A client sets fields that it must not set, because the code saves the whole body. | [NestJS: Validation](https://docs.nestjs.com/application/validation) |
| **Message acknowledgement** | **Potvrzení zprávy (_ack_)** | Tells the broker that a message is done and can be deleted. | [NestJS: RabbitMQ](https://docs.nestjs.com/microservices/rabbitmq) |
| **Message pattern** | **Vzor zprávy (_message pattern_)** | The name by which Nest finds the handler of a message. | [NestJS: Microservices](https://docs.nestjs.com/microservices/basics) |
| **Middleware** | **Mezivrstva (_middleware_)** | A function that runs before the route is chosen. | [NestJS: Middleware](https://docs.nestjs.com/middleware) |
| **Migration** | **Migrace schématu** | A versioned step that changes the tables. | [NestJS: Drizzle](https://docs.nestjs.com/data/drizzle) |
| **Module** | **Modul** | A class that lists the controllers and providers that belong together. | [NestJS: Modules](https://docs.nestjs.com/modules) |
| **Module export** | **Export modulu** | A provider or an imported module that other modules may use. | [NestJS: Modules](https://docs.nestjs.com/modules) |
| **Module reference** | **Reference na modul (`ModuleRef`)** | The access to the container from inside a class. | [NestJS: Module reference](https://docs.nestjs.com/fundamentals/module-ref) |
| **N+1 problem** | **Problém N+1** | One query for a list and one more for each of its rows. | [NestJS: GraphQL](https://docs.nestjs.com/graphql/quick-start) |
| **OpenAPI** | **OpenAPI** | A file format that describes an HTTP API. | [NestJS: OpenAPI](https://docs.nestjs.com/openapi/introduction) |
| **Pipe** | **Roura (_pipe_)** | A class that checks or converts one parameter before the method runs. | [NestJS: Pipes](https://docs.nestjs.com/pipes) |
| **Policy** | **Politika oprávnění (_policy_)** | A class with the rules for one kind of record. | [NestJS: Authorization](https://docs.nestjs.com/security/authorization) |
| **Provider** | **Poskytovatel (_provider_)** | A class or value that the container can pass to others. | [NestJS: Providers](https://docs.nestjs.com/providers) |
| **Queue** | **Fronta** | Keeps jobs until a worker does them. | [NestJS: Queues](https://docs.nestjs.com/application/queues) |
| **Rate limiting** | **Omezení počtu požadavků (_rate limiting_)** | Refuses requests above a certain number per time. | [NestJS: Rate limiting](https://docs.nestjs.com/security/rate-limiting) |
| **Raw body** | **Nezpracované tělo požadavku** | The bytes of the body before a parser reads them. | [NestJS: Raw body](https://docs.nestjs.com/faq/raw-body) |
| **Readiness check** | **Kontrola připravenosti (_readiness_)** | A question of the platform: can this process get requests now? | [NestJS: Health checks](https://docs.nestjs.com/reliability/terminus) |
| **Redaction** | **Maskování citlivých údajů (_redaction_)** | Replaces the values of certain fields before a line is written. | [NestJS: Logger](https://docs.nestjs.com/application/logger) |
| **Reflector** | **Reflector** | Reads the values that decorators left on methods and classes. | [NestJS: Execution context](https://docs.nestjs.com/fundamentals/execution-context) |
| **Refresh token** | **Obnovovací token (_refresh token_)** | A value that buys a new access token; it works once. | [NestJS: Authentication](https://docs.nestjs.com/security/authentication) |
| **REPL** | **Interaktivní konzole (_REPL_)** | A console in which you call the services of the application. | [NestJS: REPL](https://docs.nestjs.com/recipes/repl) |
| **Request scope** | **Rozsah požadavku** | Nest creates a new object for each request. | [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes) |
| **Resolver** | **Resolver** | A class that returns the values of GraphQL fields. | [NestJS: Resolvers](https://docs.nestjs.com/graphql/resolvers) |
| **Rolling release** | **Postupné nasazení (_rolling update_)** | New processes replace old ones step by step. | [NestJS: Deployment](https://docs.nestjs.com/deployment) |
| **Root module** | **Kořenový modul** | The module that you pass to `NestFactory`. Nest finds all others from it. | [NestJS: Modules](https://docs.nestjs.com/modules) |
| **Route** | **Trasa (_route_)** | A method and a path pattern that lead to a method of a controller. | [NestJS: Controllers](https://docs.nestjs.com/controllers) |
| **Route conflict** | **Kolize tras** | Two routes fit the same request. | [NestJS: Controllers](https://docs.nestjs.com/controllers) |
| **Saga** | **Sága** | A process over several services in which each step can be taken back. | [NestJS: Workflows](https://docs.nestjs.com/reliability/workflows) |
| **Schema** | **Schéma** | An object that describes data; it checks values and gives TypeScript the type. | [NestJS: Validation](https://docs.nestjs.com/application/validation) |
| **Scope** | **Rozsah životnosti (_scope_)** | Says how long an object of a provider lives. | [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes) |
| **Serialization** | **Serializace** | The step from the returned object to the text of the response. | [NestJS: Serialization](https://docs.nestjs.com/application/serialization) |
| **Server-Sent Events (SSE)** | **Události ze serveru (_SSE_)** | An open HTTP answer through which the server sends messages to a browser. | [NestJS: Server-Sent Events](https://docs.nestjs.com/http/server-sent-events) |
| **Signed cookie** | **Podepsaná cookie** | A cookie with a signature that shows changes. The value stays readable. | [NestJS: Cookies](https://docs.nestjs.com/http/cookies) |
| **Standard Schema** | **Standard Schema** | A common interface of schema libraries, so that Nest can use each of them. | [NestJS: Validation](https://docs.nestjs.com/application/validation) |
| **Structured logging** | **Strukturované logování** | Log lines with fields that a machine can search. | [NestJS: Logger](https://docs.nestjs.com/application/logger) |
| **Testing module** | **Testovací modul** | A Nest application in a test, with some providers replaced. | [NestJS: Testing](https://docs.nestjs.com/fundamentals/unit-testing) |
| **Time to live (TTL)** | **Doba platnosti (_TTL_)** | The time after which a cache forgets an entry. | [NestJS: Caching](https://docs.nestjs.com/data/caching) |
| **Trace** | **Trasování požadavku (_trace_)** | The path of one request with the time of each step. | [NestJS: OpenTelemetry](https://docs.nestjs.com/observability/opentelemetry) |
| **Transactional outbox** | **Transakční odchozí schránka (_transactional outbox_)** | A table for messages, written in the same transaction as the data. | [NestJS: Outbox](https://docs.nestjs.com/reliability/outbox) |
| **Transient scope** | **Přechodný rozsah** | Each class that asks for the provider gets its own object. | [NestJS: Injection scopes](https://docs.nestjs.com/fundamentals/injection-scopes) |
| **Transporter** | **Transportní vrstva (_transporter_)** | The part that carries messages, for example over TCP or RabbitMQ. | [NestJS: Microservices](https://docs.nestjs.com/microservices/basics) |
| **Versioning** | **Verzování API** | Several versions of a route in one application. | [NestJS: Versioning](https://docs.nestjs.com/http/versioning) |
| **WebSocket** | **WebSocket** | An open connection on which both sides can send at any time. | [NestJS: Gateways](https://docs.nestjs.com/websockets/gateways) |
| **Wildcard** | **Zástupný znak** | A part of a route that fits any rest of a path. | [NestJS: Controllers](https://docs.nestjs.com/controllers) |
| **Worker** | **Pracovní proces (_worker_)** | Takes jobs from a queue and does them. | [NestJS: Queues](https://docs.nestjs.com/application/queues) |
