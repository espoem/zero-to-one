# Backstage cheatsheet

Commands and patterns by situation. The modules explain the reasons.

## 1. Commands

| Goal                          | Command                                                      |
| :---------------------------- | :----------------------------------------------------------- |
| New application               | `npx @backstage/create-app@latest`                           |
| Start                         | `yarn start`                                                 |
| New plugin or module          | `yarn new`                                                   |
| Check types, code, tests      | `yarn tsc`, `yarn lint`, `yarn test`                         |
| Show the merged configuration | `yarn backstage-cli config:print`                            |
| Build for the image           | `yarn install --immutable && yarn tsc && yarn build:backend` |
| New release                   | `yarn backstage-cli versions:bump`                           |

## 2. Configuration

| Rule                                      | Example                                 |
| :---------------------------------------- | :-------------------------------------- |
| Later files win, variables win over files | `APP_CONFIG_app_baseUrl`                |
| Lists are replaced as a whole             | `catalog.locations`                     |
| Only `frontend` values reach the browser  | `@visibility frontend` in `config.d.ts` |
| Secrets come from outside                 | `${POSTGRES_PASSWORD}`, `$file: ./key`  |

## 3. An entity

```yaml
apiVersion: backstage.io/v1alpha1
kind: Component
metadata:
  name: order-service
  annotations: { backstage.io/techdocs-ref: dir:. }
spec: { type: service, lifecycle: production, owner: group:default/shop, system: web-shop }
```

## 4. Why is my entity …?

| Symptom               | Look at                                                            |
| :-------------------- | :----------------------------------------------------------------- |
| never there           | unprocessed entities, `catalog.rules`, the log                     |
| old                   | red message on its page, then the page of its location and the log |
| back after a deletion | its source still names it                                          |
| suddenly gone         | the source sent a full mutation without it                         |

## 5. Addresses of the backend

| Path                                                   | Purpose              |
| :----------------------------------------------------- | :------------------- |
| `/api/catalog/entities/by-name/component/default/x`    | one entity           |
| `/api/catalog/entities/by-query?filter=kind=component` | a list with pages    |
| `/api/scaffolder/v2/tasks`                             | start and list tasks |
| `/.backstage/health/v1/readiness`                      | is it ready?         |

## 6. A backend plugin

| Need | Service |
| :-- | :-- |
| Routes, caller | `httpRouter`, `httpAuth.credentials(request)` |
| Rights | `permissions.authorize([{ permission, resourceRef }], { credentials })` |
| Data | `database.getClient()` |
| Work on a schedule | `scheduler.scheduleTask({ scope: 'global', … })` |
| Another plugin as myself | `auth.getPluginRequestToken` with `getOwnServiceCredentials()` |
| Another plugin for the user | `auth.getPluginRequestToken` with the credentials of the request |

| Error                 | Status |
| :-------------------- | :----- |
| `InputError`          | 400    |
| `AuthenticationError` | 401    |
| `NotAllowedError`     | 403    |
| `NotFoundError`       | 404    |
| `ConflictError`       | 409    |

## 7. The frontend

| Need                     | Tool                                    |
| :----------------------- | :-------------------------------------- |
| A page                   | `PageBlueprint.make`                    |
| A request with login     | `useApi(fetchApiRef)` and `plugin://…`  |
| A link to another plugin | `createExternalRouteRef`, `useRouteRef` |
| Move or switch off       | `app.extensions` in the configuration   |

## 8. Before production

1. Both `baseUrl` are the public address.
2. The guest login is off, and the resolver uses a stable id.
3. `permission.enabled` is `true`, an own policy is installed instead of `allow-all-policy`, and each external token has `accessRestrictions`.
4. `Template`, `User` and `Group` come only from trusted sources.
5. TechDocs are built in the pipeline and stored in object storage.
6. Plugins × pool × replicas fits the limit of PostgreSQL.
