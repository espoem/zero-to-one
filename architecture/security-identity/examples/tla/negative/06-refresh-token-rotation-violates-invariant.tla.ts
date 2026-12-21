// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 1 token family with 4 sequential token values (rt_token_1..4 plus 1 attacker token);
// 1 legitimate client and 1 adversary; at most 4 steps.
// Unmodeled: authorization-server storage replication, access-token expiry, and HTTP delivery failures.
import { RefreshTokenManagerCore } from './mutants/06-oauth-reuse-keeps-family-active.ts';

let rtr = new RefreshTokenManagerCore(() => 'family-1');
let familyId = '';
let phase = 0;
let rotatedOnce = false;
let rotatedTwice = false;
let reuseRejected = false;
let postReuseRejected = false;

export function createAndRotate(): void {
  if (phase !== 0) return;
  familyId = rtr.createFamily('rt_token_1');
  rotatedOnce = rtr.rotateToken(familyId, 'rt_token_1', 'rt_token_2').success;
  phase = 1;
}

export function rotateCurrent(): void {
  if (phase !== 1) return;
  rotatedTwice = rtr.rotateToken(familyId, 'rt_token_2', 'rt_token_3').success;
  phase = 2;
}

export function replayRetiredToken(): void {
  if (phase !== 2) return;
  const res = rtr.rotateToken(familyId, 'rt_token_1', 'rt_attacker_token');
  reuseRejected = !res.success && res.error === 'token_reuse_detected_family_revoked';
  phase = 3;
}

export function rotateAfterReuse(): void {
  if (phase !== 3) return;
  const res = rtr.rotateToken(familyId, 'rt_token_3', 'rt_token_4');
  postReuseRejected = !res.success && res.error === 'family_compromised';
  phase = 4;
}

// Invariant: [Module 06 §5](../../../modules/06-oauth-2-1-core.md#5-refresh-token-hardening-rotation--family-revocation)
// Retired tokens never rotate again, and presenting a retired token revokes the whole family so
// even the currently active legitimate token stops rotating.
export function reuseRevokesWholeFamily(): boolean {
  if (phase === 0) return !rotatedOnce && !rotatedTwice;
  if (!rtr.isFamilyActive(familyId)) {
    if (phase < 3) return false;
    if (!reuseRejected) return false;
    if (phase >= 4 && !postReuseRejected) return false;
    return true;
  }
  if (phase >= 3) return false;
  if (phase >= 1 && (!rotatedOnce || !rtr.isFamilyActive(familyId))) return false;
  if (phase >= 2 && !rotatedTwice) return false;
  return true;
}
