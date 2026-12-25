// Seeded-bug negative spec: a fetch without a look lets the forced push remove a commit (expected exit 12).
// Bounds: one server branch with commits 'base' and 'x', two clones, at most one amend by Ada and one commit by Bob, at most 6 steps. Unmodeled: several branches, tags, hooks, a merge instead of a rebase, and a push whose answer is lost.
// Implementation: technologies/git/examples/lib/remote-branch.ts (RemoteBranch, Clone).
import { Clone, RemoteBranch } from './mutants/remote-branch.ts';

const server = new RemoteBranch(['base', 'x']);
const ada = new Clone(server);
const bob = new Clone(server);
let steps = 0;
let amended = false;
let committed = false;
let published = false;
let integrated = false;

export const adaAmends = () => {
  if (steps >= 6 || amended) return;
  ada.amend('x2');
  amended = true;
  steps += 1;
};

export const adaFetches = () => {
  if (steps >= 6) return;
  ada.fetch();
  steps += 1;
};

export const adaRebases = () => {
  if (steps >= 6) return;
  ada.rebase();
  integrated ||= ada.local.includes('b');
  steps += 1;
};

export const adaPushes = (mode: 'normal' | 'force-if-includes') => {
  if (steps >= 6) return;
  ada.push(mode);
  steps += 1;
};

export const bobCommitsAndPushes = () => {
  if (steps >= 6 || committed) return;
  bob.commit('b');
  committed = true;
  published = bob.push('normal');
  steps += 1;
};

// Invariant: [Module 06 §4](../../../modules/06-remotes-fetch-push-and-force.md#4-force-pushes) — with a normal push or --force-if-includes, a published commit that Ada never integrated stays on the server. After she integrated it, she can replace it on purpose.
export const unseenCommitStays = (): boolean =>
  !published || integrated || server.history.includes('b');
