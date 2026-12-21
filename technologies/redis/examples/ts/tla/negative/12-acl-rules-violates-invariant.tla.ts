// Seeded-bug spec: the mutant setUser ignores -@category rules, so aclLeftToRightDangerousDenied must fail (exit 12).
// Bounds: one ACL user, one rule set change from permissive to -@dangerous, keys in {session:1, other:1}, at most 3 actions per run. Unmodeled: AUTH password matching, multiple users, Redis 8 module ACL categories, and key pattern globs beyond simple prefixes.
// Implementation: technologies/redis/examples/ts/lib/ops.ts (setUser, check).
import { setUser, check } from './mutants/12-acl-bug.ts';

let acl = setUser('on +@all ~*');
let denied = false;
let narrowed = false;
let steps = 0;

export const applyDangerousDeny = () => {
  if (steps >= 3 || denied) return;
  acl = setUser('on +@all -@dangerous ~*');
  denied = true;
  steps += 1;
};

export const narrowToSessions = () => {
  if (steps >= 3 || !denied || narrowed) return;
  acl = setUser('on +@all -@dangerous ~session:*');
  narrowed = true;
  steps += 1;
};

export const touchState = () => {
  if (steps >= 3) return;
  steps += 1;
};

// Invariant: [Module 12 §2](../../../../modules/12-operations-security-observability-and-valkey.md#2-acls) — with -@dangerous after +@all, dangerous commands such as FLUSHALL are denied left-to-right, while ordinary read/write commands remain allowed on keys matched by the user's patterns (and narrowing to session:* still allows session keys).
export const aclLeftToRightDangerousDenied = (): boolean =>
  !denied ||
  (check(acl, 'flushall', ['session:1']) !== 'OK' &&
    check(acl, 'get', ['session:1']) === 'OK' &&
    check(acl, 'del', ['session:1']) === 'OK');
