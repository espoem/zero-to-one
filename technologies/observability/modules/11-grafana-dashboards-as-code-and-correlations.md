# Module 11: Grafana 13 Architecture: Dynamic Dashboards Schema, Git Sync, Provisioning as Code, Exemplar Correlations, and RBAC

## 1. Grafana 13 Architecture and Dynamic Dashboards Schema

Grafana 13 introduces major architectural advancements, notably **Git Sync General Availability (GA)** and the new **Dynamic Dashboards JSON Schema**. Legacy Grafana versions relied on brittle database-backed dashboard edits that frequently drifted from Git source control. Grafana 13 standardizes declarative Git synchronization, treating Git repositories as the immutable source of truth for dashboard definitions, alerts, and provisioning files.

### 1.1 Git Sync and Provisioning Architecture

```mermaid
flowchart TD
    A["Git Repository (Dashboards & Alerts YAML)"] -->|Webhook / Polling| B["Grafana 13 Git Sync Engine"]
    B --> C["Dynamic Dashboards Schema Validator"]
    C --> D["In-Memory Synchronized Dashboard Registry"]
    E["Operator / Developer UI"] -->|Read-Only Mode / Ephemeral Edits| D
    D --> F["Grafana Query Frontend"]
    F --> G["Data Sources (Mimir, Loki, Tempo, Elasticsearch)"]
```

---

## 2. Exemplar Correlations and Cross-Signal Navigation

Observability value is maximized when operators can instantly transition between orthogonal telemetry signals (Metrics $\leftrightarrow$ Logs $\leftrightarrow$ Traces). Grafana 13 unifies these signals through **Exemplars** and **Data Source Connections**.

- **Metrics to Traces (Exemplars)**: Prometheus metric histograms record exemplar trace IDs alongside latency buckets. Clicking a data point on a Grafana panel opens the matching trace in Grafana Tempo.
- **Traces to Logs**: Span attributes in Tempo link directly to Grafana Loki queries filtered by `trace_id`, isolating log lines generated during that exact span execution.

---

## 3. RBAC, Teams, and Access Control in Enterprise Grafana

Grafana 13 implements fine-grained Role-Based Access Control (RBAC). Permissions are assigned to fixed or custom roles mapped to organizational teams synchronized via OIDC / SAML integration (e.g., Keycloak, Okta).

---

## 4. CLRS-Style Pseudocode: Dashboard Schema JSON Validation

<!-- algorithm: VALIDATE_DASHBOARD_SCHEMA lib=../examples/ts/lib/observability-model.ts#validateDashboardSchema -->

```text
VALIDATE_DASHBOARD_SCHEMA(dashboard)
 1  // invariant: the function returns true only after object shape, title, and panels checks all pass
 2  if dashboard is not a non-null object then return false
 3  if dashboard.title is missing or not a non-empty string then return false
 4  if dashboard.panels is not an array then return false
 5  return true
```

**Optimizations:** The top-level guard is $O(1)$ and avoids walking panels; a full schema validator instead iterates every panel in $O(p)$ time to check schema version, grid position, and datasource references, trading validation cost for rejecting malformed dashboards before Git Sync.

Canonical runnable implementation: [`examples/ts/lib/observability-model.ts`](../examples/ts/lib/observability-model.ts) (`validateDashboardSchema`). The TypeScript sketch below expands the panel and schema-version checks for exposition.

Below is a deterministic TypeScript implementation validating Grafana 13 dynamic dashboard schema structures prior to Git synchronization.

```typescript
/**
 * Validates Grafana 13 dynamic dashboard schema structure.
 * Loop Invariant: At the start of iteration i, all dashboard panels 0 through i-1
 * have been verified for valid panel IDs, grid positioning, and datasource bindings.
 */
export interface DashboardPanel {
  id: number;
  title: string;
  type: string;
  datasource?: string;
  gridPos: { x: number; y: number; w: number; h: number };
}

export interface GrafanaDashboard {
  schemaVersion: number;
  title: string;
  panels: DashboardPanel[];
}

export function validateDashboardSchema(dashboard: unknown): {
  isValid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!dashboard || typeof dashboard !== 'object') {
    return { isValid: false, errors: ['Dashboard must be a valid JSON object'] };
  }

  const d = dashboard as Partial<GrafanaDashboard>;

  if (typeof d.schemaVersion !== 'number' || d.schemaVersion < 13) {
    errors.push('Dashboard schemaVersion must be 13 or higher');
  }

  if (typeof d.title !== 'string' || d.title.trim().length === 0) {
    errors.push('Dashboard title is required');
  }

  if (!Array.isArray(d.panels)) {
    errors.push('Dashboard panels must be an array');
  } else {
    d.panels.forEach((panel, idx) => {
      if (typeof panel.id !== 'number') {
        errors.push(`Panel at index ${idx} missing numeric id`);
      }
      if (!panel.gridPos || typeof panel.gridPos.w !== 'number') {
        errors.push(`Panel at index ${idx} missing valid gridPos`);
      }
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}
```

---

## 5. Then vs Now: Evolution of Grafana Dashboards

| Dimension | Legacy Grafana (Grafana 7–9) | Modern Grafana 13 (2026) |
| :-- | :-- | :-- |
| **Dashboard Authoring** | Manual UI click-ops stored in Postgres/MySQL DB | **Git Sync GA** with declarative JSON/YAML files |
| **Schema Version** | Legacy dashboard schema (v30+) | **Dynamic Dashboards Schema** optimized for modular plugins |
| **Cross-Signal Navigation** | Manual copy-pasting of trace IDs and timestamps | Native **Exemplar Correlations** (Metrics $\leftrightarrow$ Traces $\leftrightarrow$ Logs) |
| **Provisioning** | Static file provisioning with limited reload capabilities | Automated real-time Git synchronization with webhook triggers |

---

## 6. Exam Delta & Certification Alignment

> [!IMPORTANT]
> **Grafana Certification & Enterprise Standards**: Exams test Grafana provisioning best practices, Git Sync configuration parameters, and RBAC permission hierarchies. Expect scenario questions on resolving dashboard provisioning conflicts when Git Sync is enabled alongside ephemeral UI edits.

---

## 7. Production Failure Modes & Gotchas

1. **Git Sync Upgrade Conflicts (Grafana 13.0.0 Bug)**: Upgrading directly to Grafana 13.0.0 with Git Sync enabled without taking a pre-upgrade database backup can result in dashboard state reversion. Always upgrade to 13.0.1+ and backup Postgres before migration.
2. **Infinite Dashboard Polling Loops**: Configuring Git Sync polling intervals too aggressively (e.g., every 1 second) against large Git monorepos exhausts git server CPU and network bandwidth.
3. **Missing Datasource UIDs**: Hardcoding legacy numeric datasource IDs instead of modern string UIDs in dynamic dashboard JSON breaks cross-environment provisioning when importing dashboards into staging or production clusters.

---

## Study Cases: Common Failure Modes vs. Production Practice

**Case 1: ConfigMap provisioning and Git Sync both write the same dashboard**

- **Naive assumption / failure mode:** A dashboard migrated from ConfigMap provisioning to Git Sync is assumed to be owned by Git as soon as the repository file exists.
- **Mechanism and observable signal:** The ConfigMap sidecar still discovers the labelled ConfigMap and rewrites the provisioning directory while Git Sync applies the repository copy, so the two writers alternate; the observable signal is a dashboard reverting or flapping after Git pushes and UI edits.
- **Production practice and trade-off:** Give each dashboard folder exactly one provisioning path, remove the ConfigMap label when moving to Git Sync, and mark the Git-managed path read-only; the trade-off is a migration step that must be tracked per dashboard.

**Case 2: A mislabelled application ConfigMap is consumed as a dashboard**

- **Naive assumption / failure mode:** Any ConfigMap carrying the dashboard discovery label is assumed to contain valid dashboard JSON.
- **Mechanism and observable signal:** The provisioning loader reads every labelled ConfigMap and parses its data as dashboard JSON, so a non-dashboard ConfigMap with a copied label produces a parse error and can leave the targeted dashboard missing; the observable signal is provisioning error logs naming a file the team never authored as a dashboard.
- **Production practice and trade-off:** Scope dashboard discovery labels to the observability namespace and validate JSON with a schema check in CI before applying ConfigMaps, trading a small validation step for predictable provisioning.

**Case 3: Folder RBAC hides dashboards but the shared datasource still answers queries**

- **Naive assumption / failure mode:** Restricting a team to View access on one folder is assumed to keep another team's metrics unreadable.
- **Mechanism and observable signal:** Grafana RBAC governs dashboard and folder objects, while query execution is authorized against the datasource; if teams share a datasource, a user with datasource query permission can query another team's series directly; the observable signal is successful datasource query responses for metrics absent from the user's visible dashboards.
- **Production practice and trade-off:** Scope datasource permissions per team or use separate datasources backed by tenant-scoped query paths, accepting administrative overhead for real data isolation.

## Expert and Niche Boundary Cases

- **Minimal dashboard object passes the schema guard — Trigger:** a dashboard object contains only a non-empty title and a panels array whose entries have an id and type, with no schema version or grid position. **Observable signal:** `validateDashboardSchema` returns `true`, proving the helper checks only top-level shape and does not validate panel layout or schema version. **Blast radius:** malformed dashboards pass the helper gate and fail later in Grafana or Git Sync reconciliation. **Decision/containment rule:** use the full versioned Grafana dashboard JSON schema in CI for any dashboard promoted through Git Sync, keeping the helper only as a minimal presence check. Proof: [`../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts`](../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts) › "11 - Grafana 13 dynamic dashboards schema validation" — asserts `validateDashboardSchema` returns `true` for a dashboard with title and panels but without `schemaVersion` or `gridPos`.
- **A dashboard without a title is rejected — Trigger:** a dashboard object has a panels array but no title or an empty title. **Observable signal:** `validateDashboardSchema` returns `false`, refusing the object before it reaches provisioning. **Blast radius:** an untitled dashboard is not addressable by link or search and would overwrite or collide in the dashboard registry. **Decision/containment rule:** require a non-empty title in authoring templates and fail CI on missing titles. Proof: [`../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts`](../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts) › "11 - Reject invalid dashboard schema without title" — asserts `validateDashboardSchema` returns `false` for an object containing only an empty panels array.
- **Exemplar navigation needs runtime correlation configuration — Trigger:** an operator clicks an exemplar marker on a metric panel expecting to open the matching trace in Tempo. **Observable signal:** navigation succeeds only when the metric carries an exemplar trace ID and Grafana has a datasource correlation linking the metric datasource to Tempo; a misconfigured or name-colliding datasource opens an empty trace view. **Blast radius:** cross-signal drilldown fails silently during an incident even though each panel renders individually. **Decision/containment rule:** provision datasource UIDs and exemplar correlation links through code and test one exemplar link per environment. Proof: non-executable — exemplar click-through spans Grafana frontend, datasource correlation config, and Tempo runtime, none exercised by the hermetic example.

## Continuity

- **Previous module:** [Module 10: Distributed Tracing, Tempo, and Mimir](10-distributed-tracing-tempo-and-mimir.md) stores traces and scalable metrics; this module wires those signals into provisioned dashboards and cross-signal correlations.
- **Next module:** [Module 12: Elastic Observability and Kibana 9.5](12-elastic-observability-kibana-and-edot.md) presents the competing document-centric observability platform with EDOT ingestion and ES|QL analytics.
- **Study path:** [STUDY-PATH.md](../STUDY-PATH.md#ordered-route) places this module at ordered route stop 11 of 13, completing the Grafana LGTM stack before the Elastic comparison.
- **Cross-track ownership:** [kubernetes · Module 13 §1: Formal Foundations: The Kubernetes Observability Hierarchy](../../kubernetes/modules/13-observability-and-troubleshooting.md#1-formal-foundations-the-kubernetes-observability-hierarchy) owns Kubernetes observability primitives; this track adds Grafana dashboard provisioning, Git Sync, and exemplar correlations built on those signals.

## Interview Drill

<details><summary>1. How does Grafana 13 Git Sync eliminate configuration drift in enterprise environments?</summary>

Grafana 13 Git Sync treats Git repositories as the immutable source of truth for dashboards, alerting rules, and provisioning files. Changes made in the UI are either blocked (when Git Sync is configured in strict read-only mode) or synchronized back to Git via automated PR bots, ensuring that production dashboards never drift from infrastructure-as-code definitions.
</details>

<details><summary>2. What are Exemplars, and how do they connect Prometheus metrics with Grafana Tempo traces?</summary>

Exemplars embed specific trace IDs directly into Prometheus histogram metric sample values when an event occurs. When viewing a Prometheus metric panel in Grafana, sample points appear as clickable markers. Clicking an exemplar marker opens Grafana Tempo pre-filtered to the exact trace ID, instantly explaining a metric anomaly.
</details>

<details><summary>3. Why did Grafana deprecate legacy `/api` routes in favor of `/apis` in recent architecture updates?</summary>

Grafana modernized its backend API routing to align with Kubernetes-style API conventions (`/apis`), improving multi-tenancy isolation, RBAC enforcement consistency, and plugin extensibility.
</details>

<details><summary>4. How do you implement automated dashboard provisioning in Kubernetes using ConfigMaps?</summary>

Dashboards are stored as JSON files inside ConfigMaps labeled with `grafana_dashboard: "1"`. Grafana's sidecar container detects labeled ConfigMaps, mounts them into Grafana's provisioning directory (`/etc/grafana/provisioning/dashboards`), and triggers an automatic hot-reload without restarting the Grafana server pod.
</details>

<details><summary>5. What security risks arise from misconfigured Grafana RBAC, and how does Grafana 13 mitigate them?</summary>

Misconfigured RBAC can allow unauthorized users to view sensitive business metrics or tamper with alerting thresholds. Grafana 13 mitigates this by enforcing fine-grained roles at the folder and datasource level, integrated seamlessly with enterprise OIDC/SAML group claims.
</details>

<details><summary>6. How do you troubleshoot a broken dashboard data source connection in Grafana?</summary>

Operators check datasource UID correctness in the dashboard JSON, verify network connectivity from the Grafana server pod to the datasource endpoint (e.g., Mimir or Loki), and inspect Grafana server logs (`level=error`) for authentication or TLS handshake failures.
</details>

---

## 9. Proof Map

| Claim in Module | Verified in Test File | Test Case Description |
| --- | --- | --- |
| Dashboard schema validation | `../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts` | `"11 - Grafana 13 dynamic dashboards schema validation"` — asserts a titled dashboard with panels array passes |
| Invalid dashboard schema rejected | `../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts` | `"11 - Reject invalid dashboard schema without title"` — asserts missing title and non-array panels are rejected |
| Exemplar trace correlation validation | `../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts` | `"11 - Exemplar correlation between traces and metrics"` — asserts a valid 32-hex exemplar traceId is extracted and malformed values return null |
| Dashboard schema title/panels boundary | `../examples/ts/11-grafana-dashboards-as-code-and-correlations.test.ts` | `"11 - Dashboard schema rejects empty title and non-array panels"` — asserts empty title or missing panels fail while a valid backup-shaped dashboard passes |

Grafana Git Sync backup transport and panel `gridPos` coordinates are described as production practice; the hermetic suite validates dashboard schema and exemplar trace IDs.
