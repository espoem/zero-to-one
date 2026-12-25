import { fetchApiRef, useApi } from '@backstage/frontend-plugin-api';
import { useEffect, useState } from 'react';

interface Score {
  percent: number;
  checks: { name: string; passed: boolean }[];
}

/** Shows the score of one entity. The backend decides what the user may see. */
export function ScoreCard({ entityPath }: { entityPath: string }) {
  const { fetch } = useApi(fetchApiRef);
  const [state, setState] = useState<Score | 'loading' | 'missing'>('loading');

  useEffect(() => {
    let current = true;
    const load = async (): Promise<Score | 'missing'> => {
      const response = await fetch(`plugin://scorecard/scores/${entityPath}`);
      return response.ok ? ((await response.json()) as Score) : 'missing';
    };
    load().then(
      (score) => current && setState(score),
      () => current && setState('missing'),
    );
    // An answer for an entity that is no longer shown must not replace the new one.
    return () => {
      current = false;
    };
  }, [fetch, entityPath]);

  if (state === 'loading') return <p>Loading the score</p>;
  if (state === 'missing') return <p>No score yet</p>;
  return (
    <section aria-label="Score">
      <p>{state.percent} percent</p>
      <ul>
        {state.checks.map((check) => (
          <li key={check.name}>
            {check.passed ? 'Passed' : 'Open'}: {check.name}
          </li>
        ))}
      </ul>
    </section>
  );
}
