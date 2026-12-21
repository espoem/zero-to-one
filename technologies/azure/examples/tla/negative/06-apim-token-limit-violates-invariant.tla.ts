// Seeded-bug spec: mutant allows tokens beyond the per-minute limit, violating withinTokenLimit (exit 12).
// Bounds: tokensPerMinute 2, one counter key ('sub-alpha'), requested tokens {1, 2}, fixed nowMs = 0, at most 4 steps. Unmodeled: time-based refill, multiple counter keys, and APIM policy evaluation against live backends.
// Implementation: technologies/azure/examples/lib/azure-state.ts (ApimLlmTokenLimiter).
import { ApimLlmTokenLimiterBug as ApimLlmTokenLimiter } from './mutants/06-apim-token-limit-bug.ts';

let limiter = new ApimLlmTokenLimiter(2);
let steps = 0;
let acceptedTokens = 0;

export const consume = (requested: 1 | 2) => {
  if (steps >= 4) return;
  const result = limiter.consume('sub-alpha', requested, 0);
  if (result.allowed) acceptedTokens += requested;
  steps += 1;
};

// Invariant: [Module 06 §5.3](../../../modules/06-serverless-messaging-and-event-integration.md#53-ai-gateway-policies) — the APIM token-limit counter never grants more than tokens-per-minute for a counter key within one minute; excess requests receive 429.
export const withinTokenLimit = (): boolean => acceptedTokens <= 2;
