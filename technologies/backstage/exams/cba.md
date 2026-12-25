# CBA: question bank

60 original questions for the exam Certified Backstage Associate, distributed by the weights of its public domains: 15, 13, 13 and 19 questions. None of them comes from a real exam. The exam itself uses multiple choice only.

Terms in the answers are explained in the [glossary](../GLOSSARY.md).

## Questions

### Q-CBA-001 · Backstage Development Workflow · difficulty 1 · single

Which command creates a new Backstage application?

- A) `npm install backstage`
- B) `yarn new --select frontend-plugin`
- C) `npx @backstage/create-app@latest`
- D) `docker run backstage/backstage`

<details><summary>Answer</summary>

**C.** The command creates a monorepo that belongs to you.

- Why not A: Backstage is a set of packages and no single one with this name.
- Why not B: It creates a plugin in an existing application.
- Why not D: It starts a foreign image and gives you no code.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#1-formal-definition), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-002 · Backstage Development Workflow · difficulty 1 · single

You start a fresh application with `yarn start`. Where are the frontend and the backend?

- A) Both at port 7007
- B) Frontend at port 80, backend at port 443
- C) Frontend at port 7007, backend at port 3000
- D) Frontend at port 3000, backend at port 7007

<details><summary>Answer</summary>

**D.** In development, two processes run. In production, the backend also serves the frontend.

- Why not A: This is the case only for the built image.
- Why not B: Normal users may not open these ports.
- Why not C: It is the other way round.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#1-formal-definition), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-003 · Backstage Development Workflow · difficulty 1 · multi

Which two packages has a new application under `packages/`?

- A) `app`
- B) `backend`
- C) `catalog`
- D) `database`

<details><summary>Answer</summary>

**A,B.** `app` is the frontend, `backend` the server.

- Why not C: The catalog is a plugin that is installed as a dependency.
- Why not D: The database is an external system.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#1-formal-definition), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-004 · Backstage Development Workflow · difficulty 1 · single

Which command checks the types of the whole repository?

- A) `yarn lint`
- B) `yarn start`
- C) `yarn build:backend`
- D) `yarn tsc`

<details><summary>Answer</summary>

**D.** The bundler only removes the types. The check is an own step, also in the pipeline.

- Why not A: It checks rules of style and imports.
- Why not B: It translates without a check of the types.
- Why not C: It bundles the code, and types must be checked before.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#2-work-on-it), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-005 · Backstage Development Workflow · difficulty 2 · scenario

`yarn start` works, but the pipeline fails in the step `yarn tsc`. What is the reason?

- A) The development server does not check types, so the error was there all the time
- B) The pipeline uses another language
- C) `yarn tsc` needs a running database
- D) The browser has cached the old code

<details><summary>Answer</summary>

**A.** Run `yarn tsc` before you push, or keep `yarn tsc --watch` open.

- Why not B: It is the same code.
- Why not C: It reads only files.
- Why not D: The pipeline has no browser.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#2-work-on-it), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-006 · Backstage Development Workflow · difficulty 2 · single

You want to add a library to the backend only. What do you do?

- A) Add it to the root `package.json`
- B) Name it in `app-config.yaml`
- C) Add it to `packages/backend/package.json`, for example with `yarn --cwd packages/backend add`
- D) Copy it into `node_modules`

<details><summary>Answer</summary>

**C.** In a workspace, each package names its own dependencies.

- Why not A: This is for tools of the whole repository.
- Why not B: The configuration installs nothing.
- Why not D: The next installation removes it.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#2-work-on-it), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-007 · Backstage Development Workflow · difficulty 2 · single

What does `yarn install --immutable` do in a pipeline?

- A) It installs without a network
- B) It fails when `yarn.lock` would have to change
- C) It updates all packages to the newest version
- D) It makes the folder read-only

<details><summary>Answer</summary>

**B.** So the pipeline builds exactly the versions that you tested.

- Why not A: It still downloads packages.
- Why not C: It does the opposite.
- Why not D: The word concerns the lock file.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#1-formal-definition), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-008 · Backstage Development Workflow · difficulty 2 · scenario

A frontend plugin imports a function from a package with the role `backend-plugin`. What happens?

- A) Backstage creates an API for it
- B) Nothing, this is the recommended way
- C) The function runs on the server
- D) The linter warns about a mixed import

<details><summary>Answer</summary>

**D.** Code for both sides belongs in a package with the ending `-common`.

- Why not A: You have to write an API yourself.
- Why not B: The browser would get code that needs Node.js.
- Why not C: An import never changes the place of the execution.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#2-work-on-it), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-009 · Backstage Development Workflow · difficulty 1 · single

How do you create a new plugin in the repository?

- A) `npx @backstage/create-app`
- B) `yarn new`
- C) `yarn add plugin`
- D) `git submodule add`

<details><summary>Answer</summary>

**B.** The command asks for the kind and creates the folder, tests and dependencies.

- Why not A: It creates a whole application.
- Why not C: It installs a package with the name `plugin`.
- Why not D: It only connects a foreign repository.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#2-work-on-it), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-010 · Backstage Development Workflow · difficulty 2 · single

Where do you store a personal token for development, so that it does not get into Git?

- A) In `app-config.yaml`
- B) In `packages/app/src`
- C) In `app-config.local.yaml` or in an environment variable
- D) In `backstage.json`

<details><summary>Answer</summary>

**C.** The template lists the local file in `.gitignore`.

- Why not A: This file is in the repository.
- Why not B: Everything there reaches the browser.
- Why not D: It holds only the release.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#3-layers-of-the-configuration), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-011 · Backstage Development Workflow · difficulty 3 · scenario

You build the backend on a laptop and copy the result into an image with another version of Node.js. The container ends at the start with an error of a compiled module. What helps?

- A) The production packages are installed inside of the image, for its system and version of Node.js
- B) More memory for the container
- C) `yarn lint --fix`
- D) Another port

<details><summary>Answer</summary>

**A.** Compiled packages fit one version of Node.js and one platform.

- Why not B: The module does not fit the version.
- Why not C: The source code is right.
- Why not D: The process ends before it listens.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#1-formal-definition), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-012 · Backstage Development Workflow · difficulty 2 · single

What is the right order for the image with the host build?

- A) `docker image build`, `yarn build:backend`, `yarn tsc`, `yarn install --immutable`
- B) `yarn build:backend`, `yarn install --immutable`, `docker image build`, `yarn tsc`
- C) Only `docker image build`, because the Dockerfile compiles everything
- D) `yarn install --immutable`, `yarn tsc`, `yarn build:backend`, `docker image build`

<details><summary>Answer</summary>

**D.** The Dockerfile in `packages/backend` copies the bundles into the image.

- Why not A: The image needs the result of the other steps.
- Why not B: The build needs the packages.
- Why not C: The Dockerfile of the host build copies finished bundles.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#1-formal-definition), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-013 · Backstage Development Workflow · difficulty 1 · single

Which command raises all Backstage packages to a new release?

- A) `yarn tsc --build`
- B) `yarn backstage-cli versions:bump`
- C) `yarn upgrade-interactive @backstage/core`
- D) `npx @backstage/create-app --upgrade`

<details><summary>Answer</summary>

**B.** The packages of one release were tested together.

- Why not A: It checks types.
- Why not C: It raises one package, which may then be newer than the core.
- Why not D: This option does not exist.
- Ref: [modules/12-adoption-and-updates.md](../modules/12-adoption-and-updates.md#3-updates), https://backstage.io/docs/getting-started/keeping-backstage-updated

</details>

### Q-CBA-014 · Backstage Development Workflow · difficulty 2 · scenario

You raised the packages, but a new file from the template is missing in your application. Why?

- A) Files of an existing application are your code, and the command does not change them
- B) The file is only for new operating systems
- C) The update failed
- D) You have to start `yarn install` a second time

<details><summary>Answer</summary>

**A.** The upgrade helper shows the difference between two releases of the template.

- Why not B: The template has no such limit.
- Why not C: It changes only versions.
- Why not D: The installation does not create files of the template.
- Ref: [modules/12-adoption-and-updates.md](../modules/12-adoption-and-updates.md#3-updates), https://backstage.io/docs/getting-started/keeping-backstage-updated

</details>

### Q-CBA-015 · Backstage Development Workflow · difficulty 3 · multi

Which two statements about tests of a backend plugin are true?

- A) A test needs a running PostgreSQL
- B) `startTestBackend` starts real routes with mocks of the core services
- C) A test can replace the catalog with `catalogServiceMock`
- D) Only the frontend can be tested without a browser

<details><summary>Answer</summary>

**B,C.** Such a test takes less than a second and finds errors of status codes and rights, when the test sets the denied result itself.

- Why not A: A database in memory is used by default.
- Why not D: Both can.
- Ref: [modules/08-a-backend-plugin.md](../modules/08-a-backend-plugin.md#5-tests), https://backstage.io/docs/backend-system/building-plugins-and-modules/index

</details>

### Q-CBA-016 · Backstage Infrastructure · difficulty 1 · single

What is Backstage?

- A) A framework for building a developer portal
- B) A tool that deploys containers
- C) A service that you rent from the CNCF
- D) A Git server

<details><summary>Answer</summary>

**A.** You create an own application from its packages.

- Why not B: It can show deployments but does not replace such a tool.
- Why not C: You run it yourself.
- Why not D: It reads from one.
- Ref: [modules/01-what-a-developer-portal-does.md](../modules/01-what-a-developer-portal-does.md#1-formal-definition), https://backstage.io/docs/overview/architecture-overview

</details>

### Q-CBA-017 · Backstage Infrastructure · difficulty 1 · single

Where does the frontend run?

- A) In a container for each user
- B) In PostgreSQL
- C) In the pipeline
- D) In the browser of the user

<details><summary>Answer</summary>

**D.** It is a single page application and talks to the backend over HTTP.

- Why not A: All users load the same files.
- Why not B: The database stores data.
- Why not C: The pipeline only builds it.
- Ref: [modules/01-what-a-developer-portal-does.md](../modules/01-what-a-developer-portal-does.md#2-architecture), https://backstage.io/docs/overview/architecture-overview

</details>

### Q-CBA-018 · Backstage Infrastructure · difficulty 2 · scenario

A plugin must call a system with a secret key. Where does the call belong?

- A) In a React component
- B) In the catalog as an annotation
- C) In a backend plugin
- D) In `app.title`

<details><summary>Answer</summary>

**C.** The frontend holds no secrets.

- Why not A: Each visitor could read the key.
- Why not B: Everybody who sees the entity could read it.
- Why not D: This is a text for the page.
- Ref: [modules/01-what-a-developer-portal-does.md](../modules/01-what-a-developer-portal-does.md#2-architecture), https://backstage.io/docs/overview/architecture-overview

</details>

### Q-CBA-019 · Backstage Infrastructure · difficulty 2 · single

How do two backend plugins exchange data?

- A) Through the browser
- B) Through a shared table
- C) Over HTTP
- D) Through global variables

<details><summary>Answer</summary>

**C.** So a plugin can move into its own process later.

- Why not A: The user is not involved.
- Why not B: Each plugin has an own logical database.
- Why not D: A plugin may run in another process.
- Ref: [modules/01-what-a-developer-portal-does.md](../modules/01-what-a-developer-portal-does.md#2-architecture), https://backstage.io/docs/overview/architecture-overview

</details>

### Q-CBA-020 · Backstage Infrastructure · difficulty 1 · single

Which configuration has the highest priority?

- A) The schema of the plugin
- B) Variables that begin with `APP_CONFIG_`
- C) `app-config.yaml`
- D) The first file after `--config`

<details><summary>Answer</summary>

**B.** The order is: earlier files, later files, environment variables.

- Why not A: A schema checks values and does not set them.
- Why not C: Later files win over it.
- Why not D: The last one wins.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#3-layers-of-the-configuration), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-021 · Backstage Infrastructure · difficulty 3 · scenario

`app-config.yaml` has five entries in `catalog.locations`, and `app-config.production.yaml` has one. Both files are loaded in this order. How many locations exist?

- A) One
- B) Six
- C) None, because the start fails
- D) Five

<details><summary>Answer</summary>

**A.** Only objects are merged deeply.

- Why not B: Lists are replaced and not merged.
- Why not C: Both files are valid.
- Why not D: The later file wins.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#3-layers-of-the-configuration), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-022 · Backstage Infrastructure · difficulty 2 · scenario

After the deployment, the page loads, but each request goes to `http://localhost:7007`. What is wrong?

- A) The image is too old
- B) Backstage works only on localhost
- C) The database is empty
- D) `backend.baseUrl` still has the value for development

<details><summary>Answer</summary>

**D.** `app.baseUrl` and `backend.baseUrl` must be the addresses that the browser uses.

- Why not A: The address is a setting.
- Why not B: It works with every address.
- Why not C: The address of the requests does not come from it.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#2-configuration-for-production), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-023 · Backstage Infrastructure · difficulty 1 · single

Which database is recommended for production?

- A) PostgreSQL
- B) Redis
- C) A file in the image
- D) SQLite in memory

<details><summary>Answer</summary>

**A.** Each plugin gets an own logical database there.

- Why not B: It can be the cache but not the database.
- Why not C: An image does not change.
- Why not D: All data are lost at a restart.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#2-configuration-for-production), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-024 · Backstage Infrastructure · difficulty 3 · scenario

The user of the database may not create databases. Backstage stops at the start. Which setting helps?

- A) `listen: 5432`
- B) `pluginDivisionMode: schema`
- C) `client: better-sqlite3`
- D) `permission.enabled: false`

<details><summary>Answer</summary>

**B.** Each plugin then gets a schema in one existing database.

- Why not A: This is the port of the backend.
- Why not C: This gives up the PostgreSQL.
- Why not D: It concerns the rights of users.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#2-configuration-for-production), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-025 · Backstage Infrastructure · difficulty 2 · single

What must be shared so that three replicas of the backend work together?

- A) One session in the memory
- B) A disk with the source code
- C) The PostgreSQL database
- D) Nothing, each replica has its own data

<details><summary>Answer</summary>

**C.** The catalog and the scheduler share their work through the database.

- Why not A: The login is a signed token and needs no session.
- Why not B: Each image has the code.
- Why not D: They would show different catalogs.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#3-operation-in-kubernetes), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-026 · Backstage Infrastructure · difficulty 2 · multi

Which two choices do not fit several replicas?

- A) Object storage for TechDocs
- B) Search with Lunr
- C) PostgreSQL
- D) TechDocs built and stored on the local disk

<details><summary>Answer</summary>

**B,D.** Each instance then has its own index and its own files.

- Why not A: All replicas read the same files.
- Why not C: All replicas use it together.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#3-operation-in-kubernetes), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-027 · Backstage Infrastructure · difficulty 2 · single

A value has no schema. Where is it visible?

- A) Only in the browser
- B) In the backend and the browser
- C) Only in the backend
- D) Nowhere, the start fails

<details><summary>Answer</summary>

**C.** The default visibility is `backend`.

- Why not A: The browser does not get it.
- Why not B: The frontend gets only values with the visibility `frontend`.
- Why not D: Unknown values are allowed.
- Ref: [modules/02-create-run-and-configure.md](../modules/02-create-run-and-configure.md#4-what-the-browser-can-see), https://backstage.io/docs/conf/writing

</details>

### Q-CBA-028 · Backstage Infrastructure · difficulty 3 · scenario

One plugin parses large files in a request. During this time, the login of all users hangs. Why?

- A) The login waits for the table of the plugin
- B) The browser allows only one request
- C) The parser has blocked the port of PostgreSQL
- D) All plugins share one thread of Node.js

<details><summary>Answer</summary>

**D.** Move such work into a worker thread or an own backend. A scheduled task runs in the same thread and does not help.

- Why not A: Each plugin has an own database.
- Why not B: It opens several.
- Why not C: A parser opens no port.
- Ref: [modules/11-deployment-and-operation.md](../modules/11-deployment-and-operation.md#4-watch-it), https://backstage.io/docs/deployment/docker

</details>

### Q-CBA-029 · Backstage Catalog · difficulty 1 · single

What does `component:default/order-service` name?

- A) Kind, namespace and name of an entity
- B) Host, port and path
- C) Repository, branch and file
- D) Owner, system and service

<details><summary>Answer</summary>

**A.** This text is the entity reference.

- Why not B: It is no network address.
- Why not C: This is an address of a source.
- Why not D: These are relations.
- Ref: [modules/03-the-catalog-model.md](../modules/03-the-catalog-model.md#1-formal-definition), https://backstage.io/docs/features/software-catalog/descriptor-format

</details>

### Q-CBA-030 · Backstage Catalog · difficulty 1 · single

Which kind describes a database that a service needs?

- A) Domain
- B) Resource
- C) Component
- D) Location

<details><summary>Answer</summary>

**B.** A resource is something that software needs at run time.

- Why not A: This groups systems of a business area.
- Why not C: This is software with own code.
- Why not D: This points to other files.
- Ref: [modules/03-the-catalog-model.md](../modules/03-the-catalog-model.md#2-the-kinds), https://backstage.io/docs/features/software-catalog/descriptor-format

</details>

### Q-CBA-031 · Backstage Catalog · difficulty 2 · multi

Which two fields in `spec` does every component need?

- A) `owner`
- B) `system`
- C) `dependsOn`
- D) `type`

<details><summary>Answer</summary>

**A,D.** The third required field is `lifecycle`.

- Why not B: It is optional.
- Why not C: It is optional.
- Ref: [modules/03-the-catalog-model.md](../modules/03-the-catalog-model.md#1-formal-definition), https://backstage.io/docs/features/software-catalog/descriptor-format

</details>

### Q-CBA-032 · Backstage Catalog · difficulty 2 · single

What are annotations for?

- A) They replace the owner
- B) They are comments for people
- C) They name the thing in another system, so that a plugin finds it
- D) They store passwords

<details><summary>Answer</summary>

**C.** An example is `github.com/project-slug`.

- Why not A: The owner is a field in `spec`.
- Why not B: Plugins read them.
- Why not D: Everybody who sees the entity can read them.
- Ref: [modules/03-the-catalog-model.md](../modules/03-the-catalog-model.md#4-labels-tags-and-annotations), https://backstage.io/docs/features/software-catalog/descriptor-format

</details>

### Q-CBA-033 · Backstage Catalog · difficulty 2 · scenario

The tab for the documentation stays empty for one service. Its Markdown files are in the repository. What do you check first?

- A) The label `docs`
- B) The kind `Domain`
- C) The annotation `backstage.io/techdocs-ref`
- D) The colour of the theme

<details><summary>Answer</summary>

**C.** Without the annotation, TechDocs does not know where the documentation is.

- Why not A: TechDocs does not read labels.
- Why not B: It groups systems.
- Why not D: It does not hide a page.
- Ref: [modules/03-the-catalog-model.md](../modules/03-the-catalog-model.md#4-labels-tags-and-annotations), https://backstage.io/docs/features/software-catalog/descriptor-format

</details>

### Q-CBA-034 · Backstage Catalog · difficulty 1 · single

How does a person register one existing repository by hand?

- A) With a restart of the backend
- B) With the address of its `catalog-info.yaml` in the form for import
- C) With a new plugin
- D) With an SQL command

<details><summary>Answer</summary>

**B.** This creates a location in the catalog.

- Why not A: A restart reads only configured sources.
- Why not C: It is not needed for one file.
- Why not D: The database belongs to the plugin.
- Ref: [modules/04-the-life-of-an-entity.md](../modules/04-the-life-of-an-entity.md#2-two-ways-in), https://backstage.io/docs/features/software-catalog/life-of-an-entity

</details>

### Q-CBA-035 · Backstage Catalog · difficulty 2 · scenario

Two hundred repositories should appear by themselves, and deleted ones should disappear. What fits?

- A) An entity provider for the Git server
- B) Two hundred registered locations
- C) A cron job that restarts the backend
- D) A list in `README.md`

<details><summary>Answer</summary>

**A.** A provider reads the whole organization and removes what is missing.

- Why not B: Each new one needs a manual step.
- Why not C: A restart finds no new repositories.
- Why not D: The catalog does not read it.
- Ref: [modules/04-the-life-of-an-entity.md](../modules/04-the-life-of-an-entity.md#2-two-ways-in), https://backstage.io/docs/features/software-catalog/life-of-an-entity

</details>

### Q-CBA-036 · Backstage Catalog · difficulty 2 · single

What is the right order for the way of an entity?

- A) Stitching, ingestion, processing
- B) Processing, stitching, ingestion
- C) Ingestion, stitching, processing
- D) Ingestion, processing, stitching

<details><summary>Answer</summary>

**D.** All three run in the background.

- Why not A: Stitching is the last step.
- Why not B: Ingestion brings the raw entity first.
- Why not C: Stitching needs the relations of the processing.
- Ref: [modules/04-the-life-of-an-entity.md](../modules/04-the-life-of-an-entity.md#1-formal-definition), https://backstage.io/docs/features/software-catalog/life-of-an-entity

</details>

### Q-CBA-037 · Backstage Catalog · difficulty 3 · scenario

A team changed the owner in its file an hour ago. The catalog shows the old one, and the page has a red message. What happened?

- A) The owner can never be changed
- B) The database is full
- C) The catalog reads files only once
- D) The new version is invalid, and the last good one stays

<details><summary>Answer</summary>

**D.** The message names the error. After the correction, the new version appears.

- Why not A: It is a normal field.
- Why not B: Other changes would fail too.
- Why not C: It repeats the processing.
- Ref: [modules/04-the-life-of-an-entity.md](../modules/04-the-life-of-an-entity.md#3-errors-keep-the-last-good-state), https://backstage.io/docs/features/software-catalog/life-of-an-entity

</details>

### Q-CBA-038 · Backstage Catalog · difficulty 2 · scenario

A new file was registered, and the entity does not appear at all. Where do you look?

- A) In `yarn.lock`
- B) At the unprocessed entities or in the log of the catalog errors
- C) At the page of the entity
- D) In the theme

<details><summary>Answer</summary>

**B.** An entity that was never valid is not visible in the normal list.

- Why not A: It lists packages.
- Why not C: It does not exist yet.
- Why not D: It only changes the look.
- Ref: [modules/04-the-life-of-an-entity.md](../modules/04-the-life-of-an-entity.md#3-errors-keep-the-last-good-state), https://backstage.io/docs/features/software-catalog/life-of-an-entity

</details>

### Q-CBA-039 · Backstage Catalog · difficulty 2 · scenario

You delete an entity in the portal. After some minutes, it is back. Why?

- A) Its source still names it
- B) The permission was missing
- C) Entities cannot be deleted
- D) The browser has a cache

<details><summary>Answer</summary>

**A.** Remove the file or the location.

- Why not B: Then the deletion would have failed.
- Why not C: Without a source, it stays away.
- Why not D: Other users see it as well.
- Ref: [modules/04-the-life-of-an-entity.md](../modules/04-the-life-of-an-entity.md#4-removal), https://backstage.io/docs/features/software-catalog/life-of-an-entity

</details>

### Q-CBA-040 · Backstage Catalog · difficulty 2 · single

A component has `owner: shop`, and this group does not exist. What does the catalog do?

- A) It uses the group of the last user
- B) It creates the group
- C) It accepts the entity with a relation to a missing target
- D) It refuses the entity

<details><summary>Answer</summary>

**C.** Check for such owners regularly.

- Why not A: There is no such rule.
- Why not B: Groups come from their own source.
- Why not D: A target may come later.
- Ref: [modules/03-the-catalog-model.md](../modules/03-the-catalog-model.md#3-relations), https://backstage.io/docs/features/software-catalog/descriptor-format

</details>

### Q-CBA-041 · Backstage Catalog · difficulty 3 · scenario

Users register an entity of the kind `Template` from their own repository, and it is refused. Which setting is the reason?

- A) `techdocs.builder`
- B) `app.extensions`
- C) `catalog.rules`
- D) `backend.cors`

<details><summary>Answer</summary>

**C.** The rules say which kinds a source may bring. Templates run on the backend, so the limit is right.

- Why not A: It concerns the documentation.
- Why not B: It concerns the frontend.
- Why not D: It concerns requests from browsers.
- Ref: [modules/05-software-templates.md](../modules/05-software-templates.md#3-input-is-foreign-text), https://backstage.io/docs/features/software-templates/writing-templates

</details>

### Q-CBA-042 · Customizing Backstage · difficulty 1 · single

What is the difference between a frontend plugin and a backend plugin?

- A) The first one is written in Python
- B) The first one is for users, the second one for administrators
- C) There is none
- D) The first one brings pages and components, the second one routes and data on the server

<details><summary>Answer</summary>

**D.** Many functions have both, connected over HTTP.

- Why not A: Both are TypeScript.
- Why not B: The rights do not depend on it.
- Why not C: They run at different places.
- Ref: [modules/01-what-a-developer-portal-does.md](../modules/01-what-a-developer-portal-does.md#2-architecture), https://backstage.io/docs/overview/architecture-overview

</details>

### Q-CBA-043 · Customizing Backstage · difficulty 1 · scenario

A plugin only shows a fixed list of links. Which parts does it need?

- A) Only a backend plugin
- B) Only a frontend plugin
- C) An own database
- D) A frontend and a backend plugin

<details><summary>Answer</summary>

**B.** A backend is needed for secrets, stored data and work on a schedule.

- Why not A: Then nothing is visible.
- Why not C: The list is part of the code.
- Why not D: There is no data to store and no secret.
- Ref: [modules/01-what-a-developer-portal-does.md](../modules/01-what-a-developer-portal-does.md#2-architecture), https://backstage.io/docs/overview/architecture-overview

</details>

### Q-CBA-044 · Customizing Backstage · difficulty 2 · single

What is a backend module?

- A) Code that extends one plugin through its extension points
- B) A file of the configuration
- C) A second process
- D) A page of the frontend

<details><summary>Answer</summary>

**A.** An example is a new entity provider for the catalog.

- Why not B: The configuration is YAML.
- Why not C: A module runs in the process of its plugin.
- Why not D: Pages are extensions.
- Ref: [modules/07-the-backend-system.md](../modules/07-the-backend-system.md#1-formal-definition), https://backstage.io/docs/backend-system/architecture/index

</details>

### Q-CBA-045 · Customizing Backstage · difficulty 1 · single

How do you install a backend plugin?

- A) Name it in `catalog-info.yaml`
- B) Copy its files into `packages/app`
- C) Install it with `apt` in the image
- D) Add the package and `backend.add(import(...))` in `packages/backend/src/index.ts`

<details><summary>Answer</summary>

**D.** The backend finds the order of the start itself.

- Why not A: This file describes software.
- Why not B: This is the frontend.
- Why not C: It is a package of npm.
- Ref: [modules/07-the-backend-system.md](../modules/07-the-backend-system.md#1-formal-definition), https://backstage.io/docs/backend-system/architecture/index

</details>

### Q-CBA-046 · Customizing Backstage · difficulty 2 · scenario

An installed page of a plugin should have the path `/quality` instead of `/scorecard`. What do you do in the new frontend system?

- A) Change the code in `node_modules`
- B) Rename the package
- C) Set the path at the extension in `app.extensions`
- D) Create a copy of the plugin

<details><summary>Answer</summary>

**C.** Each extension has an id such as `page:scorecard`.

- Why not A: The next installation removes it.
- Why not B: The name does not decide about the path.
- Why not D: You would have to update it for ever.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#2-a-page), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-047 · Customizing Backstage · difficulty 2 · single

What did you change in the old frontend system to add the page of a plugin?

- A) A `<Route>` in `packages/app/src/App.tsx`
- B) The Dockerfile
- C) The file `catalog-info.yaml`
- D) A row in the database

<details><summary>Answer</summary>

**A.** The new system finds pages through extensions.

- Why not B: It only builds.
- Why not C: It describes software.
- Why not D: Routes were code.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#6-then-vs-now), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-048 · Customizing Backstage · difficulty 1 · single

What does a React component return?

- A) An SQL query
- B) A description of what should be visible
- C) A new process
- D) A finished image

<details><summary>Answer</summary>

**B.** React compares the new description with the last one and changes the difference in the page.

- Why not A: Components run in the browser.
- Why not C: It is a function.
- Why not D: The browser draws.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#3-components), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-049 · Customizing Backstage · difficulty 2 · scenario

A component has `let [count, setCount] = useState(0)`. You write `count = count + 1`, and the page does not change. Why?

- A) `useState` works only in the backend
- B) The page has to be loaded again
- C) Only the setter function tells React to render again
- D) Numbers cannot be a state

<details><summary>Answer</summary>

**C.** Use `setCount(count + 1)`.

- Why not A: It is a hook of React.
- Why not B: The setter is enough.
- Why not D: Every value can.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#3-components), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-050 · Customizing Backstage · difficulty 3 · scenario

`useEffect` loads data and has no list of dependencies. After each answer, the component sets a state. What happens?

- A) The effect runs after each rendering, so the requests never end
- B) The effect runs once
- C) The effect never runs
- D) React refuses the code

<details><summary>Answer</summary>

**A.** Name the values that the request depends on, for example the entity.

- Why not B: This needs an empty list.
- Why not C: Without a list it runs always.
- Why not D: It is valid.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#3-components), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-051 · Customizing Backstage · difficulty 1 · single

Which component of Material UI is a framed area for content?

- A) `Button`
- B) `Typography`
- C) `Grid`
- D) `Card`

<details><summary>Answer</summary>

**D.** `CardHeader` and `CardContent` are typical parts of it.

- Why not A: It starts an action.
- Why not B: It formats text.
- Why not C: It arranges areas.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#3-components), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-052 · Customizing Backstage · difficulty 2 · single

A colour should fit the light and the dark mode. Where does it come from in Material UI?

- A) From `app-config.yaml`
- B) From the theme, for example `theme.palette.primary.main`
- C) From the entity
- D) From a fixed value such as `#1976d2`

<details><summary>Answer</summary>

**B.** The theme is the one place for colours, distances and fonts.

- Why not A: It has no palette for components.
- Why not C: It describes software.
- Why not D: It stays the same in both modes.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#3-components), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-053 · Customizing Backstage · difficulty 2 · multi

Which two things does the `fetchApi` of Backstage do?

- A) It stores the answers in PostgreSQL
- B) It finds the address of `plugin://…`
- C) It adds the token of the user
- D) It checks the permission

<details><summary>Answer</summary>

**B,C.** So a component needs neither a fixed address nor an own login.

- Why not A: The browser has no access to it.
- Why not D: The backend does this.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#3-components), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-054 · Customizing Backstage · difficulty 2 · scenario

Your component links to `/catalog/default/component/shop`. In one company, the link is broken. Why?

- A) Links work only for owners
- B) React cannot create links
- C) The entity has no label
- D) The operator has moved the page of the catalog

<details><summary>Answer</summary>

**D.** Use a route reference instead of a written path.

- Why not A: A link has no owner.
- Why not B: It can.
- Why not C: Labels do not decide about paths.
- Ref: [modules/09-the-frontend-system.md](../modules/09-the-frontend-system.md#4-links-between-plugins), https://backstage.io/docs/frontend-system/architecture/index

</details>

### Q-CBA-055 · Customizing Backstage · difficulty 2 · single

Which status does a route of a backend plugin return to a caller without a login?

- A) 401
- B) 200
- C) 404
- D) 500

<details><summary>Answer</summary>

**A.** An open route must be named with `addAuthPolicy`.

- Why not B: Routes are closed by default.
- Why not C: The check comes before the search.
- Why not D: This is no error of the server.
- Ref: [modules/08-a-backend-plugin.md](../modules/08-a-backend-plugin.md#4-routes), https://backstage.io/docs/backend-system/building-plugins-and-modules/index

</details>

### Q-CBA-056 · Customizing Backstage · difficulty 2 · single

A backend plugin should do its work once each hour, although three replicas run. What do you use?

- A) `setInterval`
- B) An effect in React
- C) A step in the Dockerfile
- D) The scheduler service with the scope `global`

<details><summary>Answer</summary>

**D.** The lock for the task is in the database.

- Why not A: It runs in each replica.
- Why not B: It runs only while somebody looks.
- Why not C: It runs only at the build.
- Ref: [modules/08-a-backend-plugin.md](../modules/08-a-backend-plugin.md#3-work-on-a-schedule), https://backstage.io/docs/backend-system/building-plugins-and-modules/index

</details>

### Q-CBA-057 · Customizing Backstage · difficulty 3 · scenario

An own route uses the router of Express 4. An async function throws an error, and the browser waits for ever. What is missing?

- A) A label at the entity
- B) A longer timeout
- C) A router that handles rejected promises, such as `express-promise-router`
- D) A second replica

<details><summary>Answer</summary>

**C.** Express 4 does not notice a rejected promise.

- Why not A: It has no influence.
- Why not B: The answer would never come.
- Why not D: It would hang in the same way.
- Ref: [modules/08-a-backend-plugin.md](../modules/08-a-backend-plugin.md#4-routes), https://backstage.io/docs/backend-system/building-plugins-and-modules/index

</details>

### Q-CBA-058 · Customizing Backstage · difficulty 2 · single

How do you add an own step to software templates?

- A) With a shell script in `catalog-info.yaml`
- B) With a custom action in a module of the scaffolder
- C) With a React component
- D) With a new kind of entity

<details><summary>Answer</summary>

**B.** `createTemplateAction` names the id, the schema and the function.

- Why not A: The file runs nothing.
- Why not C: A step runs on the backend.
- Why not D: A kind describes things.
- Ref: [modules/05-software-templates.md](../modules/05-software-templates.md#4-an-own-action), https://backstage.io/docs/features/software-templates/writing-templates

</details>

### Q-CBA-059 · Customizing Backstage · difficulty 2 · scenario

The button for deletion is hidden for normal users. A script with the token of such a user deletes an entity. What is missing?

- A) A policy that the backend checks
- B) A longer token
- C) Another theme
- D) A second hidden button

<details><summary>Answer</summary>

**A.** The frontend cannot protect data.

- Why not B: The length gives no rights.
- Why not C: It only changes the look.
- Why not D: The script needs no button.
- Ref: [modules/10-login-and-permissions.md](../modules/10-login-and-permissions.md#4-conditions-and-lists), https://backstage.io/docs/permissions/overview

</details>

### Q-CBA-060 · Customizing Backstage · difficulty 3 · scenario

Users may delete only entities of their own groups. Which decision does the policy return?

- A) A conditional one with the rule `isEntityOwner`
- B) `DENY` for all
- C) `ALLOW` for all
- D) None, because the catalog knows this by itself

<details><summary>Answer</summary>

**A.** The policy does not know the entity. The catalog evaluates the condition.

- Why not B: Then owners cannot delete either.
- Why not C: Then everybody deletes everything.
- Why not D: Without permissions, all logged-in users may delete.
- Ref: [modules/10-login-and-permissions.md](../modules/10-login-and-permissions.md#3-a-policy), https://backstage.io/docs/permissions/overview

</details>

## Mock exam

The page of the exam names 90 minutes and no number of questions. This mock uses all 60 questions in **90 minutes**, without help. **Scoring:** one point for each question; a question with two right answers counts only when both are right. The passing score is not on the page. Take 45 points (75 percent) as your goal.

| Points | What to do next |
| :-- | :-- |
| 54–60 | You are ready. Repeat only the wrong ones |
| 45–53 | Read the modules of the weakest domain and repeat it |
| below 45 | Work through [Modules 02 to 04](../STUDY-PATH.md) and 07 to 09 with the examples again |

### Scoring key

| Question ID | Domain                         | Type     | Difficulty | Answer |
| :---------- | :----------------------------- | :------- | :--------- | :----- |
| Q-CBA-001   | Backstage Development Workflow | single   | 1          | C      |
| Q-CBA-002   | Backstage Development Workflow | single   | 1          | D      |
| Q-CBA-003   | Backstage Development Workflow | multi    | 1          | A,B    |
| Q-CBA-004   | Backstage Development Workflow | single   | 1          | D      |
| Q-CBA-005   | Backstage Development Workflow | scenario | 2          | A      |
| Q-CBA-006   | Backstage Development Workflow | single   | 2          | C      |
| Q-CBA-007   | Backstage Development Workflow | single   | 2          | B      |
| Q-CBA-008   | Backstage Development Workflow | scenario | 2          | D      |
| Q-CBA-009   | Backstage Development Workflow | single   | 1          | B      |
| Q-CBA-010   | Backstage Development Workflow | single   | 2          | C      |
| Q-CBA-011   | Backstage Development Workflow | scenario | 3          | A      |
| Q-CBA-012   | Backstage Development Workflow | single   | 2          | D      |
| Q-CBA-013   | Backstage Development Workflow | single   | 1          | B      |
| Q-CBA-014   | Backstage Development Workflow | scenario | 2          | A      |
| Q-CBA-015   | Backstage Development Workflow | multi    | 3          | B,C    |
| Q-CBA-016   | Backstage Infrastructure       | single   | 1          | A      |
| Q-CBA-017   | Backstage Infrastructure       | single   | 1          | D      |
| Q-CBA-018   | Backstage Infrastructure       | scenario | 2          | C      |
| Q-CBA-019   | Backstage Infrastructure       | single   | 2          | C      |
| Q-CBA-020   | Backstage Infrastructure       | single   | 1          | B      |
| Q-CBA-021   | Backstage Infrastructure       | scenario | 3          | A      |
| Q-CBA-022   | Backstage Infrastructure       | scenario | 2          | D      |
| Q-CBA-023   | Backstage Infrastructure       | single   | 1          | A      |
| Q-CBA-024   | Backstage Infrastructure       | scenario | 3          | B      |
| Q-CBA-025   | Backstage Infrastructure       | single   | 2          | C      |
| Q-CBA-026   | Backstage Infrastructure       | multi    | 2          | B,D    |
| Q-CBA-027   | Backstage Infrastructure       | single   | 2          | C      |
| Q-CBA-028   | Backstage Infrastructure       | scenario | 3          | D      |
| Q-CBA-029   | Backstage Catalog              | single   | 1          | A      |
| Q-CBA-030   | Backstage Catalog              | single   | 1          | B      |
| Q-CBA-031   | Backstage Catalog              | multi    | 2          | A,D    |
| Q-CBA-032   | Backstage Catalog              | single   | 2          | C      |
| Q-CBA-033   | Backstage Catalog              | scenario | 2          | C      |
| Q-CBA-034   | Backstage Catalog              | single   | 1          | B      |
| Q-CBA-035   | Backstage Catalog              | scenario | 2          | A      |
| Q-CBA-036   | Backstage Catalog              | single   | 2          | D      |
| Q-CBA-037   | Backstage Catalog              | scenario | 3          | D      |
| Q-CBA-038   | Backstage Catalog              | scenario | 2          | B      |
| Q-CBA-039   | Backstage Catalog              | scenario | 2          | A      |
| Q-CBA-040   | Backstage Catalog              | single   | 2          | C      |
| Q-CBA-041   | Backstage Catalog              | scenario | 3          | C      |
| Q-CBA-042   | Customizing Backstage          | single   | 1          | D      |
| Q-CBA-043   | Customizing Backstage          | scenario | 1          | B      |
| Q-CBA-044   | Customizing Backstage          | single   | 2          | A      |
| Q-CBA-045   | Customizing Backstage          | single   | 1          | D      |
| Q-CBA-046   | Customizing Backstage          | scenario | 2          | C      |
| Q-CBA-047   | Customizing Backstage          | single   | 2          | A      |
| Q-CBA-048   | Customizing Backstage          | single   | 1          | B      |
| Q-CBA-049   | Customizing Backstage          | scenario | 2          | C      |
| Q-CBA-050   | Customizing Backstage          | scenario | 3          | A      |
| Q-CBA-051   | Customizing Backstage          | single   | 1          | D      |
| Q-CBA-052   | Customizing Backstage          | single   | 2          | B      |
| Q-CBA-053   | Customizing Backstage          | multi    | 2          | B,C    |
| Q-CBA-054   | Customizing Backstage          | scenario | 2          | D      |
| Q-CBA-055   | Customizing Backstage          | single   | 2          | A      |
| Q-CBA-056   | Customizing Backstage          | single   | 2          | D      |
| Q-CBA-057   | Customizing Backstage          | scenario | 3          | C      |
| Q-CBA-058   | Customizing Backstage          | single   | 2          | B      |
| Q-CBA-059   | Customizing Backstage          | scenario | 2          | A      |
| Q-CBA-060   | Customizing Backstage          | scenario | 3          | A      |
