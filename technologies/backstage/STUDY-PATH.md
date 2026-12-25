# Backstage study path

Navigation for [the Backstage track](README.md). Start with [Module 01](modules/01-what-a-developer-portal-does.md), or choose a route for the task that you have now.

## Ordered Route

```mermaid
flowchart TD
    M01["01 Portal"] --> M02["02 Create and configure"]
    M02["02 Create and configure"] --> M03["03 Catalog model"]
    M03["03 Catalog model"] --> M04["04 Life of an entity"]
    M04["04 Life of an entity"] --> M05["05 Templates"]
    M05["05 Templates"] --> M06["06 TechDocs and search"]
    M06["06 TechDocs and search"] --> M07["07 Backend system"]
    M07["07 Backend system"] --> M08["08 Backend plugin"]
    M08["08 Backend plugin"] --> M09["09 Frontend system"]
    M09["09 Frontend system"] --> M10["10 Login and permissions"]
    M10["10 Login and permissions"] --> M11["11 Operation"]
    M11["11 Operation"] --> M12["12 Adoption and updates"]
```

- **After Modules 01–04:** you can run a portal and explain why an entity is missing. Run `node --test --test-force-exit examples/catalog.test.ts`.
- **After Modules 05–06:** you can offer a template and documentation. Run `npm run demo:e2e`.
- **After Modules 07–10:** you can write a plugin that respects the rights of the user. Run `npm run test:ts` and `npm run test:frontend`.
- **After Modules 11–12:** you can operate and update a portal. Then take the [mock exam](exams/cba.md#mock-exam).

## Mastery Ladder

| Module | Fundamental | Advanced | Expert and niche | Study cases |
| :-- | :-- | :-- | :-- | :-- |
| [01](modules/01-what-a-developer-portal-does.md) | Four core functions | Costs of an own portal | [A second way to the same data](modules/01-what-a-developer-portal-does.md#expert-and-niche-boundary-cases) | [The portal with empty pages](modules/01-what-a-developer-portal-does.md#study-cases-common-failure-modes-vs-production-practice) |
| [02](modules/02-create-run-and-configure.md) | create-app, commands | Layers and visibility of the configuration | [A value that never arrives](modules/02-create-run-and-configure.md#expert-and-niche-boundary-cases) | [The locations that disappeared](modules/02-create-run-and-configure.md#study-cases-common-failure-modes-vs-production-practice) |
| [03](modules/03-the-catalog-model.md) | Kinds, references | Relations, ownership | [A dangling reference](modules/03-the-catalog-model.md#expert-and-niche-boundary-cases) | [The team that left](modules/03-the-catalog-model.md#study-cases-common-failure-modes-vs-production-practice) |
| [04](modules/04-the-life-of-an-entity.md) | Three steps, providers | Removal by reachability, events | [Entities that emit each other](modules/04-the-life-of-an-entity.md#expert-and-niche-boundary-cases) | [The empty answer that deleted everything](modules/04-the-life-of-an-entity.md#study-cases-common-failure-modes-vs-production-practice) |
| [05](modules/05-software-templates.md) | Parameters, steps, output | Own actions, foreign input | [Input past the form](modules/05-software-templates.md#expert-and-niche-boundary-cases) | [The half service](modules/05-software-templates.md#study-cases-common-failure-modes-vs-production-practice) |
| [06](modules/06-techdocs-and-search.md) | Docs like code, search | External build, authorization of results | [A page that is not found](modules/06-techdocs-and-search.md#expert-and-niche-boundary-cases) | [The secret title in the search](modules/06-techdocs-and-search.md#study-cases-common-failure-modes-vs-production-practice) |
| [07](modules/07-the-backend-system.md) | Plugins, services, modules | Extension points, credentials | [A provider that starts too late](modules/07-the-backend-system.md#expert-and-niche-boundary-cases) | [The import that took a shortcut](modules/07-the-backend-system.md#study-cases-common-failure-modes-vs-production-practice) |
| [08](modules/08-a-backend-plugin.md) | Routes, table, schedule | Tests with mocks, status codes | [A refused right as an answer](modules/08-a-backend-plugin.md#expert-and-niche-boundary-cases) | [The request that never ended](modules/08-a-backend-plugin.md#study-cases-common-failure-modes-vs-production-practice) |
| [09](modules/09-the-frontend-system.md) | Extensions, React, Material UI | Route references, Utility APIs | [A missing score](modules/09-the-frontend-system.md#expert-and-niche-boundary-cases) | [The answer that came too late](modules/09-the-frontend-system.md#study-cases-common-failure-modes-vs-production-practice) |
| [10](modules/10-login-and-permissions.md) | Login, resolver | Conditional decisions, confused deputy | [A right for one team](modules/10-login-and-permissions.md#expert-and-niche-boundary-cases) | [The resolver that was too friendly](modules/10-login-and-permissions.md#study-cases-common-failure-modes-vs-production-practice) |
| [11](modules/11-deployment-and-operation.md) | One image, one PostgreSQL | Replicas, connections, split | [A blocked event loop](modules/11-deployment-and-operation.md#expert-and-niche-boundary-cases) | [Six hundred connections](modules/11-deployment-and-operation.md#study-cases-common-failure-modes-vs-production-practice) |
| [12](modules/12-adoption-and-updates.md) | Numbers of adoption | Monthly updates, tools for assistants | [A mixture of releases](modules/12-adoption-and-updates.md#expert-and-niche-boundary-cases) | [The score that everybody reached](modules/12-adoption-and-updates.md#study-cases-common-failure-modes-vs-production-practice) |

## Job-to-Be-Done Routes

- **An entity is missing or old:** [Module 04 §3](modules/04-the-life-of-an-entity.md#3-errors-keep-the-last-good-state), then [Module 04 §5](modules/04-the-life-of-an-entity.md#5-speed-and-freshness).
- **I have to write a backend plugin:** [Module 07 §1](modules/07-the-backend-system.md#1-formal-definition), then [Module 08](modules/08-a-backend-plugin.md).
- **I have to change a page:** [Module 09 §2](modules/09-the-frontend-system.md#2-a-page).
- **Not everybody should be able to do this:** [Module 10 §3](modules/10-login-and-permissions.md#3-a-policy).
- **The deployment shows an empty page:** [Module 11 §2](modules/11-deployment-and-operation.md#2-configuration-for-production).
- **Update from an old release:** [Module 12 §3](modules/12-adoption-and-updates.md#3-updates), then the parts "Then vs now" in Modules 07 and 09.
- **Prepare for CBA:** Modules 01 to 05, 07 to 09 and 11, then [the question bank](exams/cba.md).

## Ownership Boundaries

| Topic | Where it is taught |
| :-- | :-- |
| Software Catalog, templates, TechDocs, plugins, permissions and operation of Backstage | This track |
| React in depth | Optional reading: [React](../react/README.md) |
| Images and containers | Optional reading: [Containers](../containers/README.md) |
| Pipelines that build the services | Optional reading: [Jenkins](../jenkins/README.md) and [GitLab CI/CD](../gitlab-ci/README.md) |

## Navigation Hygiene

- Each module links to the previous and the next one in its Continuity section.
- A link that leaves the track is marked as optional reading.
- A renamed heading changes its anchor. Run `npm run lint:links` at the root of the repository after each change.
