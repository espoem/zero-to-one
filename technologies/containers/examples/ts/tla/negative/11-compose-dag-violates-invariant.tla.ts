// Seeded-bug spec: resolveStartupOrder always reports hasCycle false, so composeDagOrderAndCycleDetectionHolds must fail (exit 12).
// Bounds: shape in {linear, diamond, cycle}; at most 2 graph resolutions per run.
// Unmodeled: profiles, interpolation, multi-file merge, healthcheck gating, and runtime startup failures.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (ComposeDagResolver).
import { ComposeDagResolver, type ComposeServiceDef } from './mutants/compose-dag-bug.ts';

type Shape = 'linear' | 'diamond' | 'cycle';

let lastShape: 'none' | Shape = 'none';
let cycleDetected: 'unset' | 'yes' | 'no' = 'unset';
let edgeOrder: 'unset' | 'ok' | 'violated' | 'not-applicable' = 'unset';
let steps: 0 | 1 | 2 = 0;

const servicesFor = (shape: Shape): ComposeServiceDef[] => {
  if (shape === 'linear') {
    return [
      { name: 'a' },
      { name: 'b', dependsOn: { a: {} } },
      { name: 'c', dependsOn: { b: {} } },
    ];
  }
  if (shape === 'diamond') {
    return [
      { name: 'a' },
      { name: 'b', dependsOn: { a: {} } },
      { name: 'c', dependsOn: { a: {} } },
      { name: 'd', dependsOn: { b: {}, c: {} } },
    ];
  }
  return [
    { name: 'a', dependsOn: { b: {} } },
    { name: 'b', dependsOn: { c: {} } },
    { name: 'c', dependsOn: { a: {} } },
  ];
};

export const resolveComposeGraph = (shape: Shape) => {
  if (steps >= 2) return;
  const resolver = new ComposeDagResolver();
  const services = servicesFor(shape);
  const result = resolver.resolveStartupOrder(services);
  lastShape = shape;
  cycleDetected = result.hasCycle ? 'yes' : 'no';
  if (result.hasCycle) {
    edgeOrder = 'not-applicable';
  } else {
    let ok = true;
    for (const service of services) {
      for (const dep of Object.keys(service.dependsOn ?? {})) {
        if (result.order.indexOf(dep) >= result.order.indexOf(service.name)) ok = false;
      }
    }
    edgeOrder = ok ? 'ok' : 'violated';
  }
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 11 §2](../../../../modules/11-compose-in-depth.md#2-directed-acyclic-graphs-dag-and-startup-synchronization)
// Acyclic Compose graphs return a full order respecting every dependency edge, and cyclic graphs are flagged as cycles.
export const composeDagOrderAndCycleDetectionHolds = (): boolean => {
  if (lastShape === 'cycle') return cycleDetected === 'yes' && edgeOrder === 'not-applicable';
  if (lastShape === 'linear' || lastShape === 'diamond') {
    return cycleDetected === 'no' && edgeOrder === 'ok';
  }
  return true;
};
