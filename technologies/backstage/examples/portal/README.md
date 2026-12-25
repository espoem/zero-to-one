# Demo: a portal without a browser

A complete backend with catalog, templates, permissions and four own extensions. The test uses the same HTTP interface as the frontend.

```bash
mise exec -- npm run demo:e2e
```

```mermaid
sequenceDiagram
    participant U as User ada
    participant S as Scaffolder
    participant F as Folder of repositories
    participant C as Catalog
    participant K as Scorecard
    U->>S: template "new service"
    S->>F: fill the files and publish
    C->>F: the provider reads the folders
    U->>C: find the new component
    K->>C: read entities as a service, on a schedule
    U->>K: read the score
```

| File                                 | Content                                                   |
| :----------------------------------- | :-------------------------------------------------------- |
| [`backend.ts`](backend.ts)           | The list of plugins and modules                           |
| [`app-config.yaml`](app-config.yaml) | The configuration, with guest login as `user:default/ada` |
| `catalog/`                           | Teams, people and the existing systems                    |
| `template/`                          | The software template with its files                      |
| [`portal.test.ts`](portal.test.ts)   | The way of a new service, and what is refused             |

Repositories are folders in a temporary directory, and the database is in memory. So the demo needs no Git server and leaves nothing behind. The portal listens at port 17007 of your own computer, and the guest login is only for this purpose.

## Things to try

1. Add `group:default/platform` to `ownershipEntityRefs` in `app-config.yaml`. Which test fails now, and why is this right?
2. Add a second check to `score.ts`, for example a link to a runbook. Which test tells you that the numbers have changed?
3. Replace the condition in `policy.ts` by `ALLOW`. The test for foreign entities must fail.
