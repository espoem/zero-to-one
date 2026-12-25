# Module 09: The frontend system

The frontend is a tree of extensions. Plugins bring pages, cards and services, and the operator decides by configuration where they appear.

## 1. Formal definition

| Building block | Meaning |
| :-- | :-- |
| app | the root that wires everything |
| extension | a node with a parent, inputs and outputs: a page, a card, an entry of the navigation |
| blueprint | a template for a frequent kind of extension, such as `PageBlueprint` |
| plugin | a group of extensions with an id |
| Utility API | a service for components, such as a client with login |
| route reference | an address without a fixed path |

```mermaid
flowchart TD
    R["app"] --> L["app/routes"]
    R --> N["app/nav"]
    L --> P1["page:catalog"]
    L --> P2["page:scorecard"]
    L --> E["page:catalog/entity"]
    E --> T["entity-content:catalog/overview"]
    T --> C1["entity-card:…"]
```

Each extension has an id such as `page:scorecard`. This id is the handle for the configuration.

## 2. A page

```tsx
const scorecardPage = PageBlueprint.make({
  params: {
    path: '/scorecard',
    title: 'Scorecard',
    routeRef: rootRouteRef,
    loader: async () => {
      const { ScoreCard } = await import('./ScoreCard.tsx');
      return <ScoreCard entityPath="component/default/order-service" />;
    },
  },
});

export default createFrontendPlugin({
  pluginId: 'scorecard',
  extensions: [scorecardPage],
  routes: { root: rootRouteRef },
});
```

The `loader` with `import()` puts the page into an own file that the browser loads only when somebody opens it. A direct import would add it to the first load for everybody.

The operator can move or switch off the page without code:

```yaml
app:
  extensions:
    - page:scorecard: { config: { path: /quality } }
    - page:some-other: false
```

## 3. Components

A component is a function of React that returns a description of what should be visible. React calls it again when its state changes, and changes only the differences in the page.

```tsx
function Counter() {
  const [count, setCount] = useState(0);
  return <button onClick={() => setCount(count + 1)}>{count}</button>;
}
```

- `useState` keeps a value between two calls. Only the setter tells React to render again, `count = count + 1` does not.
- `useEffect(work, [entityPath])` runs after the rendering, and again when a value in the list has changed. Without the list it runs after **each** rendering. If it then sets a state, the requests never end.

The [card](../examples/plugins/scorecard/ScoreCard.tsx) of this track loads the score:

```tsx
const { fetch } = useApi(fetchApiRef);
const response = await fetch(`plugin://scorecard/scores/${entityPath}`);
```

The `fetchApi` adds the token of the user to requests to the backend and turns `plugin://scorecard` into the address of the backend plugin. A plain `fetch` has neither.

Show four states: loading, error, no data and data. Cancel an old request when the entity changes, or a slow answer overwrites the new page.

For the look, new code uses **Backstage UI** (`@backstage/ui`). Older plugins and the objectives of the exam CBA use **Material UI**:

```tsx
import { Card, CardContent, Typography } from '@material-ui/core';

<Card>
  <CardContent>
    <Typography variant="h5">75 percent</Typography>
  </CardContent>
</Card>;
```

`Card` is a framed area, `Typography` formats text, `Grid` arranges areas, `Button` starts an action. Material UI styles a component with `makeStyles` or `sx`, depending on its version. Colours come from the theme (`theme.palette.primary.main`), so that a dark mode works.

## 4. Links between plugins

A plugin does not know the path of another one, because the operator can change it. It uses references:

```tsx
export const rootRouteRef = createRouteRef();
export const entityRouteRef = createExternalRouteRef({
  params: ['namespace', 'kind', 'name'],
  defaultTarget: 'catalog.catalogEntity',
});

const entityLink = useRouteRef(entityRouteRef);
```

Name the external one in `externalRoutes` of the plugin. `useRouteRef` returns a function that takes the parameters, or nothing when the target is not installed. So the component can leave out the link.

A written path such as `/catalog/default/component/x` works until the operator moves the catalog.

## 5. Utility APIs

A Utility API separates a component from its source. A reference names the interface, and an extension brings the implementation:

```ts
export const scoreApiRef = createApiRef<ScoreApi>().with({
  id: 'plugin.scorecard',
  pluginId: 'scorecard',
});

const scoreApi = ApiBlueprint.make({
  params: (defineParams) =>
    defineParams({
      api: scoreApiRef,
      deps: { fetchApi: fetchApiRef },
      factory: ({ fetchApi }) => new ScoreClient(fetchApi),
    }),
});
```

Use it when several components need the same data. For one component, `fetchApi` is enough.

In a test, you replace the API and not the network. The [tests](../examples/frontend/scorecard.test.tsx) start a real app with `renderTestApp` and an own `fetchApi`.

## 6. Then vs now

**Old frontend system:** pages were JSX in `App.tsx` with `<Route path="/scorecard" element={<ScorecardPage />} />`, and the tabs of an entity stood in `EntityPage.tsx`. Each installation of a plugin changed code. **Now:** the plugin brings its extensions, and the operator uses the configuration.

The new system was recommended for all since 1.42 (August 2025), became the default of `create-app` with 1.49 (March 2026) and reached 1.0 with 1.57 (November 2026). `create-app --legacy` still creates the old form.

Migration: the app runs in a mixed form first. Helpers convert old routes and plugins, and then you move one plugin after the other.

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: The answer that came too late**

- **Naive assumption / failure mode:** the card loads its data in `useEffect`.
- **Mechanism and observable signal:** the user clicks quickly from service A to service B. The slow answer for A arrives last, and the page of B shows the score of A.
- **Production practice and trade-off:** ignore an answer when the component has moved on, as the example does with its flag. A library for requests does the same for you.

**Case 2: The start page with nine megabytes**

- **Naive assumption / failure mode:** each plugin is imported at the top.
- **Mechanism and observable signal:** the first visit takes eight seconds, although most people open only the catalog.
- **Production practice and trade-off:** `import()` in each loader. The first click on a page then takes a little longer.

## Expert and Niche Boundary Cases

- **A missing score — Trigger:** the backend answers 404, because the service is new. **Observable signal:** the card says `No score yet`. **Blast radius:** without this state: an error over the whole page. **Decision/containment rule:** treat "no data" as a normal state. Proof: [`../examples/frontend/scorecard.test.tsx`](../examples/frontend/scorecard.test.tsx) › `"a missing score is a message and no crash"` asserts the text for status 404.
- **An address with the token — Trigger:** a component calls the backend with the plain `fetch` of the browser. **Observable signal:** status 401, although the user is logged in. **Blast radius:** this component. **Decision/containment rule:** use `fetchApi` with an address `plugin://…`. Proof: [`../examples/frontend/scorecard.test.tsx`](../examples/frontend/scorecard.test.tsx) › `"the page shows the score from the backend"` asserts the address that the component asked for.

## Continuity

- **Previous module:** [Module 08: A backend plugin](08-a-backend-plugin.md).
- **Next module:** [Module 10: Login and permissions](10-login-and-permissions.md) decides what each user may see and do.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route), stop 9 of 12.
- **Owned here:** [backstage · Module 09 §1 Formal definition](#1-formal-definition).

## Interview Drill

<details><summary>What is an extension?</summary>

A node of the app with a parent, inputs and outputs, such as a page. See [§1](#1-formal-definition).

</details>

<details><summary>Why does a page use `import()` in its loader?</summary>

The browser then loads its code only when the page is opened. See [§2](#2-a-page).

</details>

<details><summary>Why does a plugin not write the path of another plugin?</summary>

The operator can change it. Route references resolve it. See [§4](#4-links-between-plugins).

</details>

<details><summary>What does `fetchApi` do that `fetch` does not?</summary>

It adds the token and finds the address of the backend plugin. See [§3](#3-components).

</details>

<details><summary>How do you move a page without code?</summary>

With `app.extensions` in the configuration. See [§2](#2-a-page).

</details>
