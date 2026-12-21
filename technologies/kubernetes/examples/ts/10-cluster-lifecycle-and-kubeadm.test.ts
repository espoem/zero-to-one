// Module 10: Cluster Lifecycle, kubeadm, and Version Skew
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateClusterUpgradeSafety,
  planEtcdSnapshotRestore,
  validateVersionSkew,
  verifyEtcdSnapshot,
} from './lib/kubernetes-model.ts';

test('version skew policy validates kubelet support range (N to N-3)', () => {
  // kube-apiserver is 1.37
  const apiserver = '1.37.2';

  // Kubelet 1.37, 1.36, 1.35, 1.34 are supported
  assert.equal(validateVersionSkew(apiserver, 'kubelet', '1.37.0').valid, true);
  assert.equal(validateVersionSkew(apiserver, 'kubelet', '1.36.2').valid, true);
  assert.equal(validateVersionSkew(apiserver, 'kubelet', '1.35.1').valid, true);
  assert.equal(validateVersionSkew(apiserver, 'kubelet', '1.34.0').valid, true);

  // Kubelet 1.33 lags by 4 minor versions -> invalid!
  const lag4 = validateVersionSkew(apiserver, 'kubelet', '1.33.0');
  assert.equal(lag4.valid, false);
  assert.ok(lag4.error?.includes('lags more than 3 minor versions'));

  // Kubelet cannot be newer than apiserver
  const newerKubelet = validateVersionSkew(apiserver, 'kubelet', '1.38.0');
  assert.equal(newerKubelet.valid, false);
  assert.ok(newerKubelet.error?.includes('cannot be newer'));
});

test('negative test: kube-controller-manager cannot lag apiserver by more than N-1', () => {
  const apiserver = '1.37.2';

  assert.equal(validateVersionSkew(apiserver, 'kube-controller-manager', '1.37.0').valid, true);
  assert.equal(validateVersionSkew(apiserver, 'kube-controller-manager', '1.36.0').valid, true);

  // Lagging by 2 versions (1.35) is forbidden for controller-manager
  const lag2 = validateVersionSkew(apiserver, 'kube-controller-manager', '1.35.0');
  assert.equal(lag2.valid, false);
  assert.ok(lag2.error?.includes('lags more than 1 minor version'));
});

test('kubectl client supports skew of +/- 1 minor version', () => {
  const apiserver = '1.37.0';

  assert.equal(validateVersionSkew(apiserver, 'kubectl', '1.36.0').valid, true);
  assert.equal(validateVersionSkew(apiserver, 'kubectl', '1.37.0').valid, true);
  assert.equal(validateVersionSkew(apiserver, 'kubectl', '1.38.0').valid, true);

  // kubectl 1.35 is too old for apiserver 1.37
  assert.equal(validateVersionSkew(apiserver, 'kubectl', '1.35.0').valid, false);
});

test('etcd snapshot backup verification detects corrupt or empty backups', () => {
  const validSnapshot = {
    sha256: 'a1b2c3d4e5f6',
    totalKeys: 15420,
    revision: 289412,
    sizeBytes: 15 * 1024 * 1024,
  };
  assert.equal(verifyEtcdSnapshot(validSnapshot).valid, true);

  const emptySnapshot = {
    sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    totalKeys: 0,
    revision: 0,
    sizeBytes: 0,
  };
  const result = verifyEtcdSnapshot(emptySnapshot);
  assert.equal(result.valid, false);
  assert.ok(result.error?.includes('empty or corrupted'));
});

test('cluster upgrade safety rejects minor skips, etcd quorum loss, and worker skew over three minors', () => {
  const cluster = {
    apiserverMinor: 37,
    controlPlaneMembers: [
      { name: 'cp1', healthy: true },
      { name: 'cp2', healthy: true },
      { name: 'cp3', healthy: true },
    ],
    workers: [
      { name: 'w1', kubeletMinor: 35 },
      { name: 'w2', kubeletMinor: 36 },
    ],
  };
  const safe = evaluateClusterUpgradeSafety(cluster, 38);
  assert.equal(safe.safe, true);
  assert.equal(safe.requiredQuorum, 2);
  assert.equal(safe.toleratedFailures, 1);

  const skip = evaluateClusterUpgradeSafety(cluster, 39);
  assert.equal(skip.safe, false);
  assert.match(skip.error ?? '', /Minor version skipping/);

  const quorum = evaluateClusterUpgradeSafety(
    { ...cluster, controlPlaneMembers: cluster.controlPlaneMembers.slice(0, 2) },
    38,
  );
  assert.equal(quorum.safe, false);
  assert.match(quorum.error ?? '', /etcd quorum/);

  const skew = evaluateClusterUpgradeSafety(
    { ...cluster, workers: [{ name: 'w1', kubeletMinor: 34 }] },
    38,
  );
  assert.equal(skew.safe, false);
  assert.match(skew.error ?? '', /3-minor-version skew/);
});

test('etcd snapshot restore plan quiesces control plane, restores to new data dir, and repoints etcd static pod', () => {
  const plan = planEtcdSnapshotRestore({
    snapshotPath: '/var/lib/etcd-backups/pre-upgrade.db',
    dataDir: '/var/lib/etcd-restored',
    manifestsDir: '/etc/kubernetes/manifests',
    backupDir: '/tmp/k8s-manifests',
    manifestPath: '/etc/kubernetes/manifests/etcd.yaml',
  });
  assert.equal(plan.safe, true);
  assert.deepEqual(plan.steps, [
    'move-control-plane-manifests-to-backup',
    'wait-for-static-pods-stopped',
    'restore-snapshot-into-new-data-dir',
    'repoint-etcd-static-pod-hostPath',
    'restore-control-plane-manifests',
    'verify-cluster-and-etcd-health',
  ]);
  assert.deepEqual(plan.restoreArgs, [
    'snapshot',
    'restore',
    '/var/lib/etcd-backups/pre-upgrade.db',
    '--data-dir=/var/lib/etcd-restored',
  ]);
  assert.equal(plan.manifestHostPath, '/var/lib/etcd-restored');
  const unsafe = planEtcdSnapshotRestore({
    snapshotPath: '/var/lib/etcd-backups/pre-upgrade.db',
    dataDir: '/var/lib/etcd',
    manifestsDir: '/etc/kubernetes/manifests',
    backupDir: '/tmp/k8s-manifests',
    manifestPath: '/etc/kubernetes/manifests/etcd.yaml',
  });
  assert.equal(unsafe.safe, false);
});
