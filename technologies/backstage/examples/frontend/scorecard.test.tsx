import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { fetchApiRef } from '@backstage/frontend-plugin-api';
import { renderTestApp } from '@backstage/frontend-test-utils';
import { cleanup, screen } from '@testing-library/react';
import { scorecardPlugin } from '../plugins/scorecard/plugin.tsx';

afterEach(cleanup);

/** Starts a real app with the plugin. Only the network is replaced. */
function open(answer: () => Promise<Response>, path = '/scorecard', config = {}): string[] {
  const requests: string[] = [];
  renderTestApp({
    features: [scorecardPlugin],
    initialRouteEntries: [path],
    config,
    apis: [
      [
        fetchApiRef,
        {
          fetch: async (input: RequestInfo | URL) => {
            requests.push(String(input));
            return answer();
          },
        },
      ],
    ],
  });
  return requests;
}
const score = async (): Promise<Response> =>
  Response.json({ percent: 75, checks: [{ name: 'has a description', passed: false }] });

test('the page shows the score from the backend', async () => {
  const requests = open(score);
  assert.ok(await screen.findByText('75 percent'));
  assert.ok(await screen.findByText('Open: has a description'));
  assert.deepEqual(requests, ['plugin://scorecard/scores/component/default/order-service']);
});

test('a missing score is a message and no crash', async () => {
  open(async () => new Response(null, { status: 404 }));
  assert.ok(await screen.findByText('No score yet'));
});

test('the configuration moves the page without a change of the plugin', async () => {
  const extensions = [{ 'page:scorecard': { config: { path: '/quality' } } }];
  open(score, '/quality', { app: { extensions } });
  assert.ok(await screen.findByText('75 percent'));
});
