# Module 02: Create, run and configure

An own Backstage is a TypeScript repository with two packages, `app` and `backend`. This module creates it, runs it and explains the configuration, where most first errors happen.

## 1. Formal definition

```bash
npx @backstage/create-app@latest
cd my-portal
yarn start
```

The result is a **monorepo** with Yarn workspaces:

```text
my-portal/
├── app-config.yaml              configuration for development
├── app-config.production.yaml   differences for production
├── backstage.json               the release that you use
├── packages/app/                frontend
├── packages/backend/            backend: a list of plugins
├── plugins/                     your own plugins
└── examples/                    entities and a template to try out
```

`yarn start` runs the frontend at port 3000 and the backend at port 7007. Backstage 1.58 needs Node.js 24 or 26.

The new application is **your** code. A later release does not change it. The [upgrade helper](https://backstage.github.io/upgrade-helper/) shows what has changed in the template since your release.

## 2. Work on it

| Command | Purpose |
| :-- | :-- |
| `yarn start` | frontend and backend with reload |
| `yarn new` | creates a plugin or a module from a template |
| `yarn tsc` | checks the types |
| `yarn test` | runs the tests |
| `yarn lint` | checks the code and forbidden imports between packages |
| `yarn build:backend` | bundles the backend with the frontend for the image |
| `yarn backstage-cli config:print` | shows the merged configuration ; name the files with `--config` |
| `yarn backstage-cli config:check --lax` | checks it against the schemas; `--lax` accepts missing variables, `--strict` finds unknown keys |

The frontend and the backend are different worlds. A package has a role such as `frontend-plugin`, `backend-plugin` or `common-library`. Code that both need belongs in a `-common` package. The linter warns about an import from the backend in the frontend. It is a warning and no error, so let the pipeline fail on warnings with `--max-warnings 0`.

## 3. Layers of the configuration

Several files are merged, a later one over an earlier one:

```bash
node packages/backend --config app-config.yaml --config app-config.production.yaml
```

1. Without the option `--config`, `app-config.yaml` is read, then `app-config.local.yaml`, which is not in Git.
2. With this option, **only** the named files are read.
3. Variables such as `APP_CONFIG_app_baseUrl` win over all files.

Objects are merged deeply. **Lists are replaced as a whole.** So `catalog.locations` in the production file removes all locations of the first file.

Values can come from outside: `${POSTGRES_PASSWORD}` from the environment, `$file: ./key.pem` from a file. When a variable is missing, the value counts as undefined, and the start fails if it is required. A missing file always stops the start.

## 4. What the browser can see

Each configuration value has a **visibility** in a schema: `backend`, `secret` or `frontend`. The default is `backend`. The frontend gets only values with the visibility `frontend`.

```ts
export interface Config {
  scorecard?: {
    /** @visibility frontend */
    minimum?: number;
    /** @visibility secret */
    token?: string;
  };
}
```

The file `config.d.ts` belongs to the package that reads the value, and `package.json` names it in `configSchema`. A value without a schema simply does not arrive in the browser. This looks like an error in your code and is a missing line in the schema.

## 5. First changes

Three changes make the application your own:

1. `organization.name` and the title in `app-config.yaml`.
2. The catalog: remove the examples and add a source, see [Module 04](04-the-life-of-an-entity.md#1-formal-definition).
3. The login: replace the guest by your provider, see [Module 10](10-login-and-permissions.md#2-login).

New projects use an embedded PostgreSQL for development. Older ones used SQLite in memory, where all data are lost at each restart.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The locations that disappeared**

- **Naive assumption / failure mode:** the production file only adds one location to the list.
- **Mechanism and observable signal:** lists are not merged. After the deployment, the catalog holds one location, and all others are removed with their entities.
- **Production practice and trade-off:** repeat the complete list, or define locations only in the file of the environment. `config:print --lax --config app-config.yaml --config app-config.production.yaml` shows the result before the deployment. Without `--config`, it does not read the file for production.

**Case 2: The token in the browser**

- **Naive assumption / failure mode:** a frontend plugin needs a token, so somebody marks it with the visibility `frontend`.
- **Mechanism and observable signal:** each visitor finds it in the page. It is also in the caches of the browsers.
- **Production practice and trade-off:** the token stays in the backend, and a backend plugin calls the other system. This costs a small plugin and allows a check of the rights.

## Expert and Niche Boundary Cases

- **A value that never arrives — Trigger:** a frontend plugin reads a new key, and the value is in the YAML. **Observable signal:** `getOptionalString` returns nothing, without an error. **Blast radius:** the function that depends on it, for all users. **Decision/containment rule:** write a schema with the visibility `frontend`, and name it in `package.json`. Proof: non-executable — the filter works while the frontend is built or served by the app plugin; the tests of this track start without it.
- **A page at another path — Trigger:** the operator moves a page only by configuration. **Observable signal:** the page opens at the new path, and the plugin is unchanged. **Blast radius:** bookmarks of the old path. **Decision/containment rule:** offer paths as configuration and never write them into links in the code. Proof: [`../examples/frontend/scorecard.test.tsx`](../examples/frontend/scorecard.test.tsx) › `"the configuration moves the page without a change of the plugin"` asserts the page at `/quality`.

## Continuity

- **Previous module:** [Module 01: What a developer portal does](01-what-a-developer-portal-does.md).
- **Next module:** [Module 03: The catalog model](03-the-catalog-model.md) fills the catalog with things and relations.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 2 of 12.
- **Owned here:** [backstage · Module 02 §3 Layers of the configuration](#3-layers-of-the-configuration).

## Interview Drill

<details><summary>What does `create-app` give you?</summary>

An own monorepo with `app` and `backend`. It is your code from then on. See [§1](#1-formal-definition).

</details>

<details><summary>Two files define a list with the same key. What is the result?</summary>

The list of the later file. Lists are not merged. See [§3](#3-layers-of-the-configuration).

</details>

<details><summary>A configuration value is undefined in the browser. Why?</summary>

Its visibility is not `frontend`. See [§4](#4-what-the-browser-can-see).

</details>

<details><summary>Which files are read with `--config a.yaml`?</summary>

Only this one, not `app-config.yaml`. See [§3](#3-layers-of-the-configuration).

</details>

<details><summary>Where does code belong that the frontend and the backend need?</summary>

In a package with the ending `-common`. See [§2](#2-work-on-it).

</details>
