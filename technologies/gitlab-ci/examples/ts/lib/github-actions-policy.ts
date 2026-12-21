// Extracted GitHub Actions policy checks from 06-supply-chain-security-sbom-cosign-slsa.test.ts.
export function actionRefPolicy(
  uses: string,
  trustedOwner: string,
): { allowed: boolean; reason: string } {
  const match = /^([^/@]+)\/([^/@]+)(?:\/[^@]+)?@(.+)$/.exec(uses);
  if (!match) return { allowed: false, reason: 'malformed action reference' };
  const owner = match[1]!;
  const ref = match[3]!;
  if (owner === trustedOwner) return { allowed: true, reason: 'trusted owner' };
  if (/^[0-9a-f]{40}$/.test(ref)) return { allowed: true, reason: 'full commit SHA' };
  return { allowed: false, reason: 'mutable tag on third-party action' };
}

export function privilegedTriggerPolicy(
  trigger: string,
  checksOutUntrusted: boolean,
  executesCode: boolean,
): boolean {
  const privileged = trigger === 'pull_request_target' || trigger === 'workflow_run';
  return !(privileged && checksOutUntrusted && executesCode);
}
