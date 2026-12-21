// Seeded-bug spec: mutant rollover drops old backing indices, violating appendOnlyAcrossRollover (exit 12).
// Bounds: data stream 's', document ids 'a' | 'b', at most 4 transitions (indexDoc, rollover, rejectedIndexOp), timestamps 1 | 2 | 3. Unmodeled: template resolution, automated ILM rollover, delete_by_query on backing indices, and multi-node replication.
// Implementation: technologies/elasticsearch/examples/lib/lifecycle.ts (DataStream, backingIndexName).
import { DataStreamRolloverBug as DataStream } from './mutants/08-data-stream-rollover-bug.ts';

let stream = new DataStream('s', 1);
let steps = 0;
let indexed = 0;
let nonCreateRejected = true;

export const indexDoc = (id: 'a' | 'b', ts: 1 | 2) => {
  if (steps >= 4) return;
  try {
    stream.index({ '@timestamp': ts, label: id }, 'create', id);
    indexed += 1;
  } catch {
    // duplicate id across backing indices is rejected
  }
  steps += 1;
};

export const rollover = (now: 1 | 2 | 3) => {
  if (steps >= 4) return;
  stream.rollover(now);
  steps += 1;
};

export const rejectedIndexOp = (id: 'a' | 'b') => {
  if (steps >= 4) return;
  try {
    stream.index({ '@timestamp': 1, label: id }, 'index', id);
    nonCreateRejected = false;
  } catch {
    // only op_type=create is allowed on a data stream
  }
  steps += 1;
};

// Invariant: [Module 08 §4](../../../modules/08-ingest-pipelines-and-data-lifecycle.md#4-data-streams)
// Rollover never discards previously indexed documents: searches across backing indices return every indexed document.
export const appendOnlyAcrossRollover = (): boolean => stream.search().length === indexed;

// Invariant: [Module 08 §4](../../../modules/08-ingest-pipelines-and-data-lifecycle.md#4-data-streams)
// Writes with op_type=index are rejected even when the id is new.
export const nonCreateWritesRejected = (): boolean => nonCreateRejected;
