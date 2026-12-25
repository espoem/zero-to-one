# Backstage glossary

Terms of this track in English and Czech. The English term stands in the Czech column when Czech engineers normally use it.

## 1. What a developer portal does (Module 01)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Developer portal** | **vývojářský portál** | A website where developers find services, owners, documentation and tools. | [Module 01](./modules/01-what-a-developer-portal-does.md#1-formal-definition) |
| **Framework** | _framework_ | Code that you extend to an own application. | [Module 01](./modules/01-what-a-developer-portal-does.md#1-formal-definition) |
| **Plugin** | _plugin_ | A part of the portal with an own function, in the frontend, the backend or both. | [Module 01](./modules/01-what-a-developer-portal-does.md#2-architecture) |
| **Single page application** | **jednostránková aplikace** | A website that loads once and then changes its content by itself. | [Module 01](./modules/01-what-a-developer-portal-does.md#2-architecture) |
| **Source of truth** | **zdroj pravdy** | The place where a fact is maintained. | [Module 01](./modules/01-what-a-developer-portal-does.md#3-what-the-catalog-is-not) |

## 2. Create, run and configure (Module 02)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Monorepo** | _monorepo_ | One repository with several packages. | [Module 02](./modules/02-create-run-and-configure.md#1-formal-definition) |
| **Workspace** | _workspace_ | A package inside of a monorepo that the package manager links with others. | [Module 02](./modules/02-create-run-and-configure.md#1-formal-definition) |
| **Configuration layer** | **vrstva konfigurace** | A file or variable whose values win over earlier ones. | [Module 02](./modules/02-create-run-and-configure.md#3-layers-of-the-configuration) |
| **Configuration visibility** | **viditelnost konfigurace** | The mark that says whether a value may reach the browser. | [Module 02](./modules/02-create-run-and-configure.md#4-what-the-browser-can-see) |
| **Package role** | **role balíčku** | The kind of a package, such as `backend-plugin`. | [Module 02](./modules/02-create-run-and-configure.md#2-work-on-it) |

## 3. The catalog model (Module 03)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Entity** | **entita** | A record of the catalog with kind, metadata and spec. | [Module 03](./modules/03-the-catalog-model.md#1-formal-definition) |
| **Entity reference** | **odkaz na entitu** | The text `kind:namespace/name` that identifies an entity. | [Module 03](./modules/03-the-catalog-model.md#1-formal-definition) |
| **Component** | **komponenta** | A piece of software with own code. | [Module 03](./modules/03-the-catalog-model.md#2-the-kinds) |
| **Resource** | **zdroj** | Something that software needs at run time, such as a database. | [Module 03](./modules/03-the-catalog-model.md#2-the-kinds) |
| **System** | **systém** | Components, APIs and resources that belong together. | [Module 03](./modules/03-the-catalog-model.md#2-the-kinds) |
| **Domain** | **doména** | Systems of one business area. | [Module 03](./modules/03-the-catalog-model.md#2-the-kinds) |
| **Relation** | **vztah** | A directed connection of two entities. | [Module 03](./modules/03-the-catalog-model.md#3-relations) |
| **Annotation** | **anotace** | A key and value that name the thing in another system. | [Module 03](./modules/03-the-catalog-model.md#4-labels-tags-and-annotations) |
| **Label** | **štítek** | A key and value for filters. | [Module 03](./modules/03-the-catalog-model.md#4-labels-tags-and-annotations) |
| **Owner** | **vlastník** | The group that is responsible for an entity. | [Module 03](./modules/03-the-catalog-model.md#5-ownership) |

## 4. The life of an entity (Module 04)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Ingestion** | **načtení do katalogu** | The step that brings raw entities from a source. | [Module 04](./modules/04-the-life-of-an-entity.md#1-formal-definition) |
| **Processing** | **zpracování** | The repeated check and completion of an entity. | [Module 04](./modules/04-the-life-of-an-entity.md#1-formal-definition) |
| **Stitching** | **sestavení entity** | The step that composes the final entity from its data, relations and errors. | [Module 04](./modules/04-the-life-of-an-entity.md#1-formal-definition) |
| **Entity provider** | **poskytovatel entit** | Code that keeps the entities of one source up to date. | [Module 04](./modules/04-the-life-of-an-entity.md#2-two-ways-in) |
| **Location** | **lokace** | An entity that points to other files. | [Module 04](./modules/04-the-life-of-an-entity.md#2-two-ways-in) |
| **Full mutation** | **úplná mutace** | A message with everything that a provider has. What is missing is removed. | [Module 04](./modules/04-the-life-of-an-entity.md#2-two-ways-in) |
| **Orphan** | **osiřelá entita** | An entity that its parent no longer emits. | [Module 04](./modules/04-the-life-of-an-entity.md#4-removal) |
| **Reachability** | **dosažitelnost** | The existence of a way from one node of a graph to another. | [Module 04](./modules/04-the-life-of-an-entity.md#4-removal) |
| **Webhook** | _webhook_ | An HTTP request that a system sends when something happens. | [Module 04](./modules/04-the-life-of-an-entity.md#5-speed-and-freshness) |

## 5. Software templates (Module 05)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Software template** | **softwarová šablona** | A form with steps that create something new. | [Module 05](./modules/05-software-templates.md#1-formal-definition) |
| **Scaffolder** | _scaffolder_ | The backend plugin that runs templates. | [Module 05](./modules/05-software-templates.md#1-formal-definition) |
| **Task** | **úloha** | One run of a template. | [Module 05](./modules/05-software-templates.md#1-formal-definition) |
| **Action** | **akce** | A step of a template as a function with a schema. | [Module 05](./modules/05-software-templates.md#4-an-own-action) |
| **Dry run** | **zkušební běh** | A run that shows the result and changes nothing outside. | [Module 05](./modules/05-software-templates.md#4-an-own-action) |
| **Skeleton** | **kostra projektu** | The files that a template fills in. | [Module 05](./modules/05-software-templates.md#2-values-and-files) |

## 6. TechDocs and search (Module 06)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Docs like code** | **dokumentace jako kód** | Documentation in the repository with the same review as code. | [Module 06](./modules/06-techdocs-and-search.md#1-formal-definition) |
| **Sanitization** | **sanitizace** | The removal of dangerous parts of foreign HTML. | [Module 06](./modules/06-techdocs-and-search.md#3-what-the-reader-protects-from) |
| **Object storage** | **objektové úložiště** | A service that stores files under keys. | [Module 06](./modules/06-techdocs-and-search.md#2-two-ways-to-build) |
| **Collator** | **kolátor** | A part that reads documents for the search index on a schedule. | [Module 06](./modules/06-techdocs-and-search.md#4-search) |
| **Search index** | **vyhledávací index** | A data structure that finds documents by their words. | [Module 06](./modules/06-techdocs-and-search.md#4-search) |

## 7. The backend system (Module 07)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Backend module** | **modul backendu** | Code that extends exactly one backend plugin. | [Module 07](./modules/07-the-backend-system.md#1-formal-definition) |
| **Extension point** | **rozšiřující bod** | An interface that a plugin offers to modules. | [Module 07](./modules/07-the-backend-system.md#1-formal-definition) |
| **Service** | **služba** | A tool that a plugin gets from the backend. | [Module 07](./modules/07-the-backend-system.md#2-services) |
| **Dependency injection** | **vkládání závislostí** | A part receives what it needs instead of creating it. | [Module 07](./modules/07-the-backend-system.md#2-services) |
| **Service credentials** | **přihlašovací údaje služby** | The identity of a plugin that acts for itself. | [Module 07](./modules/07-the-backend-system.md#4-calls-between-plugins) |
| **Discovery** | **vyhledání služby** | Finding the address of a plugin. | [Module 07](./modules/07-the-backend-system.md#2-services) |

## 8. A backend plugin (Module 08)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Scheduler** | **plánovač** | The service that runs tasks at certain times and only once in all instances. | [Module 08](./modules/08-a-backend-plugin.md#3-work-on-a-schedule) |
| **Migration** | **migrace schématu** | A versioned change of the tables. | [Module 08](./modules/08-a-backend-plugin.md#2-data) |
| **Mock** | _mock_ | A substitute for a part in a test. | [Module 08](./modules/08-a-backend-plugin.md#5-tests) |
| **Rejected promise** | **zamítnutý promise** | The result of an async function that ended with an error. | [Module 08](./modules/08-a-backend-plugin.md#4-routes) |

## 9. The frontend system (Module 09)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Extension** | **rozšíření** | A node of the app, such as a page or a card. | [Module 09](./modules/09-the-frontend-system.md#1-formal-definition) |
| **Blueprint** | _blueprint_ | A template for a frequent kind of extension. | [Module 09](./modules/09-the-frontend-system.md#1-formal-definition) |
| **Utility API** | _Utility API_ | A service of the frontend that components get through a reference. | [Module 09](./modules/09-the-frontend-system.md#5-utility-apis) |
| **Route reference** | **odkaz na routu** | An address of a page without a fixed path. | [Module 09](./modules/09-the-frontend-system.md#4-links-between-plugins) |
| **Hook** | _hook_ | A function of React that gives a component state or effects. | [Module 09](./modules/09-the-frontend-system.md#3-components) |
| **Lazy loading** | **líné načítání** | Loading code only when it is needed. | [Module 09](./modules/09-the-frontend-system.md#2-a-page) |
| **Theme** | **téma vzhledu** | The one place for colours, fonts and distances. | [Module 09](./modules/09-the-frontend-system.md#3-components) |

## 10. Login and permissions (Module 10)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Sign-in resolver** | _sign-in resolver_ | The function that maps an account to a user of the catalog. | [Module 10](./modules/10-login-and-permissions.md#1-formal-definition) |
| **Permission policy** | **politika oprávnění** | The function that decides whether somebody may do something. | [Module 10](./modules/10-login-and-permissions.md#3-a-policy) |
| **Conditional decision** | **podmíněné rozhodnutí** | An answer with a rule that the plugin evaluates. | [Module 10](./modules/10-login-and-permissions.md#3-a-policy) |
| **Confused deputy** | **zmatený zástupce** | A program that uses its own rights for a caller who has fewer. | [Module 10](./modules/10-login-and-permissions.md#5-act-for-the-user) |
| **Ownership reference** | **odkaz na vlastnictví** | The user and the groups for which somebody acts. | [Module 10](./modules/10-login-and-permissions.md#1-formal-definition) |

## 11. Deployment and operation (Module 11)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Multi-stage build** | **vícefázové sestavení** | A build of an image in which only the result reaches the last stage. | [Module 11](./modules/11-deployment-and-operation.md#1-formal-definition) |
| **Replica** | **replika** | One of several equal instances. | [Module 11](./modules/11-deployment-and-operation.md#3-operation-in-kubernetes) |
| **Readiness** | **připravenost** | The state in which an instance can answer requests. | [Module 11](./modules/11-deployment-and-operation.md#3-operation-in-kubernetes) |
| **Connection pool** | **fond spojení** | Open connections that requests share. | [Module 11](./modules/11-deployment-and-operation.md#3-operation-in-kubernetes) |
| **Event loop** | **smyčka událostí** | The one loop in which Node.js runs the code of all requests. | [Module 11](./modules/11-deployment-and-operation.md#4-watch-it) |

## 12. Adoption and updates (Module 12)

| English Term | Czech Term | Definition & Context | Primary Reference |
| :-- | :-- | :-- | :-- |
| **Adoption** | **osvojení** | People use something for a real task and return. | [Module 12](./modules/12-adoption-and-updates.md#1-formal-definition) |
| **Scorecard** | **hodnoticí karta** | A set of checks with a result for each service. | [Module 12](./modules/12-adoption-and-updates.md#2-numbers) |
| **Release line** | **vydávací linie** | A series of releases with an own rhythm. | [Module 12](./modules/12-adoption-and-updates.md#3-updates) |
| **Breaking change** | **nekompatibilní změna** | A change that needs work at its users. | [Module 12](./modules/12-adoption-and-updates.md#3-updates) |
| **Model Context Protocol** | _Model Context Protocol_ | A protocol through which AI assistants use tools. | [Module 12](./modules/12-adoption-and-updates.md#5-tools-for-ai-assistants) |
