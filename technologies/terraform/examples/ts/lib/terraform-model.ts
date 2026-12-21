// Comprehensive Terraform & OpenTofu Domain Model, Execution Engine, and Invariant Verifier.

// ============================================================================
// 1. Three-Valued Kleene Logic & Unknown Value Propagation ("Known After Apply")
// ============================================================================

export const UNKNOWN_SYMBOL: unique symbol = Symbol.for('terraform.unknown');

export interface UnknownValue {
  readonly [UNKNOWN_SYMBOL]: true;
  readonly description?: string;
  readonly origin?: string;
}

export function createUnknown(description?: string, origin?: string): UnknownValue {
  return Object.freeze({
    [UNKNOWN_SYMBOL]: true as const,
    description: description ?? 'Value known only after apply',
    origin,
  });
}

export function isUnknown(value: unknown): value is UnknownValue {
  return typeof value === 'object' && value !== null && UNKNOWN_SYMBOL in value;
}

export type KleeneBool = boolean | UnknownValue;

export function kleeneAnd(a: KleeneBool, b: KleeneBool): KleeneBool {
  if (a === false || b === false) return false;
  if (isUnknown(a) || isUnknown(b)) return createUnknown('Kleene AND with unknown');
  return a && b;
}

export function kleeneOr(a: KleeneBool, b: KleeneBool): KleeneBool {
  if (a === true || b === true) return true;
  if (isUnknown(a) || isUnknown(b)) return createUnknown('Kleene OR with unknown');
  return a || b;
}

export function kleeneNot(a: KleeneBool): KleeneBool {
  if (isUnknown(a)) return createUnknown('Kleene NOT of unknown');
  return !a;
}

// ============================================================================
// 2. HCL Type System & Structural Type Checker
// ============================================================================

export type PrimitiveType = 'string' | 'number' | 'bool';

export type HclType =
  | PrimitiveType
  | 'any'
  | { kind: 'list'; elem: HclType }
  | { kind: 'set'; elem: HclType }
  | { kind: 'map'; elem: HclType }
  | { kind: 'tuple'; elems: HclType[] }
  | {
      kind: 'object';
      attributes: Record<
        string,
        {
          type: HclType;
          optional?: boolean;
          default?: unknown;
        }
      >;
    };

export interface TypeCheckResult {
  valid: boolean;
  coercedValue?: unknown;
  error?: string;
}

export function typeCheck(value: unknown, targetType: HclType): TypeCheckResult {
  if (isUnknown(value)) {
    return { valid: true, coercedValue: value };
  }

  if (targetType === 'any') {
    return { valid: true, coercedValue: value };
  }

  if (targetType === 'string') {
    if (typeof value === 'string') return { valid: true, coercedValue: value };
    if (typeof value === 'number' || typeof value === 'boolean') {
      return { valid: true, coercedValue: String(value) };
    }
    return { valid: false, error: `Expected string, got ${typeof value}` };
  }

  if (targetType === 'number') {
    if (typeof value === 'number' && !Number.isNaN(value))
      return { valid: true, coercedValue: value };
    if (typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value))) {
      return { valid: true, coercedValue: Number(value) };
    }
    return { valid: false, error: `Expected number, got ${typeof value}` };
  }

  if (targetType === 'bool') {
    if (typeof value === 'boolean') return { valid: true, coercedValue: value };
    if (value === 'true') return { valid: true, coercedValue: true };
    if (value === 'false') return { valid: true, coercedValue: false };
    return { valid: false, error: `Expected bool, got ${typeof value}` };
  }

  if (targetType.kind === 'list') {
    if (!Array.isArray(value)) return { valid: false, error: `Expected list, got ${typeof value}` };
    const coerced: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const elemRes = typeCheck(value[i], targetType.elem);
      if (!elemRes.valid) {
        return { valid: false, error: `List element at index ${i}: ${elemRes.error}` };
      }
      coerced.push(elemRes.coercedValue);
    }
    return { valid: true, coercedValue: coerced };
  }

  if (targetType.kind === 'set') {
    if (!Array.isArray(value) && !(value instanceof Set)) {
      return { valid: false, error: `Expected set, got ${typeof value}` };
    }
    const arr = Array.isArray(value) ? value : Array.from(value);
    const coerced: unknown[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < arr.length; i++) {
      const elemRes = typeCheck(arr[i], targetType.elem);
      if (!elemRes.valid) {
        return { valid: false, error: `Set element at index ${i}: ${elemRes.error}` };
      }
      const key = JSON.stringify(elemRes.coercedValue);
      if (!seen.has(key)) {
        seen.add(key);
        coerced.push(elemRes.coercedValue);
      }
    }
    return { valid: true, coercedValue: coerced };
  }

  if (targetType.kind === 'map') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { valid: false, error: `Expected map, got ${typeof value}` };
    }
    const coerced: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const elemRes = typeCheck(v, targetType.elem);
      if (!elemRes.valid) {
        return { valid: false, error: `Map key '${k}': ${elemRes.error}` };
      }
      coerced[k] = elemRes.coercedValue;
    }
    return { valid: true, coercedValue: coerced };
  }

  if (targetType.kind === 'tuple') {
    if (!Array.isArray(value))
      return { valid: false, error: `Expected tuple, got ${typeof value}` };
    if (value.length !== targetType.elems.length) {
      return {
        valid: false,
        error: `Expected tuple of length ${targetType.elems.length}, got ${value.length}`,
      };
    }
    const coerced: unknown[] = [];
    for (let i = 0; i < value.length; i++) {
      const elemRes = typeCheck(value[i], targetType.elems[i]!);
      if (!elemRes.valid) {
        return { valid: false, error: `Tuple element ${i}: ${elemRes.error}` };
      }
      coerced.push(elemRes.coercedValue);
    }
    return { valid: true, coercedValue: coerced };
  }

  if (targetType.kind === 'object') {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      return { valid: false, error: `Expected object, got ${typeof value}` };
    }
    const src = value as Record<string, unknown>;
    const coerced: Record<string, unknown> = {};

    for (const [attrName, attrSpec] of Object.entries(targetType.attributes)) {
      if (attrName in src) {
        const checkRes = typeCheck(src[attrName], attrSpec.type);
        if (!checkRes.valid) {
          return { valid: false, error: `Attribute '${attrName}': ${checkRes.error}` };
        }
        coerced[attrName] = checkRes.coercedValue;
      } else if (attrSpec.optional) {
        coerced[attrName] = attrSpec.default !== undefined ? attrSpec.default : null;
      } else {
        return { valid: false, error: `Missing required attribute '${attrName}'` };
      }
    }
    return { valid: true, coercedValue: coerced };
  }

  return { valid: false, error: 'Unknown type specification' };
}

// ============================================================================
// 3. DAG Builder, Cycle Detection, Topological Sort & Transitive Reduction
// ============================================================================

export type NodeType = 'provider' | 'resource' | 'data' | 'variable' | 'output' | 'local' | 'check';

export interface GraphNode {
  id: string;
  type: NodeType;
  address: string;
  metadata?: Record<string, unknown>;
}

export class CycleError extends Error {
  readonly cyclePath: string[];
  constructor(cyclePath: string[]) {
    super(`Dependency cycle detected: ${cyclePath.join(' -> ')}`);
    this.cyclePath = cyclePath;
    this.name = 'CycleError';
  }
}

export class DependencyGraph {
  private nodes = new Map<string, GraphNode>();
  // Edges: fromNode -> set of toNodes (meaning fromNode depends on toNode; toNode must execute first)
  private dependencies = new Map<string, Set<string>>();
  // Reverse: toNode -> set of fromNodes (dependents)
  private dependents = new Map<string, Set<string>>();

  addNode(node: GraphNode): void {
    this.nodes.set(node.id, node);
    if (!this.dependencies.has(node.id)) this.dependencies.set(node.id, new Set());
    if (!this.dependents.has(node.id)) this.dependents.set(node.id, new Set());
  }

  getNode(id: string): GraphNode | undefined {
    return this.nodes.get(id);
  }

  getAllNodes(): GraphNode[] {
    return Array.from(this.nodes.values());
  }

  addEdge(fromId: string, toId: string): void {
    if (!this.nodes.has(fromId) || !this.nodes.has(toId)) {
      throw new Error(`Cannot add edge: node '${fromId}' or '${toId}' does not exist`);
    }
    this.dependencies.get(fromId)!.add(toId);
    this.dependents.get(toId)!.add(fromId);
  }

  removeEdge(fromId: string, toId: string): void {
    this.dependencies.get(fromId)?.delete(toId);
    this.dependents.get(toId)?.delete(fromId);
  }

  getDependencies(id: string): Set<string> {
    return new Set(this.dependencies.get(id) ?? []);
  }

  getDependents(id: string): Set<string> {
    return new Set(this.dependents.get(id) ?? []);
  }

  /**
   * Tarjan's strongly connected components or DFS cycle detector.
   */
  detectCycles(): string[][] {
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const parentMap = new Map<string, string>();
    const cycles: string[][] = [];

    const dfs = (curr: string) => {
      visited.add(curr);
      recStack.add(curr);

      const neighbors = this.dependencies.get(curr) ?? new Set();
      for (const next of neighbors) {
        if (!visited.has(next)) {
          parentMap.set(next, curr);
          dfs(next);
        } else if (recStack.has(next)) {
          // Cycle found
          const cycle: string[] = [next];
          let p: string | undefined = curr;
          while (p && p !== next) {
            cycle.push(p);
            p = parentMap.get(p);
          }
          cycle.push(next);
          cycle.reverse();
          cycles.push(cycle);
        }
      }
      recStack.delete(curr);
    };

    for (const nodeId of this.nodes.keys()) {
      if (!visited.has(nodeId)) {
        dfs(nodeId);
      }
    }

    return cycles;
  }

  /**
   * Topological sort (Kahn's algorithm).
   * Returns nodes in execution order (dependencies first, dependents last).
   */
  topologicalSort(): string[] {
    const cycles = this.detectCycles();
    if (cycles.length > 0) {
      throw new CycleError(cycles[0]!);
    }

    // In-degree for topological order where dependency runs before dependent:
    // A depends on B means B must run before A.
    // So edge is B -> A in execution order graph.
    const inDegree = new Map<string, number>();
    for (const nodeId of this.nodes.keys()) {
      inDegree.set(nodeId, 0);
    }

    for (const [fromNode, deps] of this.dependencies.entries()) {
      // fromNode depends on deps. So each dep must finish before fromNode.
      // Thus fromNode has inDegree = number of dependencies.
      inDegree.set(fromNode, deps.size);
    }

    const queue: string[] = [];
    for (const [nodeId, deg] of inDegree.entries()) {
      if (deg === 0) {
        queue.push(nodeId);
      }
    }

    const order: string[] = [];
    while (queue.length > 0) {
      // Deterministic sort order among ready nodes
      queue.sort();
      const curr = queue.shift()!;
      order.push(curr);

      const dependents = this.dependents.get(curr) ?? new Set();
      for (const dep of dependents) {
        const newDeg = (inDegree.get(dep) ?? 1) - 1;
        inDegree.set(dep, newDeg);
        if (newDeg === 0) {
          queue.push(dep);
        }
      }
    }

    if (order.length !== this.nodes.size) {
      throw new Error('Graph contains unresolved cycles');
    }

    return order;
  }

  /**
   * Transitive reduction of a DAG:
   * If there is an edge u -> w and an alternate directed path u -> ... -> w of length >= 2,
   * remove edge u -> w.
   */
  transitiveReduction(): DependencyGraph {
    const reduced = new DependencyGraph();
    for (const node of this.nodes.values()) {
      reduced.addNode({ ...node });
    }

    // Precompute reachability using Floyd-Warshall or BFS
    const nodeIds = Array.from(this.nodes.keys());
    const isReachable = (start: string, end: string, skipEdge: [string, string]): boolean => {
      const q = [start];
      const visited = new Set<string>([start]);
      while (q.length > 0) {
        const u = q.shift()!;
        if (u === end) return true;
        for (const v of this.dependencies.get(u) ?? []) {
          if (u === skipEdge[0] && v === skipEdge[1]) continue;
          if (!visited.has(v)) {
            visited.add(v);
            q.push(v);
          }
        }
      }
      return false;
    };

    for (const u of nodeIds) {
      for (const v of this.dependencies.get(u) ?? []) {
        // Check if v is still reachable from u via path not using direct edge u -> v
        if (!isReachable(u, v, [u, v])) {
          reduced.addEdge(u, v);
        }
      }
    }

    return reduced;
  }

  /**
   * Generates a subgraph for targeted apply (-target=...).
   * Computes upstream dependencies of targets, demonstrating routine -target gotchas
   * (unselected downstream dependents and unselected siblings with shared dependencies).
   */
  subgraphForTargets(targets: string[]): {
    subgraph: DependencyGraph;
    skippedDependents: string[];
    driftRiskNodes: string[];
  } {
    const included = new Set<string>();
    const queue = [...targets];

    for (const t of targets) {
      if (!this.nodes.has(t)) {
        throw new Error(`Target '${t}' not found in graph`);
      }
      included.add(t);
    }

    // Walk upstream dependencies
    while (queue.length > 0) {
      const curr = queue.shift()!;
      for (const dep of this.dependencies.get(curr) ?? []) {
        if (!included.has(dep)) {
          included.add(dep);
          queue.push(dep);
        }
      }
    }

    const subgraph = new DependencyGraph();
    for (const id of included) {
      subgraph.addNode({ ...this.nodes.get(id)! });
    }
    for (const u of included) {
      for (const v of this.dependencies.get(u) ?? []) {
        if (included.has(v)) {
          subgraph.addEdge(u, v);
        }
      }
    }

    // Find all nodes in the original graph that depend on anything in `included`
    // but are NOT themselves in `included`. These are skipped dependents (drift risk!).
    const skipped = new Set<string>();
    for (const id of included) {
      for (const dep of this.dependents.get(id) ?? []) {
        if (!included.has(dep)) {
          skipped.add(dep);
        }
      }
    }

    return {
      subgraph,
      skippedDependents: Array.from(skipped),
      driftRiskNodes: Array.from(skipped),
    };
  }

  toMermaid(): string {
    const lines: string[] = ['flowchart TD'];
    for (const node of this.nodes.values()) {
      lines.push(`  ${node.id}["${node.address} (${node.type})"]`);
    }
    for (const [from, deps] of this.dependencies.entries()) {
      for (const to of deps) {
        lines.push(`  ${from} --> ${to}`);
      }
    }
    return lines.join('\n');
  }
}

// ============================================================================
// 4. Provider Lockfile (.terraform.lock.hcl) & Checksum Verification
// ============================================================================

export interface ProviderLock {
  address: string;
  version: string;
  constraints: string;
  hashes: string[]; // e.g. "h1:...", "zh:..."
}

export class LockfileManager {
  private locks = new Map<string, ProviderLock>();

  setLock(lock: ProviderLock): void {
    this.locks.set(lock.address, lock);
  }

  getLock(address: string): ProviderLock | undefined {
    return this.locks.get(address);
  }

  hasLock(address: string): boolean {
    return this.locks.has(address);
  }

  verify(
    address: string,
    version: string,
    calculatedHash: string,
  ): { ok: boolean; reason?: string } {
    const lock = this.locks.get(address);
    if (!lock) {
      return { ok: false, reason: `No lockfile entry for provider '${address}'` };
    }
    if (lock.version !== version) {
      return {
        ok: false,
        reason: `Version mismatch: lockfile specifies ${lock.version}, attempting to install ${version}`,
      };
    }
    if (!lock.hashes.includes(calculatedHash)) {
      return {
        ok: false,
        reason: `Hash mismatch for '${address}' ${version}: package hash '${calculatedHash}' not in lockfile checksums [${lock.hashes.join(', ')}]`,
      };
    }
    return { ok: true };
  }

  serialize(): string {
    const chunks: string[] = ['# This file is maintained automatically by "terraform init".'];
    for (const [addr, lock] of this.locks.entries()) {
      chunks.push(`provider "${addr}" {`);
      chunks.push(`  version     = "${lock.version}"`);
      if (lock.constraints) chunks.push(`  constraints = "${lock.constraints}"`);
      chunks.push('  hashes = [');
      for (const h of lock.hashes) {
        chunks.push(`    "${h}",`);
      }
      chunks.push('  ]');
      chunks.push('}\n');
    }
    return chunks.join('\n');
  }
}

// ============================================================================
// 5. Resource Addressing: count vs for_each & Index Shifting Gotchas
// ============================================================================

export interface ResourceConfig {
  address: string;
  type: string;
  name: string;
  count?: number | unknown[];
  forEach?: Record<string, unknown> | string[];
  attributes: Record<string, unknown>;
  lifecycle?: ResourceLifecycle;
}

export interface ResourceLifecycle {
  createBeforeDestroy?: boolean;
  preventDestroy?: boolean | UnknownValue;
  ignoreChanges?: string[] | 'all';
  replaceTriggeredBy?: string[];
  destroy?: boolean; // Terraform 1.16+ lifecycle { destroy = false }
}

export interface InstancePlan {
  address: string;
  action: 'no-op' | 'create' | 'update' | 'destroy' | 'replace-cbd' | 'replace-dbc';
  oldAttributes?: Record<string, unknown>;
  newAttributes?: Record<string, unknown>;
  diffAttributes?: string[];
  requiresReplacement?: boolean;
}

export class ResourcePlanner {
  /**
   * Computes addresses for `count`.
   * Address format: `<type>.<name>[<index>]`
   */
  static planCountAddresses(type: string, name: string, countVal: number): string[] {
    const addresses: string[] = [];
    for (let i = 0; i < countVal; i++) {
      addresses.push(`${type}.${name}[${i}]`);
    }
    return addresses;
  }

  /**
   * Computes addresses for `for_each`.
   * Address format: `<type>.<name>["<key>"]`
   */
  static planForEachAddresses(type: string, name: string, keys: string[]): string[] {
    return keys.map((k) => `${type}.${name}["${k}"]`);
  }

  /**
   * Simulates the infamous `count` index shift gotcha:
   * When an item in the middle of a list is removed, every subsequent item
   * changes its index, causing Terraform to plan updates/recreates for all downstream instances!
   */
  static diffCountList(
    type: string,
    name: string,
    oldItems: Array<{ id: string; name: string }>,
    newItems: Array<{ id: string; name: string }>,
  ): {
    plans: InstancePlan[];
    unintendedChurnCount: number;
  } {
    const plans: InstancePlan[] = [];
    const maxLen = Math.max(oldItems.length, newItems.length);
    let unintendedChurn = 0;

    for (let i = 0; i < maxLen; i++) {
      const addr = `${type}.${name}[${i}]`;
      const oldItem = oldItems[i];
      const newItem = newItems[i];

      if (oldItem && newItem) {
        if (oldItem.id === newItem.id && oldItem.name === newItem.name) {
          plans.push({
            address: addr,
            action: 'no-op',
            oldAttributes: oldItem,
            newAttributes: newItem,
          });
        } else {
          // Index holds a different item now because of shifting!
          unintendedChurn++;
          plans.push({
            address: addr,
            action: 'update',
            oldAttributes: oldItem,
            newAttributes: newItem,
            diffAttributes: Object.keys(newItem).filter(
              (k) =>
                (oldItem as Record<string, unknown>)[k] !== (newItem as Record<string, unknown>)[k],
            ),
          });
        }
      } else if (oldItem && !newItem) {
        plans.push({ address: addr, action: 'destroy', oldAttributes: oldItem });
      } else if (!oldItem && newItem) {
        plans.push({ address: addr, action: 'create', newAttributes: newItem });
      }
    }

    return { plans, unintendedChurnCount: unintendedChurn };
  }

  /**
   * Contrasts with `for_each` using stable keys:
   * Removing an item by key ONLY plans destruction of that single key.
   * All other keys have zero diff!
   */
  static diffForEachMap(
    type: string,
    name: string,
    oldMap: Record<string, { id: string; name: string }>,
    newMap: Record<string, { id: string; name: string }>,
  ): {
    plans: InstancePlan[];
    unintendedChurnCount: number;
  } {
    const plans: InstancePlan[] = [];
    const allKeys = new Set([...Object.keys(oldMap), ...Object.keys(newMap)]);

    for (const key of allKeys) {
      const addr = `${type}.${name}["${key}"]`;
      const oldItem = oldMap[key];
      const newItem = newMap[key];

      if (oldItem && newItem) {
        if (oldItem.id === newItem.id && oldItem.name === newItem.name) {
          plans.push({
            address: addr,
            action: 'no-op',
            oldAttributes: oldItem,
            newAttributes: newItem,
          });
        } else {
          plans.push({
            address: addr,
            action: 'update',
            oldAttributes: oldItem,
            newAttributes: newItem,
            diffAttributes: ['name'],
          });
        }
      } else if (oldItem && !newItem) {
        plans.push({ address: addr, action: 'destroy', oldAttributes: oldItem });
      } else if (!oldItem && newItem) {
        plans.push({ address: addr, action: 'create', newAttributes: newItem });
      }
    }

    return { plans, unintendedChurnCount: 0 };
  }
}

// ============================================================================
// 6. Lifecycle Invariants: create_before_destroy, prevent_destroy & ignore_changes
// ============================================================================

export class NameCollisionError extends Error {
  readonly resourceAddress: string;
  readonly uniqueName: string;
  constructor(resourceAddress: string, uniqueName: string) {
    super(
      `create_before_destroy failure: cannot create new '${resourceAddress}' before destroying old one due to unique name collision on '${uniqueName}'`,
    );
    this.resourceAddress = resourceAddress;
    this.uniqueName = uniqueName;
    this.name = 'NameCollisionError';
  }
}

export class PreventDestroyError extends Error {
  readonly resourceAddress: string;
  constructor(resourceAddress: string) {
    super(
      `Instance ${resourceAddress} has lifecycle.prevent_destroy set, but the plan contains a destroy/replace action`,
    );
    this.resourceAddress = resourceAddress;
    this.name = 'PreventDestroyError';
  }
}

export function planInstanceLifecycle(opts: {
  address: string;
  isExisting: boolean;
  isConfigured: boolean;
  oldAttrs?: Record<string, unknown>;
  newAttrs?: Record<string, unknown>;
  lifecycle?: ResourceLifecycle;
  uniqueNameField?: string;
  allowUniqueCollision?: boolean;
}): InstancePlan {
  const {
    address,
    isExisting,
    isConfigured,
    oldAttrs = {},
    newAttrs = {},
    lifecycle = {},
    uniqueNameField,
    allowUniqueCollision = false,
  } = opts;

  // Case 1: Resource is deleted from configuration
  if (isExisting && !isConfigured) {
    // If prevent_destroy is configured on this instance:
    if (lifecycle.preventDestroy === true) {
      throw new PreventDestroyError(address);
    }
    // If Terraform 1.16+ lifecycle.destroy == false:
    if (lifecycle.destroy === false) {
      return { address, action: 'no-op', oldAttributes: oldAttrs };
    }
    return { address, action: 'destroy', oldAttributes: oldAttrs };
  }

  // Case 2: Brand new resource
  if (!isExisting && isConfigured) {
    return { address, action: 'create', newAttributes: newAttrs };
  }

  // Case 3: Existing resource modified
  let requiresReplace = false;
  const diffAttrs: string[] = [];

  for (const [k, v] of Object.entries(newAttrs)) {
    if (
      lifecycle.ignoreChanges === 'all' ||
      (Array.isArray(lifecycle.ignoreChanges) && lifecycle.ignoreChanges.includes(k))
    ) {
      continue; // Ignored attribute drift
    }
    if (JSON.stringify(oldAttrs[k]) !== JSON.stringify(v)) {
      diffAttrs.push(k);
      if (k.endsWith('_id') || k === 'force_new') {
        requiresReplace = true;
      }
    }
  }

  // replace_triggered_by check
  if (lifecycle.replaceTriggeredBy && lifecycle.replaceTriggeredBy.length > 0) {
    requiresReplace = true;
  }

  if (diffAttrs.length === 0 && !requiresReplace) {
    return { address, action: 'no-op', oldAttributes: oldAttrs, newAttributes: newAttrs };
  }

  if (requiresReplace) {
    if (lifecycle.preventDestroy === true) {
      throw new PreventDestroyError(address);
    }

    if (lifecycle.createBeforeDestroy) {
      // Check for unique name collision gotcha!
      if (uniqueNameField && !allowUniqueCollision) {
        const oldName = oldAttrs[uniqueNameField];
        const newName = newAttrs[uniqueNameField];
        if (oldName && newName && oldName === newName) {
          throw new NameCollisionError(address, String(oldName));
        }
      }
      return {
        address,
        action: 'replace-cbd',
        oldAttributes: oldAttrs,
        newAttributes: newAttrs,
        requiresReplacement: true,
        diffAttributes: diffAttrs,
      };
    } else {
      return {
        address,
        action: 'replace-dbc',
        oldAttributes: oldAttrs,
        newAttributes: newAttrs,
        requiresReplacement: true,
        diffAttributes: diffAttrs,
      };
    }
  }

  return {
    address,
    action: 'update',
    oldAttributes: oldAttrs,
    newAttributes: newAttrs,
    diffAttributes: diffAttrs,
  };
}

// ============================================================================
// 7. Variables, Validation, Pre/Postconditions, Sensitive & Ephemeral State
// ============================================================================

export interface VariableValidation {
  condition: (val: unknown) => boolean;
  errorMessage: string;
}

export interface VariableDefinition {
  name: string;
  type: HclType;
  default?: unknown;
  sensitive?: boolean;
  ephemeral?: boolean;
  validations?: VariableValidation[];
}

export class ValidationError extends Error {
  readonly varName: string;
  constructor(varName: string, message: string) {
    super(`Invalid value for variable '${varName}': ${message}`);
    this.varName = varName;
    this.name = 'ValidationError';
  }
}

export class ConditionAssertionError extends Error {
  readonly conditionType: 'precondition' | 'postcondition' | 'check';
  constructor(conditionType: 'precondition' | 'postcondition' | 'check', message: string) {
    super(`${conditionType} failed: ${message}`);
    this.conditionType = conditionType;
    this.name = 'ConditionAssertionError';
  }
}

export function evaluateVariable(
  def: VariableDefinition,
  providedValue?: unknown,
): {
  value: unknown;
  sensitive: boolean;
  ephemeral: boolean;
} {
  const val = providedValue !== undefined ? providedValue : def.default;
  if (val === undefined) {
    throw new ValidationError(def.name, 'Missing required variable argument');
  }

  const check = typeCheck(val, def.type);
  if (!check.valid) {
    throw new ValidationError(def.name, check.error ?? 'Type check failed');
  }

  if (def.validations) {
    for (const v of def.validations) {
      if (!v.condition(check.coercedValue)) {
        throw new ValidationError(def.name, v.errorMessage);
      }
    }
  }

  return {
    value: check.coercedValue,
    sensitive: !!def.sensitive,
    ephemeral: !!def.ephemeral,
  };
}

/**
 * Validates sensitive vs ephemeral vs write-only omission from state:
 * - `sensitive`: redacted in CLI UI/logs, but PERSISTED IN STATE in plaintext!
 * - `ephemeral` & write-only (`_wo`): OMITTED FROM STATE ENTIRELY!
 */
export function renderPlanOutput(value: unknown, sensitive: boolean, ephemeral: boolean): string {
  if (ephemeral) return '(ephemeral value)';
  if (sensitive) return '(sensitive value)';
  if (isUnknown(value)) return '(known after apply)';
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

export function filterStateAttributes(
  rawAttributes: Record<string, unknown>,
  schema: Record<string, { sensitive?: boolean; ephemeral?: boolean; writeOnly?: boolean }>,
): {
  stateAttributes: Record<string, unknown>;
  omittedAttributes: string[];
} {
  const stateAttributes: Record<string, unknown> = {};
  const omittedAttributes: string[] = [];

  for (const [k, v] of Object.entries(rawAttributes)) {
    const fieldDef = schema[k];
    if (fieldDef?.ephemeral || fieldDef?.writeOnly || k.endsWith('_wo')) {
      omittedAttributes.push(k);
    } else {
      // Note: sensitive attributes ARE kept in state!
      stateAttributes[k] = v;
    }
  }

  return { stateAttributes, omittedAttributes };
}

// ============================================================================
// 8. State Internals, Lineage, S3 use_lockfile CAS Locking & State Refactoring
// ============================================================================

export interface StateResourceInstance {
  schema_version: number;
  attributes: Record<string, unknown>;
  sensitive_attributes?: unknown[];
  dependencies?: string[];
}

export interface StateResource {
  module?: string;
  mode: 'managed' | 'data';
  type: string;
  name: string;
  provider: string;
  instances: StateResourceInstance[];
}

export interface StateV4 {
  format_version: '1.0';
  terraform_version: string;
  serial: number;
  lineage: string; // UUID
  resources: StateResource[];
}

export interface LockInfo {
  ID: string;
  Operation: string;
  Info: string;
  Who: string;
  Version: string;
  Created: string;
  Path: string;
}

export class StateLockError extends Error {
  readonly lockInfo: LockInfo;
  constructor(lockInfo: LockInfo) {
    super(
      `Error acquiring the state lock: State is currently locked by operation '${lockInfo.Operation}' by '${lockInfo.Who}' (Lock ID: ${lockInfo.ID})`,
    );
    this.lockInfo = lockInfo;
    this.name = 'StateLockError';
  }
}

export class S3BackendLockManager {
  private activeLock: LockInfo | null = null;
  private stateStorage = new Map<string, StateV4>();

  acquireLock(info: LockInfo): void {
    if (this.activeLock !== null) {
      throw new StateLockError(this.activeLock);
    }
    this.activeLock = { ...info };
  }

  releaseLock(lockId: string): void {
    if (!this.activeLock) return;
    if (this.activeLock.ID !== lockId) {
      throw new Error(`Cannot release lock '${lockId}': active lock is '${this.activeLock.ID}'`);
    }
    this.activeLock = null;
  }

  forceUnlock(lockId: string): void {
    // Unconditional release (gotcha: leads to concurrent write races!)
    if (this.activeLock && this.activeLock.ID === lockId) {
      this.activeLock = null;
    }
  }

  isLocked(): boolean {
    return this.activeLock !== null;
  }

  getActiveLock(): LockInfo | null {
    return this.activeLock ? { ...this.activeLock } : null;
  }

  /**
   * CAS write to state: serial must match expected serial or increment monotonically.
   */
  writeState(key: string, state: StateV4, expectedSerial: number): void {
    const existing = this.stateStorage.get(key);
    if (existing) {
      if (existing.lineage !== state.lineage) {
        throw new Error(
          `State lineage mismatch: expected ${existing.lineage}, got ${state.lineage}`,
        );
      }
      if (existing.serial !== expectedSerial) {
        throw new Error(
          `CAS violation: expected serial ${expectedSerial}, current state serial is ${existing.serial}`,
        );
      }
    }
    this.stateStorage.set(key, JSON.parse(JSON.stringify(state)));
  }

  readState(key: string): StateV4 | undefined {
    const val = this.stateStorage.get(key);
    return val ? JSON.parse(JSON.stringify(val)) : undefined;
  }
}

export function parseResourceAddress(addr: string): {
  module?: string;
  type: string;
  name: string;
} {
  const parts = addr.split('.');
  if (parts.length === 2) {
    return { type: parts[0]!, name: parts[1]! };
  }
  const name = parts[parts.length - 1]!;
  const type = parts[parts.length - 2]!;
  const module = parts.slice(0, parts.length - 2).join('.');
  return { module, type, name };
}

export function formatResourceAddress(res: {
  module?: string;
  type: string;
  name: string;
}): string {
  return res.module ? `${res.module}.${res.type}.${res.name}` : `${res.type}.${res.name}`;
}

// Declarative state refactoring engine: moved, removed, import
export class StateRefactorEngine {
  /**
   * Evaluates `moved` blocks:
   * moved { from = aws_instance.old_name; to = aws_instance.new_name }
   */
  static applyMovedBlocks(
    state: StateV4,
    movedList: Array<{ from: string; to: string }>,
  ): { state: StateV4; renames: string[] } {
    const newState: StateV4 = JSON.parse(JSON.stringify(state));
    const renames: string[] = [];

    for (const { from, to } of movedList) {
      const fromParsed = parseResourceAddress(from);
      const toParsed = parseResourceAddress(to);

      for (const res of newState.resources) {
        const matchesModule =
          (!fromParsed.module && !res.module) || res.module === fromParsed.module;
        if (matchesModule && res.type === fromParsed.type && res.name === fromParsed.name) {
          res.module = toParsed.module;
          res.type = toParsed.type;
          res.name = toParsed.name;
          renames.push(`${from} -> ${to}`);
        }
      }
    }

    newState.serial += 1;
    return { state: newState, renames };
  }

  /**
   * Evaluates `removed` blocks (Terraform 1.16+):
   * removed { from = aws_instance.db; lifecycle { destroy = false } }
   * If destroy = false: drops from state, does not destroy real infra.
   */
  static applyRemovedBlocks(
    state: StateV4,
    removedList: Array<{ from: string; destroy: boolean }>,
  ): {
    state: StateV4;
    droppedFromState: string[];
    destroyedInInfra: string[];
  } {
    const newState: StateV4 = JSON.parse(JSON.stringify(state));
    const dropped: string[] = [];
    const destroyed: string[] = [];

    for (const rem of removedList) {
      const [remType, remName] = rem.from.split('.');
      const idx = newState.resources.findIndex((r) => r.type === remType && r.name === remName);
      if (idx !== -1) {
        newState.resources.splice(idx, 1);
        dropped.push(rem.from);
        if (rem.destroy) {
          destroyed.push(rem.from);
        }
      }
    }

    newState.serial += 1;
    return { state: newState, droppedFromState: dropped, destroyedInInfra: destroyed };
  }

  /**
   * Evaluates `import` blocks:
   * import { to = aws_s3_bucket.data; id = "my-bucket-name" }
   */
  static applyImport(
    state: StateV4,
    imports: Array<{
      to: string;
      id: string;
      provider: string;
      attributes: Record<string, unknown>;
    }>,
  ): StateV4 {
    const newState: StateV4 = JSON.parse(JSON.stringify(state));

    for (const imp of imports) {
      const [impType, impName] = imp.to.split('.');
      const existing = newState.resources.find((r) => r.type === impType && r.name === impName);
      if (existing) {
        throw new Error(
          `Resource '${imp.to}' already exists in state; cannot import duplicate address`,
        );
      }

      newState.resources.push({
        mode: 'managed',
        type: impType!,
        name: impName!,
        provider: imp.provider,
        instances: [
          {
            schema_version: 1,
            attributes: { id: imp.id, ...imp.attributes },
          },
        ],
      });
    }

    newState.serial += 1;
    return newState;
  }
}

// ============================================================================
// 9. Plan Refresh Modes: normal, -refresh-only, -minimal-refresh (Terraform 1.17)
// ============================================================================

export type RefreshMode = 'normal' | 'refresh-only' | 'minimal-refresh' | 'none';

export interface RefreshResult {
  refreshedAddresses: string[];
  skippedAddresses: string[];
  detectedDrift: Record<string, { field: string; oldVal: unknown; newVal: unknown }[]>;
}

export function executeRefresh(
  state: StateV4,
  remoteProvider: Map<string, Record<string, unknown>>,
  mode: RefreshMode,
  modifiedConfigAddresses?: Set<string>,
): RefreshResult {
  const refreshed: string[] = [];
  const skipped: string[] = [];
  const drift: Record<string, { field: string; oldVal: unknown; newVal: unknown }[]> = {};

  for (const res of state.resources) {
    const addr = `${res.type}.${res.name}`;
    const remoteData = remoteProvider.get(addr);
    const localAttrs = res.instances[0]?.attributes ?? {};

    if (mode === 'none') {
      skipped.push(addr);
      continue;
    }

    if (mode === 'minimal-refresh') {
      // Terraform 1.17 -minimal-refresh: ONLY refresh if this address is in modified set or referenced
      if (!modifiedConfigAddresses?.has(addr)) {
        skipped.push(addr);
        continue;
      }
    }

    refreshed.push(addr);

    if (remoteData) {
      const fieldDrifts: { field: string; oldVal: unknown; newVal: unknown }[] = [];
      for (const [k, v] of Object.entries(remoteData)) {
        if (JSON.stringify(localAttrs[k]) !== JSON.stringify(v)) {
          fieldDrifts.push({ field: k, oldVal: localAttrs[k], newVal: v });
        }
      }
      if (fieldDrifts.length > 0) {
        drift[addr] = fieldDrifts;
      }
    }
  }

  return { refreshedAddresses: refreshed, skippedAddresses: skipped, detectedDrift: drift };
}

// ============================================================================
// 10. Policy-as-Code Evaluator (tftest, OPA/Rego, CEL, Kyverno, TF 1.17 Policy)
// ============================================================================

export interface TestAssert {
  condition: boolean | ((state: Record<string, Record<string, unknown>>) => boolean);
  errorMessage: string;
}

export interface TestRunBlock {
  name: string;
  command: 'plan' | 'apply';
  variables?: Record<string, unknown>;
  asserts: TestAssert[];
  expectFailures?: string[];
}

export interface RegoRuleResult {
  ruleName: string;
  allowed: boolean;
  violations: string[];
}

export interface CelExpression {
  expression: string;
  evaluate: (ctx: Record<string, unknown>) => boolean;
}

export interface KyvernoRule {
  name: string;
  matchResource: string;
  validate: (resource: Record<string, unknown>) => { valid: boolean; message?: string };
}

export interface Terraform117Policy {
  name: string;
  enforcementLevel: 'advisory' | 'mandatory';
  evaluate: (planJson: Record<string, unknown>) => { pass: boolean; message: string };
}

export class PolicyEvaluator {
  /**
   * Simulates OPA / Conftest Rego plan evaluation.
   */
  static evaluateRego(
    planResources: Array<{ address: string; type: string; attributes: Record<string, unknown> }>,
    rules: Array<{
      name: string;
      check: (res: {
        address: string;
        type: string;
        attributes: Record<string, unknown>;
      }) => string | null;
    }>,
  ): RegoRuleResult[] {
    const results: RegoRuleResult[] = [];

    for (const rule of rules) {
      const violations: string[] = [];
      for (const res of planResources) {
        const v = rule.check(res);
        if (v) violations.push(`${res.address}: ${v}`);
      }
      results.push({
        ruleName: rule.name,
        allowed: violations.length === 0,
        violations,
      });
    }

    return results;
  }

  /**
   * Simulates CEL admission policy.
   */
  static evaluateCel(
    ctx: Record<string, unknown>,
    celExprs: CelExpression[],
  ): { passed: boolean; failures: string[] } {
    const failures: string[] = [];
    for (const expr of celExprs) {
      if (!expr.evaluate(ctx)) {
        failures.push(`CEL assertion failed: ${expr.expression}`);
      }
    }
    return { passed: failures.length === 0, failures };
  }

  /**
   * Simulates Kyverno validate rules.
   */
  static evaluateKyverno(
    resources: Array<{ type: string; spec: Record<string, unknown> }>,
    rules: KyvernoRule[],
  ): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    for (const rule of rules) {
      for (const res of resources) {
        if (res.type === rule.matchResource) {
          const resCheck = rule.validate(res.spec);
          if (!resCheck.valid) {
            errors.push(`Kyverno rule '${rule.name}' failed on ${res.type}: ${resCheck.message}`);
          }
        }
      }
    }
    return { valid: errors.length === 0, errors };
  }

  /**
   * Terraform 1.17 Policy GA evaluator (-policies flag).
   */
  static evaluateTerraform117Policies(
    planJson: Record<string, unknown>,
    policies: Terraform117Policy[],
  ): {
    allowedToApply: boolean;
    advisoryWarnings: string[];
    mandatoryFailures: string[];
  } {
    const advisoryWarnings: string[] = [];
    const mandatoryFailures: string[] = [];

    for (const policy of policies) {
      const outcome = policy.evaluate(planJson);
      if (!outcome.pass) {
        if (policy.enforcementLevel === 'mandatory') {
          mandatoryFailures.push(`[MANDATORY] ${policy.name}: ${outcome.message}`);
        } else {
          advisoryWarnings.push(`[ADVISORY] ${policy.name}: ${outcome.message}`);
        }
      }
    }

    return {
      allowedToApply: mandatoryFailures.length === 0,
      advisoryWarnings,
      mandatoryFailures,
    };
  }
}

// ============================================================================
// 10b. terraform test Run Blocks: Mock Providers, Overrides, and Assertions
// ============================================================================

export interface TerraformTestNode {
  address: string;
  type: string;
  provider: string;
  config: Record<string, unknown>;
  dependsOn?: string[];
  preconditions?: TestAssert[];
}

export interface MockProviderDefinition {
  synthesize(node: TerraformTestNode): Record<string, unknown>;
}

export type MockProviderRegistry = Record<string, MockProviderDefinition>;

export interface TerraformTestRun {
  name: string;
  command: 'plan' | 'apply';
  nodes: TerraformTestNode[];
  assertions?: TestAssert[];
}

export interface TestRunOverride {
  values: Record<string, unknown>;
}

export interface TestRunEvaluation {
  state: Record<string, Record<string, unknown>>;
  resolvedOrder: string[];
  failures: string[];
  assertionsPassed: boolean;
}

/**
 * Implements the module 08 EVALUATE_TEST_RUN_BLOCK algorithm for hermetic
 * `terraform test` runs: resolves resources in dependency order, injects
 * explicit overrides first, then mock-provider synthesized attributes, then
 * live provider RPC output; evaluates resource preconditions and run assertions.
 */
export function evaluateTestRunBlock(
  run: TerraformTestRun,
  stateCurrent: Record<string, Record<string, unknown>> = {},
  mockRegistry: MockProviderRegistry = {},
  overrideMap: Record<string, TestRunOverride> = {},
  providerRpc?: (command: 'plan' | 'apply', node: TerraformTestNode) => Record<string, unknown>,
): TestRunEvaluation {
  const graph = new DependencyGraph();
  const nodeByAddress = new Map<string, TerraformTestNode>();

  for (const node of run.nodes) {
    if (nodeByAddress.has(node.address)) {
      throw new Error(`Duplicate test-run node address '${node.address}'`);
    }
    nodeByAddress.set(node.address, node);
    graph.addNode({
      id: node.address,
      type: node.type === 'data' ? 'data' : 'resource',
      address: node.address,
      metadata: { provider: node.provider },
    });
  }

  for (const node of run.nodes) {
    for (const dependency of node.dependsOn ?? []) {
      graph.addEdge(node.address, dependency);
    }
  }

  const resolvedOrder = graph.topologicalSort();
  const stateNext: Record<string, Record<string, unknown>> = {};
  for (const [address, attrs] of Object.entries(stateCurrent)) {
    stateNext[address] = { ...attrs };
  }

  for (const address of resolvedOrder) {
    const node = nodeByAddress.get(address)!;
    let attributes: Record<string, unknown> = { ...node.config };

    const override = overrideMap[address];
    const mockProvider = mockRegistry[node.provider];
    if (override) {
      attributes = { ...attributes, ...override.values };
    } else if (mockProvider) {
      attributes = { ...attributes, ...mockProvider.synthesize(node) };
    } else if (providerRpc) {
      attributes = { ...attributes, ...providerRpc(run.command, node) };
    }

    stateNext[address] = attributes;

    for (const precondition of node.preconditions ?? []) {
      const passed =
        typeof precondition.condition === 'function'
          ? precondition.condition(stateNext)
          : precondition.condition;
      if (!passed) {
        throw new ConditionAssertionError('precondition', precondition.errorMessage);
      }
    }
  }

  const failures: string[] = [];
  for (const assertion of run.assertions ?? []) {
    const passed =
      typeof assertion.condition === 'function'
        ? assertion.condition(stateNext)
        : assertion.condition;
    if (!passed) {
      failures.push(assertion.errorMessage);
    }
  }

  return {
    state: stateNext,
    resolvedOrder,
    failures,
    assertionsPassed: failures.length === 0,
  };
}

export interface MockPlanInstance {
  id: string;
  ami: string;
  instance_type: string;
  tags: Record<string, string>;
}

export function runMockPlan(vars: { env: string; type: string }): MockPlanInstance {
  const run: TerraformTestRun = {
    name: 'mock_instance_plan',
    command: 'plan',
    nodes: [
      {
        address: 'aws_instance.web',
        type: 'aws_instance',
        provider: 'registry.terraform.io/hashicorp/aws',
        config: {
          instance_type: vars.type,
          tags: { Environment: vars.env, ManagedBy: 'terraform-test' },
        },
      },
    ],
    assertions: [
      {
        condition: (state) => state['aws_instance.web']?.['ami'] === 'ami-mock-ubuntu-2404',
        errorMessage: 'Mock provider must synthesize the deterministic Ubuntu AMI',
      },
      {
        condition: (state) => {
          const tags = state['aws_instance.web']?.['tags'] as Record<string, string> | undefined;
          return tags?.['Environment'] === vars.env;
        },
        errorMessage: 'Mock plan must preserve configured Environment tag',
      },
    ],
  };

  const registry: MockProviderRegistry = {
    'registry.terraform.io/hashicorp/aws': {
      synthesize: () => ({
        id: 'i-mock-0123456789abcdef0',
        ami: 'ami-mock-ubuntu-2404',
      }),
    },
  };

  const evaluation = evaluateTestRunBlock(run, {}, registry);
  if (!evaluation.assertionsPassed) {
    throw new Error(evaluation.failures.join('; '));
  }

  const attributes = evaluation.state['aws_instance.web']!;
  return {
    id: String(attributes['id']),
    ami: String(attributes['ami'] ?? 'ami-mock-ubuntu-2404'),
    instance_type: String(attributes['instance_type']),
    tags: attributes['tags'] as Record<string, string>,
  };
}

export interface CidrValidationResult {
  valid: boolean;
  error?: string;
}

export function validateCidrBlock(cidr: string): CidrValidationResult {
  const parts = cidr.split('/');
  const octets = parts[0]?.split('.') ?? [];
  const prefix = parts[1] ?? '';
  const validOctets =
    octets.length === 4 &&
    octets.every(
      (octet) => /^[0-9]{1,3}$/.test(octet) && Number(octet) >= 0 && Number(octet) <= 255,
    );
  const validPrefix = /^([0-9]|[1-2][0-9]|3[0-2])$/.test(prefix);
  if (parts.length !== 2 || !validOctets || !validPrefix) {
    return { valid: false, error: `Invalid CIDR block '${cidr}'` };
  }
  return { valid: true };
}

export function runValidationWithExpectFailures(
  cidr: string,
  expectFailure: boolean,
): { passed: boolean; expectedError?: string } {
  const validation = validateCidrBlock(cidr);
  if (!validation.valid) {
    if (expectFailure) {
      return { passed: true, expectedError: validation.error };
    }
    throw new Error(`Validation failed for '${cidr}'`);
  }
  if (expectFailure) {
    throw new Error('Test failed: expected failure but configuration passed validation!');
  }
  return { passed: true };
}

// ============================================================================
// 11. Provider Plugin Framework (gRPC Schema & Lifecycle Simulator)
// ============================================================================

export interface ProviderSchema {
  providerAttributes: Record<string, HclType>;
  resources: Record<
    string,
    Record<string, { type: HclType; computed?: boolean; required?: boolean }>
  >;
}

export interface PlanModifier {
  attribute: string;
  modify: (priorVal: unknown, configVal: unknown) => unknown;
}

export class PluginFrameworkSimulator {
  readonly schema: ProviderSchema;
  readonly planModifiers: PlanModifier[];
  constructor(schema: ProviderSchema, planModifiers: PlanModifier[] = []) {
    this.schema = schema;
    this.planModifiers = planModifiers;
  }

  validateConfig(
    resourceType: string,
    config: Record<string, unknown>,
  ): { valid: boolean; diagnostics: string[] } {
    const resSchema = this.schema.resources[resourceType];
    if (!resSchema) {
      return {
        valid: false,
        diagnostics: [`Unknown resource type '${resourceType}' in provider schema`],
      };
    }

    const diagnostics: string[] = [];
    for (const [attr, attrSpec] of Object.entries(resSchema)) {
      if (attrSpec.required && !(attr in config)) {
        diagnostics.push(`Missing required attribute '${attr}' for resource '${resourceType}'`);
      } else if (attr in config) {
        const check = typeCheck(config[attr], attrSpec.type);
        if (!check.valid) {
          diagnostics.push(`Attribute '${attr}' type error: ${check.error}`);
        }
      }
    }

    return { valid: diagnostics.length === 0, diagnostics };
  }

  planResourceChange(
    resourceType: string,
    priorState: Record<string, unknown> | null,
    plannedConfig: Record<string, unknown>,
  ): Record<string, unknown> {
    const plannedState: Record<string, unknown> = { ...plannedConfig };

    // Apply plan modifiers (e.g. UseStateForUnknown)
    for (const modifier of this.planModifiers) {
      const priorVal = priorState ? priorState[modifier.attribute] : undefined;
      const configVal = plannedConfig[modifier.attribute];
      plannedState[modifier.attribute] = modifier.modify(priorVal, configVal);
    }

    return plannedState;
  }
}

// ============================================================================
// 12. Core Workflow, Lifecycle, Refactoring, Provider CRUD, and Production Helpers
// ============================================================================

export interface SavedPlanSnapshot {
  lineage: string;
  serial: number;
  plannedActions: Array<{ address: string; action: string }>;
}

export function applyWithSavedPlan(
  currentSerial: number,
  plan: SavedPlanSnapshot,
): Array<{ address: string; action: string }> {
  if (currentSerial !== plan.serial) {
    throw new Error(
      `State serial changed from ${plan.serial} to ${currentSerial}; saved plan is stale!`,
    );
  }
  return plan.plannedActions;
}

export function dangerousApplyWithoutPlan(
  driftDetected: boolean,
): 'applies_unintended_diff' | 'applies_intended_diff' {
  return driftDetected ? 'applies_unintended_diff' : 'applies_intended_diff';
}

export function dataReadAtPlanTime(
  hasDependsOn: boolean,
  planTimeValue = 'ami-0c55b159cbfafe1f0',
): unknown {
  if (hasDependsOn) {
    return createUnknown('Deferred read of data.aws_ami.ubuntu until apply');
  }
  return planTimeValue;
}

export function canUseForEachOnModule(moduleHasProviderConfig: boolean): boolean {
  // The language forbids count/for_each on a module call whose child defines
  // its own provider configuration block.
  return !moduleHasProviderConfig;
}

export type ConditionBlockType = 'precondition' | 'postcondition' | 'check';

export function evaluateConditionBlock(
  type: ConditionBlockType,
  passed: boolean,
  errorMsg: string,
): { ok: true } | { warning: string } {
  if (!passed) {
    if (type === 'check') {
      return { warning: `WARNING: Check block assertion failed: ${errorMsg}` };
    }
    throw new ConditionAssertionError(type, errorMsg);
  }
  return { ok: true };
}

export interface ChildModuleScope {
  inputs: { vpcCidr: string; environment: string };
  locals: { internalTags: Record<string, string> };
  resources: { subnetId: string };
  outputs: { publicSubnetId: string };
}

export function instantiateVpcModule(inputs: {
  vpcCidr: string;
  environment: string;
}): ChildModuleScope {
  const internalTags = { Env: inputs.environment, ManagedBy: 'Terraform' };
  const subnetId = `sub-${inputs.environment}-01`;
  return {
    inputs,
    locals: { internalTags },
    resources: { subnetId },
    outputs: { publicSubnetId: subnetId },
  };
}

export function planWithoutMoved(
  state: StateV4,
  configuredName: string,
  resourceType = 'aws_db_instance',
): Array<{ address: string; action: string }> {
  const actions: Array<{ address: string; action: string }> = [];
  const existing = state.resources.find((r) => r.type === resourceType && !r.module);
  const alreadyManaged = state.resources.some(
    (r) => r.type === resourceType && r.name === configuredName && !r.module,
  );

  if (existing && existing.name !== configuredName) {
    actions.push({ address: `${existing.type}.${existing.name}`, action: 'destroy' });
  }
  if (!alreadyManaged) {
    actions.push({ address: `${resourceType}.${configuredName}`, action: 'create' });
  }
  return actions;
}

export interface ConfigPlanOutcome {
  action: 'destroy' | 'no-op' | 'update';
  blockedByPreventDestroy: boolean;
}

export function planFromConfig(
  resourceInConfig: boolean,
  preventDestroyInConfig: boolean,
): ConfigPlanOutcome {
  if (!resourceInConfig) {
    // Removing the HCL block also removes its prevent_destroy meta-argument,
    // so the parser sees no guard and plans destruction.
    return { action: 'destroy', blockedByPreventDestroy: false };
  }
  if (preventDestroyInConfig) {
    return { action: 'no-op', blockedByPreventDestroy: true };
  }
  return { action: 'update', blockedByPreventDestroy: false };
}

export interface DriftStateInstance {
  ingressRules: string[];
}

export function reconcileDrift(
  desired: DriftStateInstance,
  live: DriftStateInstance,
): { driftDetected: boolean; plannedRevocations: string[] } {
  const rulesToRemove = live.ingressRules.filter((r) => !desired.ingressRules.includes(r));
  return {
    driftDetected: rulesToRemove.length > 0,
    plannedRevocations: rulesToRemove,
  };
}

export interface SimulatedCloudResource {
  id: string;
  name: string;
  sizeGb: number;
  status: 'ACTIVE' | 'DELETED';
}

export class SimulatedProviderCrud {
  private resources = new Map<string, SimulatedCloudResource>();
  private sequence = 0;

  create(name: string, sizeGb: number): SimulatedCloudResource {
    this.sequence += 1;
    const id = `res-${String(this.sequence).padStart(5, '0')}`;
    const obj: SimulatedCloudResource = { id, name, sizeGb, status: 'ACTIVE' };
    this.resources.set(id, obj);
    return { ...obj };
  }

  read(id: string): SimulatedCloudResource | null {
    const res = this.resources.get(id);
    return res && res.status === 'ACTIVE' ? { ...res } : null;
  }

  update(id: string, newSize: number): SimulatedCloudResource {
    const res = this.resources.get(id);
    if (!res || res.status !== 'ACTIVE') {
      throw new Error('Resource not found');
    }
    res.sizeGb = newSize;
    return { ...res };
  }

  delete(id: string): void {
    const res = this.resources.get(id);
    if (!res || res.status !== 'ACTIVE') {
      throw new Error('Resource not found');
    }
    res.status = 'DELETED';
  }
}

export interface StatePartition {
  name: string;
  resourceCount: number;
}

export interface BlastRadiusPartition extends StatePartition {
  failureBlastRadiusPercent: number;
}

export interface BlastRadiusReport {
  totalResourceCount: number;
  monolithic: { resourceCount: number; failureBlastRadiusPercent: number };
  segmented: BlastRadiusPartition[];
}

export function computeBlastRadius(partitions: StatePartition[]): BlastRadiusReport {
  const totalResourceCount = partitions.reduce((sum, part) => sum + part.resourceCount, 0);
  if (totalResourceCount <= 0) {
    throw new Error('Blast-radius analysis requires at least one resource');
  }
  return {
    totalResourceCount,
    monolithic: { resourceCount: totalResourceCount, failureBlastRadiusPercent: 100 },
    segmented: partitions.map((part) => ({
      ...part,
      failureBlastRadiusPercent: (part.resourceCount / totalResourceCount) * 100,
    })),
  };
}

export function evaluatePreventDestroy(
  tool: 'terraform_legacy' | 'opentofu',
  expression: { isLiteral: boolean; evaluatesTo: (env: string) => boolean },
  env: string,
): boolean {
  if (tool === 'terraform_legacy' && !expression.isLiteral) {
    throw new Error(
      'Terraform syntax error: lifecycle.prevent_destroy must be a literal boolean true or false',
    );
  }
  return expression.evaluatesTo(env);
}
