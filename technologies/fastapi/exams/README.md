# FastAPI exam coverage

**We found no certification with an exam for FastAPI** (documentation and project site checked on 2026-12-24). The recognised substitute is the technical interview, so this track prepares for that.

| Target | Format | Version |
| --- | --- | --- |
| Technical interview for backend work with Python | A talk of 45 to 60 minutes: explain a mechanism, find the cause of a failure, design a small service | The company's own version. Ask for it, because even middle version numbers change behaviour |

Interviews have no official domains, weights or passing score. The equal weights below are our own choice: one domain for each module. The mock interview has 39 questions in 50 minutes, and its scale is also our own.

## Interview (question IDs `Q-FAPI`)

Questions, mock interview and scoring key: [interview.md](interview.md).

| Domain | Weight | Questions | Modules | Status |
| --- | --: | --: | --- | :-: |
| ASGI and requests | 8 % | 5 | [01](../modules/01-asgi-and-the-request-path.md) | ✅ |
| Path operations | 8 % | 5 | [02](../modules/02-path-operations-and-parameters.md) | ✅ |
| Models | 8 % | 5 | [03](../modules/03-pydantic-models-and-serialization.md) | ✅ |
| Dependencies | 8 % | 5 | [04](../modules/04-dependencies-and-resource-lifetime.md) | ✅ |
| Async and threads | 8 % | 5 | [05](../modules/05-async-and-sync-boundaries.md) | ✅ |
| Persistence | 8 % | 5 | [06](../modules/06-sqlalchemy-sessions-and-migrations.md) | ✅ |
| Security | 8 % | 5 | [07](../modules/07-authentication-and-scopes.md) | ✅ |
| Errors and limits | 8 % | 5 | [08](../modules/08-errors-middleware-and-limits.md) | ✅ |
| Streaming | 8 % | 5 | [09](../modules/09-streaming-sse-and-websockets.md) | ✅ |
| Background work | 8 % | 5 | [10](../modules/10-background-work-and-jobs.md) | ✅ |
| Structure and OpenAPI | 8 % | 5 | [11](../modules/11-structure-settings-and-openapi.md) | ✅ |
| Testing | 8 % | 5 | [12](../modules/12-testing-and-observability.md) | ✅ |
| Deployment | 8 % | 5 | [13](../modules/13-deployment-and-performance.md) | ✅ |

The rounded weights add up to 104 %.

## If the company uses an older version

Most ideas are the same since version 0.100, the first one with Pydantic 2. The section "Then vs now" of each module names what changed, and [Module 13](../modules/13-deployment-and-performance.md) has the version history.
