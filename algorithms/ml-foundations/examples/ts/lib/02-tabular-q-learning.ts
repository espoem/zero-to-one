export interface Transition {
  readonly next: number;
  readonly reward: number;
  /** True only when the task itself ends, never when a step limit cuts the episode. */
  readonly terminal: boolean;
}

/** A finite deterministic decision process: `transitions[state][action]`. */
export interface DecisionProcess {
  readonly transitions: readonly (readonly Transition[])[];
  readonly gamma: number;
}

export type QTable = number[][];

export interface QLearningOptions {
  readonly start: number;
  readonly episodes: number;
  readonly maxSteps: number;
  readonly alpha: number;
  readonly epsilon: number;
  /** Returns a number in [0, 1). Inject a seeded generator for repeatable runs. */
  readonly random: () => number;
}

function zeroTable(process: DecisionProcess): QTable {
  return process.transitions.map((actions) => actions.map(() => 0));
}

export function greedyAction(q: QTable, state: number): number {
  const values = q[state]!;
  return values.indexOf(Math.max(...values));
}

export function tdTarget(q: QTable, { next, reward, terminal }: Transition, gamma: number): number {
  return terminal ? reward : reward + gamma * Math.max(...q[next]!);
}

export function qLearning(process: DecisionProcess, options: QLearningOptions): QTable {
  const { start, episodes, maxSteps, alpha, epsilon, random } = options;
  if (!(alpha > 0 && alpha <= 1)) throw new RangeError('alpha must be in (0, 1]');
  if (!(epsilon >= 0 && epsilon <= 1)) throw new RangeError('epsilon must be in [0, 1]');
  if (!(process.gamma >= 0 && process.gamma < 1)) throw new RangeError('gamma must be in [0, 1)');

  const q = zeroTable(process);
  for (let episode = 0; episode < episodes; episode += 1) {
    let state = start;
    for (let step = 0; step < maxSteps; step += 1) {
      const actions = process.transitions[state]!;
      const action =
        random() < epsilon ? Math.floor(random() * actions.length) : greedyAction(q, state);
      const transition = actions[action]!;
      q[state]![action]! += alpha * (tdTarget(q, transition, process.gamma) - q[state]![action]!);
      if (transition.terminal) break;
      state = transition.next;
    }
  }
  return q;
}

/** Oracle that knows the process: applies the Bellman optimality equation until nothing changes. */
export function valueIteration(process: DecisionProcess, tolerance = 1e-12): QTable {
  let q = zeroTable(process);
  for (;;) {
    const improved = process.transitions.map((actions) =>
      actions.map((transition) => tdTarget(q, transition, process.gamma)),
    );
    const change = Math.max(
      ...improved.flatMap((values, s) => values.map((value, a) => Math.abs(value - q[s]![a]!))),
    );
    q = improved;
    if (change <= tolerance) return q;
  }
}

function softmax(logits: readonly number[]): number[] {
  const highest = Math.max(...logits);
  const weights = logits.map((logit) => Math.exp(logit - highest));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  return weights.map((weight) => weight / total);
}

export function expectedReward(logits: readonly number[], rewards: readonly number[]): number {
  return softmax(logits).reduce((sum, p, action) => sum + p * rewards[action]!, 0);
}

/** Exact policy gradient of a one-step task: E[grad log pi(a) * (reward(a) - baseline)]. */
export function policyGradient(
  logits: readonly number[],
  rewards: readonly number[],
  baseline = 0,
): number[] {
  const policy = softmax(logits);
  return logits.map((_, parameter) =>
    policy.reduce((sum, p, action) => {
      const score = (action === parameter ? 1 : 0) - policy[parameter]!;
      return sum + p * score * (rewards[action]! - baseline);
    }, 0),
  );
}
