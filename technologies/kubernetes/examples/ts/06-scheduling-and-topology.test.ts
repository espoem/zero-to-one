// Module 06: Scheduling Architecture: Filter/Score, Taints, and PDB Deadlocks
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterNodes,
  runSchedulingFramework,
  simulateNodeDrain,
  type NodeInfo,
  type SchedulingPod,
  type PodDisruptionBudget,
} from './lib/kubernetes-model.ts';

test('scheduler filter pipeline filters nodes by resources, nodeSelector, and taints', () => {
  const nodes: NodeInfo[] = [
    {
      name: 'node-small',
      labels: { 'topology.kubernetes.io/zone': 'us-east-1a' },
      allocatableCpu: 2,
      allocatableMemoryMb: 2048,
      usedCpu: 1.5,
      usedMemoryMb: 1800,
    },
    {
      name: 'node-tainted',
      labels: { 'topology.kubernetes.io/zone': 'us-east-1a' },
      taints: [{ key: 'dedicated', value: 'gpu', effect: 'NoSchedule' }],
      allocatableCpu: 16,
      allocatableMemoryMb: 32768,
      usedCpu: 2,
      usedMemoryMb: 4096,
    },
    {
      name: 'node-target',
      labels: { 'topology.kubernetes.io/zone': 'us-east-1b', env: 'production' },
      allocatableCpu: 8,
      allocatableMemoryMb: 16384,
      usedCpu: 2,
      usedMemoryMb: 4096,
    },
  ];

  const pod: SchedulingPod = {
    name: 'prod-api',
    requiredCpu: 2,
    requiredMemoryMb: 4096,
    nodeSelector: { env: 'production' },
  };

  const { eligible, failures } = filterNodes(pod, nodes);

  assert.equal(eligible.length, 1);
  assert.equal(eligible[0]?.name, 'node-target');
  assert.ok(failures.get('node-small')?.some((f) => f.includes('Insufficient CPU')));
  assert.ok(failures.get('node-tainted')?.some((f) => f.includes('UntoleratedTaint')));
});

test('negative test: PDB with minAvailable == replicas blocks node drain indefinitely (drain deadlock)', () => {
  const pod = { name: 'singleton-db-0', labels: { app: 'postgres' }, namespace: 'db' };
  const allPods = [{ ...pod, node: 'worker-1' }];
  const pdbs: PodDisruptionBudget[] = [
    {
      name: 'postgres-pdb',
      selector: { app: 'postgres' },
      minAvailable: 1, // 1 available out of 1 replica -> 0 disruptions permitted!
    },
  ];

  const drainResult = simulateNodeDrain('worker-1', [pod], allPods, pdbs);

  assert.equal(drainResult.canDrain, false);
  assert.ok(drainResult.blockedReason?.includes('drain deadlock'));
  assert.ok(drainResult.blockedReason?.includes('disruptionsAllowed = 0'));
});

test('node drain succeeds when PDB allows disruptions', () => {
  const podsOnNode = [{ name: 'web-1', labels: { app: 'web' }, namespace: 'default' }];
  const allPods = [
    { name: 'web-1', labels: { app: 'web' }, namespace: 'default', node: 'worker-1' },
    { name: 'web-2', labels: { app: 'web' }, namespace: 'default', node: 'worker-2' },
    { name: 'web-3', labels: { app: 'web' }, namespace: 'default', node: 'worker-3' },
  ];
  const pdbs: PodDisruptionBudget[] = [
    {
      name: 'web-pdb',
      selector: { app: 'web' },
      minAvailable: 2, // 3 replicas, minAvailable 2 -> 1 disruption permitted!
    },
  ];

  const drainResult = simulateNodeDrain('worker-1', podsOnNode, allPods, pdbs);
  assert.equal(drainResult.canDrain, true);
});

test('scheduling framework runs prefilter, filter, preemption, weighted score, reserve, and bind cycle with unreserve on failure', () => {
  const pod: SchedulingPod = { name: 'web', requiredCpu: 1, requiredMemoryMb: 512 };
  const nodes: NodeInfo[] = [
    {
      name: 'node-a',
      labels: { zone: 'a' },
      allocatableCpu: 4,
      allocatableMemoryMb: 4096,
      usedCpu: 1,
      usedMemoryMb: 512,
    },
    {
      name: 'node-b',
      labels: { zone: 'b' },
      allocatableCpu: 8,
      allocatableMemoryMb: 8192,
      usedCpu: 1,
      usedMemoryMb: 512,
    },
  ];
  let reservedNode = '';
  let unreserved = false;
  let evicted: string[] = [];
  const scheduled = runSchedulingFramework(pod, nodes, [
    { name: 'prefilter', preFilter: () => true },
    { name: 'fit', filter: () => true },
    {
      name: 'reserve',
      reserve: (_p, node) => {
        reservedNode = node.name;
        return true;
      },
    },
    { name: 'zone-score', weight: 2, score: (_p, node) => (node.labels.zone === 'b' ? 5 : 1) },
    { name: 'bind', bind: () => true, postBind: () => {} },
  ]);
  assert.equal(scheduled.status, 'Scheduled');
  assert.equal(scheduled.selectedNode, 'node-b');
  assert.equal(scheduled.scores['node-b'], 10);
  assert.equal(scheduled.scores['node-a'], 2);
  assert.equal(reservedNode, 'node-b');
  assert.equal(scheduled.reserved, true);
  assert.equal(scheduled.bound, true);

  const failedBind = runSchedulingFramework(pod, nodes, [
    { name: 'fit', filter: () => true },
    {
      name: 'score',
      score: () => 1,
      bind: () => false,
      unreserve: () => {
        unreserved = true;
      },
    },
  ]);
  assert.equal(failedBind.status, 'BindFailed');
  assert.equal(failedBind.unreserved, true);
  assert.equal(unreserved, true);

  const preempted = runSchedulingFramework(pod, nodes, [
    { name: 'fit', filter: () => false },
    {
      name: 'preempt',
      postFilter: () => ({ victimNode: nodes[0], victims: ['low-priority-pod'] }),
    },
    { name: 'reserve', reserve: () => true, bind: () => true },
  ]);
  assert.equal(preempted.status, 'Scheduled');
  assert.deepEqual(preempted.evictedVictims, ['low-priority-pod']);
  evicted = preempted.evictedVictims;
  assert.equal(evicted.length, 1);
});
