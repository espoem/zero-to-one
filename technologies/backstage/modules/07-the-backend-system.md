# Module 07: The backend system

The backend is a small container for plugins. It creates services, starts plugins in the right order and connects modules with the plugins that they extend.

## 1. Formal definition

| Building block  | Meaning                                                           |
| :-------------- | :---------------------------------------------------------------- |
| backend         | one process that wires features together                          |
| plugin          | a feature with an id, own routes and an own database              |
| service         | a tool that plugins get: logger, database, scheduler              |
| extension point | an interface that a plugin offers for extensions                  |
| module          | code that extends exactly one plugin through its extension points |

```ts
const backend = createBackend();
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(import('./catalog-module-folders'));
await backend.start();
```

The order of the lines does not matter. The backend first starts all modules of a plugin and then the plugin itself. So an entity provider of a module is known before the catalog begins to work.

## 2. Services

A plugin names what it needs in `deps` and gets it in `init`. This is dependency injection with references instead of names:

| Service                         | Gives                                            |
| :------------------------------ | :----------------------------------------------- |
| `coreServices.logger`           | a log with the name of the plugin                |
| `coreServices.rootConfig`       | the merged configuration                         |
| `coreServices.database`         | a Knex client for the own database               |
| `coreServices.httpRouter`       | routes under `/api/<plugin id>`                  |
| `coreServices.httpAuth`, `auth` | who is calling, and tokens for calls             |
| `coreServices.permissions`      | decisions about rights                           |
| `coreServices.scheduler`        | tasks that run on one of the instances at a time |
| `coreServices.discovery`        | the address of another plugin                    |
| `coreServices.urlReader`        | reads files from Git servers                     |

A service has a scope. `plugin` means: each plugin gets its own instance. `root` means: one for the whole process, such as the configuration.

You can replace a service for the whole backend, for example the logger. A plugin does not notice it.

## 3. Modules and extension points

```ts
export default createBackendModule({
  pluginId: 'catalog',
  moduleId: 'folders',
  register(env) {
    env.registerInit({
      deps: { processing: catalogProcessingExtensionPoint, scheduler: coreServices.scheduler },
      async init({ processing, scheduler }) {
        processing.addEntityProvider(new FolderProvider(/* … */));
      },
    });
  },
});
```

The extension point comes from the package `plugin-catalog-node`, not from the plugin itself. So the module does not depend on the implementation.

| Package                     | Content                                                          |
| :-------------------------- | :--------------------------------------------------------------- |
| `plugin-x-backend`          | the plugin                                                       |
| `plugin-x-node`             | extension points and tools for modules and other backend plugins |
| `plugin-x-backend-module-y` | an extension                                                     |
| `plugin-x-common`           | types and permissions for frontend and backend                   |
| `plugin-x`                  | the frontend plugin                                              |
| `plugin-x-react`            | components and hooks for other frontend plugins                  |

## 4. Calls between plugins

Plugins do not import each other. The scorecard asks the catalog over HTTP, although both run in the same process:

```ts
const credentials = await auth.getOwnServiceCredentials();
const { items } = await catalog.getEntities({}, { credentials });
```

Here, `catalog` is the service `catalogServiceRef`. It finds the address and gets a signed token for the credentials. The class `CatalogClient` instead takes a `token`, which you get from `auth.getPluginRequestToken`. Two sources of credentials are usual:

- `getOwnServiceCredentials()`: the plugin acts for itself, for example in a scheduled task.
- the credentials of the request: the plugin acts for the caller, and the rights of the caller apply. The caller can be a user or another service.

Choosing the first one inside of a request is the usual security error, see [Module 10](10-login-and-permissions.md#5-act-for-the-user).

## 5. Then vs now

**Old backend, until 1.23 the default:** a file for each plugin in `packages/backend/src/plugins`, with a function `createPlugin(env)` and wiring by hand in `index.ts`. **Now:** one line for each feature. The new system is the default since 1.24 (March 2024) and has a stable version 1.0 since 1.31 (September 2024).

Migration: replace one plugin after the other, and convert own ones with `createBackendPlugin`. The core packages no longer support the old form. A new part cannot call an old one, because the support for the old service `tokenManager` was removed in 1.31. The other way still works, when `externalAccess` accepts the old token with `type: legacy`.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The import that took a shortcut**

- **Naive assumption / failure mode:** the plugin imports the database class of the catalog and saves a request.
- **Mechanism and observable signal:** it works until the catalog moves to its own process or changes its tables with a release.
- **Production practice and trade-off:** the client over HTTP. It costs a few milliseconds and survives both changes.

**Case 2: The module without its plugin**

- **Naive assumption / failure mode:** a module extends a plugin that is not installed.
- **Mechanism and observable signal:** the start fails, and the message names the extension point that nobody provides. A module that uses no extension point starts without its plugin and without a message.
- **Production practice and trade-off:** add both lines together. When the backend is split, the module moves with its plugin.

## Expert and Niche Boundary Cases

- **A provider that starts too late — Trigger:** code adds a provider after the start of the catalog. **Observable signal:** its entities never appear. **Blast radius:** this source. **Decision/containment rule:** register in `init` of a module, because modules start before their plugin. Proof: non-executable — the tests of the track register their provider in a module, so they show only the right order and not the late one.
- **A plugin without a mock — Trigger:** a test starts the plugin without its dependencies. **Observable signal:** `startTestBackend` provides mocks for core services. Another service with a default, such as the catalog, starts as a real client and fails only at the first request; one without a default stops the start. **Blast radius:** only the test. **Decision/containment rule:** add a mock for each service that is not a core service. Proof: [`../examples/scorecard.test.ts`](../examples/scorecard.test.ts) › `"an entity without a score is not found"` asserts the answer 404 of a plugin that runs with a mock of the catalog.

## Continuity

- **Previous module:** [Module 06: TechDocs and search](06-techdocs-and-search.md).
- **Next module:** [Module 08: A backend plugin](08-a-backend-plugin.md) builds a complete plugin with these parts.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 7 of 12.
- **Owned here:** [backstage · Module 07 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What is the difference between a plugin and a module?</summary>

A plugin is an own feature. A module extends exactly one plugin through its extension points. See [§1](#1-formal-definition).

</details>

<details><summary>In which order do plugins and modules start?</summary>

The modules of a plugin before the plugin. The order of `add` does not matter. See [§1](#1-formal-definition).

</details>

<details><summary>Why do extension points live in a `-node` package?</summary>

So that a module does not depend on the implementation of the plugin. See [§3](#3-modules-and-extension-points).

</details>

<details><summary>How does a plugin find another one?</summary>

With the discovery service, over HTTP. See [§4](#4-calls-between-plugins).

</details>

<details><summary>What does the scope `plugin` of a service mean?</summary>

Each plugin gets its own instance. See [§2](#2-services).

</details>
