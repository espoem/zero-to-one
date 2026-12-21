import test from 'node:test';
import assert from 'node:assert/strict';
import { execSync } from 'node:child_process';

function probeArgocdCli(): { available: boolean; versionOutput?: string } {
  try {
    const versionOutput = execSync('argocd version --client --short', {
      timeout: 5000,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return { available: true, versionOutput };
  } catch {
    return { available: false };
  }
}

test('integration: live argocd cli version probe', (t) => {
  const probe = probeArgocdCli();
  if (!probe.available) {
    t.skip(
      'argocd CLI is not installed on PATH; run `mise exec -- argocd version --client --short` in technologies/argocd to enable this probe',
    );
    return;
  }
  assert.match(probe.versionOutput ?? '', /argocd:\s*v?3\.5\.6/i);
});
