# Module 05: Software templates

A template asks a few questions and then does the work that a new service needs: files, repository, pipeline, catalog entry. The best way becomes the easiest one.

## 1. Formal definition

A **template** is an entity with three parts: `parameters` (a form as JSON Schema), `steps` (actions in order) and `output` (links at the end). The backend plugin that runs it is the **scaffolder**.

```yaml
apiVersion: scaffolder.backstage.io/v1beta3
kind: Template
metadata: { name: new-service, title: New service }
spec:
  owner: platform
  type: service
  parameters:
    - title: Service
      required: [name, owner]
      properties:
        name: { type: string, title: Name, pattern: '^[a-z][a-z0-9-]{1,40}$' }
        owner: { type: string, title: Owner, ui:field: OwnerPicker }
  steps:
    - id: fetch
      name: Fill the skeleton
      action: fetch:template
      input:
        url: ./content
        values: { name: '${{ parameters.name }}', owner: '${{ parameters.owner }}' }
    - id: publish
      name: Publish
      action: publish:github
      input: { repoUrl: 'github.com?owner=example&repo=${{ parameters.name }}' }
    - id: register
      name: Register
      action: catalog:register
      input:
        repoContentsUrl: ${{ steps.publish.output.repoContentsUrl }}
        catalogInfoPath: /catalog-info.yaml
```

Each run is a **task** with an own empty folder, the workspace. The steps share it.

## 2. Values and files

`${{ … }}` is an expression in the syntax of the template language Nunjucks. In the template file, `parameters`, `steps`, `secrets` and `user` are available. In the files that `fetch:template` fills, only `values` exist, and only the ones that you passed.

```text
content/catalog-info.yaml        name: ${{ values.name }}
content/${{ values.name }}/      names of files and folders are filled too
```

The text `${{ }}` also occurs in workflows of GitHub Actions. Name such files in `copyWithoutTemplating`, or they are changed.

`if: ${{ parameters.withDatabase }}` runs a step only when the value is true, and `each` repeats it.

## 3. Input is foreign text

The form checks the input in the browser, and the backend checks it again against the same schema. So write strict patterns. A name becomes a folder, a repository and an address.

Passwords belong in a field with `ui:field: Secret` and are read with `secrets.name`. A normal parameter is stored with the task and visible to others.

Templates run with the rights of the backend, which can often create repositories in the whole organization. Allow the kind `Template` only from a location that few people can change:

```yaml
catalog:
  rules:
    - allow: [Component, API, Resource, System, Location]
  locations:
    - type: url
      target: https://git.example.com/platform/templates/blob/main/all.yaml
      rules: [{ allow: [Template, Location] }]
```

The rules of a location replace the common ones. `Location` is needed when `all.yaml` only lists other files. The rules decide who may bring a template, and not who may start it; for this, use the permissions of the scaffolder.

## 4. An own action

An action is a function with a schema. The [one of this track](../examples/plugins/scaffolder-module-shop/publish-folder.ts) publishes the workspace into a folder:

```ts
createTemplateAction({
  id: 'shop:publish:folder',
  supportsDryRun: true,
  schema: { input: { name: (z) => z.string().regex(/^[a-z][a-z0-9-]{1,40}$/) } },
  async handler(ctx) {
    const target = resolveSafeChildPath(root, ctx.input.name);
    if (existsSync(target)) throw new ConflictError(`${ctx.input.name} already exists`);
    if (ctx.isDryRun) return;
    cpSync(ctx.workspacePath, target, { recursive: true });
  },
});
```

Three rules: stay inside of the folder with `resolveSafeChildPath`, check before you change something, and support the dry run, so that authors can test a template in the editor of the portal.

With `scaffolder.taskRecovery.enabled: true`, a task continues after a crash behind its last completed step. The files of the workspace survive only with `scaffolder.taskRecovery.workspaceProvider`, for example `database`; without it, the next step may miss the files of the earlier ones. The interrupted step runs again, so an action has to be safe when it runs twice. The action above is not: its second run stops with a conflict. It also copies synchronously, which is fine for a small folder and would block all plugins with a large one.

## 5. After the first day

A template creates a copy. Later corrections of the template do not reach the services that already exist. Three answers:

- Keep little in the copy. Pipelines, base images and settings live in shared packages with a version.
- Offer a second template that changes existing repositories with a pull request.
- Send changes to all repositories with a tool for updates such as Renovate.

Measure how many people finish a template, and how long the first deployment takes afterwards. A template that ends with ten manual steps has not solved the problem.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The half service**

- **Naive assumption / failure mode:** the task failed at step 4, so the user starts it again.
- **Mechanism and observable signal:** the repository exists since step 3. The second run fails already there, and somebody deletes it by hand.
- **Production practice and trade-off:** check everything that can fail before the first change, and make steps repeatable. A cleanup step is possible, but deleting repositories automatically is dangerous.

**Case 2: The template with forty questions**

- **Naive assumption / failure mode:** more options serve more teams.
- **Mechanism and observable signal:** people do not know the answers and choose anything. Two thirds stop at the second page.
- **Production practice and trade-off:** ask only what the computer cannot find out, and decide the rest. A few teams with special needs then do more by hand.

## Expert and Niche Boundary Cases

- **A name with a path — Trigger:** the input is `../outside`. **Observable signal:** the action stops with an error, and no file is written. **Blast radius:** without the check: files of the backend. **Decision/containment rule:** `resolveSafeChildPath` in the action, in addition to the pattern of the form. Proof: [`../examples/publish-folder.test.ts`](../examples/publish-folder.test.ts) › `"a name cannot leave the folder of the repositories"` asserts the error and the missing folder.
- **Input past the form — Trigger:** a script calls the API of the scaffolder without the form. **Observable signal:** the answer is 400, and no task exists. **Blast radius:** none. **Decision/containment rule:** write the rules into the schema and not into a component of the form. Proof: [`../examples/portal/portal.test.ts`](../examples/portal/portal.test.ts) › `"wrong input is refused before a step runs"` asserts the refused request.
- **A dry run that publishes — Trigger:** an author tries a template in the editor, and an own action ignores `isDryRun`. **Observable signal:** a real repository appears. **Blast radius:** other systems, with each attempt. **Decision/containment rule:** set `supportsDryRun` only when the action checks the flag. Proof: [`../examples/publish-folder.test.ts`](../examples/publish-folder.test.ts) › `"a dry run publishes nothing"` asserts the output without a new folder.

## Continuity

- **Previous module:** [Module 04: The life of an entity](04-the-life-of-an-entity.md).
- **Next module:** [Module 06: TechDocs and search](06-techdocs-and-search.md) adds documentation to the new service.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 5 of 12.
- **Owned here:** [backstage · Module 05 §3 Input is foreign text](#3-input-is-foreign-text).

## Interview Drill

<details><summary>Which three parts has a template?</summary>

Parameters, steps and output. See [§1](#1-formal-definition).

</details>

<details><summary>Which variables exist in a skeleton file?</summary>

Only `values`, as they were passed to `fetch:template`. See [§2](#2-values-and-files).

</details>

<details><summary>Where does a password of a form belong?</summary>

In a secret field, read with `secrets`. See [§3](#3-input-is-foreign-text).

</details>

<details><summary>Why should not everybody be able to register templates?</summary>

They run on the backend with its rights. See [§3](#3-input-is-foreign-text).

</details>

<details><summary>A template was corrected. What happens to existing services?</summary>

Nothing, because they are copies. See [§5](#5-after-the-first-day).

</details>
