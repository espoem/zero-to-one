// Seeded-bug spec (expected exit 12): the mutant compactToolPairs drops tool_use without its matching tool_result and emits an orphan tool_result, so compactionKeepsHistoryValid fails.
// Bounds: up to 3 tool calls with ids in {t1, t2, t3}; each call is issued then optionally answered;
// keepPairs in {0, 1}; history starts with one user text block; at most 6 append steps.
// Unmodeled: block payloads, token counts, interleaved user text after the first turn.
// Implementation: architecture/ai-engineering/examples/lib/06-production-patterns.ts (compactToolPairs, toolHistoryIsValid).
import { compactToolPairs } from './mutants/tool-pair-orphan-result.ts';
import { toolHistoryIsValid, type HistoryMessage } from '../../lib/06-production-patterns.ts';

let history: HistoryMessage[] = [{ role: 'user', blocks: [{ type: 'text' }] }];
let issued = 0;
let answered = 0;
let compacted: HistoryMessage[] = history;
let keep = 0;
let pairsBefore = 0;

const ids = ['t1', 't2', 't3'];

export const issueToolUse = () => {
  if (issued >= 3 || issued > answered) return;
  const id = ids[issued]!;
  history = [...history, { role: 'assistant', blocks: [{ type: 'tool_use', id }] }];
  issued += 1;
};

export const answerToolUse = () => {
  if (answered >= issued) return;
  const id = ids[answered]!;
  history = [...history, { role: 'user', blocks: [{ type: 'tool_result', toolUseId: id }] }];
  answered += 1;
};

export const compact = (keepPairs: 0 | 1) => {
  keep = keepPairs;
  pairsBefore = answered;
  compacted = compactToolPairs(history, keepPairs);
};

const completePairs = (messages: HistoryMessage[]): number =>
  messages.reduce(
    (sum, message) => sum + message.blocks.filter((block) => block.type === 'tool_result').length,
    0,
  );

// Invariant: [Module 04 §2.2](../../../modules/04-agent-harness-and-orchestration-engineering.md#tool-pair-compaction-invariant)
// The compacted history is a valid complete-pair sequence (no orphan tool_result, no completed
// tool_use without its result, pending tail kept), keeps exactly min(keepPairs, pairs before)
// complete pairs, and keeps the initial user text.
export const compactionKeepsHistoryValid = (): boolean =>
  toolHistoryIsValid(compacted, true) &&
  completePairs(compacted) === Math.min(keep, pairsBefore) &&
  compacted[0]?.blocks[0]?.type === 'text';
