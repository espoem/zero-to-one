// Seeded-bug copy of compactToolPairs (lib/06-production-patterns.ts) that drops tool_use without its matching tool_result.
import type { HistoryMessage } from '../../../lib/06-production-patterns.ts';

export function compactToolPairs(history: HistoryMessage[], keepPairs: number): HistoryMessage[] {
  const result = history.map((message) => ({ role: message.role, blocks: [...message.blocks] }));
  const allUses = result.flatMap((message) =>
    message.blocks.flatMap((block) => (block.type === 'tool_use' && block.id ? [block.id] : [])),
  );
  const allResults = new Set(
    result.flatMap((message) =>
      message.blocks.flatMap((block) =>
        block.type === 'tool_result' && block.toolUseId ? [block.toolUseId] : [],
      ),
    ),
  );
  const completePairIds = allUses.filter((id) => allResults.has(id));
  const pendingId = allUses.find((id) => !allResults.has(id));
  while (completePairIds.length > keepPairs) {
    const oldest = completePairIds.shift();
    if (!oldest) break;
    for (let i = result.length - 1; i >= 0; i--) {
      const message = result[i]!;
      // SEEDED BUG: drops tool_use only, leaving the matching tool_result orphaned.
      const filtered = message.blocks.filter((block) => block.id !== oldest);
      if (filtered.length === 0) {
        result.splice(i, 1);
      } else {
        message.blocks = filtered;
      }
    }
  }
  // Never delete a trailing in-flight tool_use; its future result would become an orphan.
  if (pendingId) {
    const stillPresent = result.some((message) =>
      message.blocks.some((block) => block.type === 'tool_use' && block.id === pendingId),
    );
    if (!stillPresent) throw new Error('compaction dropped pending tool_use');
  }
  return result;
}
