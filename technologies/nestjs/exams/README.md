# NestJS exam coverage

**There is no certification with an exam for NestJS.** The team offers official courses with a certificate of completion, but no exam (checked on 2026-12-24). The recognised substitute is the technical interview, so this track prepares for that.

| Target | Format | Version |
| --- | --- | --- |
| Technical interview for backend work with Node.js | A talk of 45 to 60 minutes: explain a mechanism, find the cause of a failure, design a small service | The company's own version. Ask for it, because 11 and 12 differ in module format, validation and test tools |

Interviews have no official domains, weights or passing score. The equal weights below are our own choice: one domain for each module. The mock interview has 39 questions in 50 minutes, and its scale is also our own.

## Interview (question IDs `Q-NEST`)

Questions, mock interview and scoring key: [interview.md](interview.md).

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| Application model | 8 % | 5 | [01](../modules/01-application-model-and-build.md) | ✅ |
| Controllers and routing | 8 % | 5 | [02](../modules/02-controllers-routing-and-requests.md) | ✅ |
| Dependency injection | 8 % | 5 | [03](../modules/03-providers-and-scopes.md) | ✅ |
| Modules | 8 % | 5 | [04](../modules/04-modules-and-circular-dependencies.md) | ✅ |
| Validation | 8 % | 5 | [05](../modules/05-validation-and-serialization.md) | ✅ |
| Request pipeline | 8 % | 5 | [06](../modules/06-guards-interceptors-filters-and-middleware.md) | ✅ |
| Configuration and lifecycle | 8 % | 5 | [07](../modules/07-configuration-logging-and-lifecycle.md) | ✅ |
| Persistence | 8 % | 5 | [08](../modules/08-persistence-transactions-and-outbox.md) | ✅ |
| Security | 8 % | 5 | [09](../modules/09-authentication-and-authorization.md) | ✅ |
| Background work | 8 % | 5 | [10](../modules/10-queues-caching-and-resilience.md) | ✅ |
| Microservices | 8 % | 5 | [11](../modules/11-microservices-and-transports.md) | ✅ |
| API styles | 8 % | 5 | [12](../modules/12-openapi-websockets-and-graphql.md) | ✅ |
| Testing and operations | 8 % | 5 | [13](../modules/13-testing-observability-and-deployment.md) | ✅ |

The rounded weights add up to 104 %.

## If the company uses an older version

Most ideas are the same in versions 10 and 11. The section "Then vs now" of each module names what changed, and [Module 13](../modules/13-testing-observability-and-deployment.md) has the version history.
