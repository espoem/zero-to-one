// Seeded failure: imports the mutated implementation that exhibits the seeded bug.
// Bounds: 1 group ('group:eng'), 1 folder ('folder:project_phoenix'), 1 document
// ('document:doc_2026'), 2 users ('user:alice', 'user:bob'); 3 relation tuples; at most 4 steps.
// Unmodeled: Zookie snapshot freshness, tuple deletion, cycles, and multi-region replication lag.
import { ReBACEngine } from './mutants/10-authorization-no-parent-inheritance.ts';

let rebac = new ReBACEngine();
let phase = 0;
let aliceViewer = false;
let aliceEditor = false;
let bobDenied = false;

export function addGroupMembership(): void {
  if (phase !== 0) return;
  rebac.addTuple({ object: 'group:eng', relation: 'member', user: 'user:alice' });
  phase = 1;
}

export function grantGroupEditorOnFolder(): void {
  if (phase !== 1) return;
  rebac.addTuple({
    object: 'folder:project_phoenix',
    relation: 'editor',
    user: 'group:eng#member',
  });
  phase = 2;
}

export function attachDocumentToFolder(): void {
  if (phase !== 2) return;
  rebac.addTuple({
    object: 'document:doc_2026',
    relation: 'parent',
    user: 'folder:project_phoenix',
  });
  phase = 3;
}

export function checkAccess(): void {
  if (phase !== 3) return;
  aliceViewer = rebac.check('document:doc_2026', 'viewer', 'user:alice');
  aliceEditor = rebac.check('document:doc_2026', 'editor', 'user:alice');
  bobDenied = !rebac.check('document:doc_2026', 'viewer', 'user:bob');
  phase = 4;
}

// Invariant: [Module 10 §2](../../../modules/10-authorization-models.md#2-google-zanzibar-architecture--the-new-enemy-problem)
// Once the document is attached to the folder, Alice reaches view/edit through group membership and
// tuple-to-userset inheritance, while Bob never gains access.
export function inheritedGraphAccessAndDeny(): boolean {
  if (phase < 3) return true;
  const aliceHasViewer = rebac.check('document:doc_2026', 'viewer', 'user:alice');
  const aliceHasEditor = rebac.check('document:doc_2026', 'editor', 'user:alice');
  const bobHasViewer = rebac.check('document:doc_2026', 'viewer', 'user:bob');
  if (!aliceHasViewer || !aliceHasEditor || bobHasViewer) return false;
  if (phase >= 4 && (!aliceViewer || !aliceEditor || !bobDenied)) return false;
  return true;
}
