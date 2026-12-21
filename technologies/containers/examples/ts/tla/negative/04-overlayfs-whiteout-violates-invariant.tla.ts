// Seeded-bug spec: deleteFile omits the whiteout marker, so overlayCopyUpAndWhiteoutBoundaryHolds must fail (exit 12).
// Bounds: operation in {modify, delete}; at most 2 operations per run.
// Unmodeled: directory opacity, workdir crash recovery, SELinux labeling, idmapped mounts, and concurrent writers.
// Implementation: technologies/containers/examples/ts/lib/containers-model.ts (OverlayFsResolver).
import { OverlayFsResolver, type OverlayFileEntry } from './mutants/overlay-whiteout-bug.ts';

type Operation = 'modify' | 'delete';

let lastOp: 'none' | Operation = 'none';
let observed: 'unset' | 'copy-up' | 'no-copy-up' | 'hidden' | 'visible' | 'other' = 'unset';
let lowerBytesRemain: 'unset' | 'yes' | 'no' = 'unset';
let steps: 0 | 1 | 2 = 0;

const lowerLayer = (): Map<string, OverlayFileEntry> =>
  new Map<string, OverlayFileEntry>([
    ['/app/data.db', { path: '/app/data.db', content: 'LOWER', sizeBytes: 100 }],
  ]);

export const modifyLowerFile = () => {
  if (steps >= 2) return;
  const lower = lowerLayer();
  const upper = new Map<string, OverlayFileEntry>();
  const overlay = new OverlayFsResolver([lower], upper);
  const result = overlay.modifyFile('/app/data.db', 'UPDATED');
  lastOp = 'modify';
  observed = result.copyUpTriggered ? 'copy-up' : 'no-copy-up';
  lowerBytesRemain = lower.get('/app/data.db') ? 'yes' : 'no';
  steps = (steps + 1) as 0 | 1 | 2;
};

export const deleteLowerFile = () => {
  if (steps >= 2) return;
  const lower = lowerLayer();
  const upper = new Map<string, OverlayFileEntry>();
  const overlay = new OverlayFsResolver([lower], upper);
  overlay.deleteFile('/app/data.db');
  lastOp = 'delete';
  observed = overlay.getMergedFile('/app/data.db') === null ? 'hidden' : 'visible';
  lowerBytesRemain = lower.get('/app/data.db') ? 'yes' : 'no';
  steps = (steps + 1) as 0 | 1 | 2;
};

// Invariant: [Module 04 §2.2](../../../../modules/04-filesystems-and-storage.md#22-file-deletions-and-whiteout-device-nodes)
// First modification of a lower-layer file triggers copy-up, and deletion hides the file from the merged view while the lower-layer bytes remain.
export const overlayCopyUpAndWhiteoutBoundaryHolds = (): boolean => {
  if (lastOp === 'modify') return observed === 'copy-up' && lowerBytesRemain === 'yes';
  if (lastOp === 'delete') return observed === 'hidden' && lowerBytesRemain === 'yes';
  return true;
};
