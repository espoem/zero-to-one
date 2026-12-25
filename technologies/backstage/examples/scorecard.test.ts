import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mockCredentials, mockServices, startTestBackend } from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import { catalogServiceMock } from '@backstage/plugin-catalog-node/testUtils';
import { AuthorizeResult } from '@backstage/plugin-permission-common';
import { scorecardPlugin } from './plugins/scorecard-backend/plugin.ts';
import { scoreEntity } from './plugins/scorecard-backend/score.ts';

const orders: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Component',
  metadata: { name: 'orders', description: 'Stores orders' },
  relations: [{ type: 'ownedBy', targetRef: 'group:default/shop' }],
};
const shop: Entity = {
  apiVersion: 'backstage.io/v1alpha1',
  kind: 'Group',
  metadata: { name: 'shop' },
};

async function start(entities: Entity[], result: AuthorizeResult.ALLOW | AuthorizeResult.DENY) {
  const backend = await startTestBackend({
    features: [
      scorecardPlugin,
      catalogServiceMock.factory({ entities }),
      mockServices.permissions.factory({ result }),
    ],
  });
  const url = `http://localhost:${backend.server.port()}/api/scorecard`;
  return { backend, url };
}

test('an owner that is only a name does not count', () => {
  assert.equal(scoreEntity(orders, new Set(['group:default/shop'])).percent, 50);
  assert.equal(scoreEntity(orders, new Set()).percent, 25);
});

test('a score is stored and can be read', async () => {
  const { backend, url } = await start([orders, shop], AuthorizeResult.ALLOW);
  try {
    const refresh = await fetch(`${url}/refresh`, { method: 'POST' });
    assert.deepEqual(await refresh.json(), { rated: 1 });
    const response = await fetch(`${url}/scores/component/default/orders`);
    assert.equal(((await response.json()) as { percent: number }).percent, 50);
  } finally {
    await backend.stop();
  }
});

test('a caller without the permission cannot refresh', async () => {
  const { backend, url } = await start([orders, shop], AuthorizeResult.DENY);
  try {
    assert.equal((await fetch(`${url}/refresh`, { method: 'POST' })).status, 403);
  } finally {
    await backend.stop();
  }
});

test('a request without a login gets 401', async () => {
  const { backend, url } = await start([orders], AuthorizeResult.ALLOW);
  try {
    const headers = { authorization: mockCredentials.none.header() };
    assert.equal((await fetch(`${url}/scores/component/default/orders`, { headers })).status, 401);
  } finally {
    await backend.stop();
  }
});

test('an entity without a score is not found', async () => {
  const { backend, url } = await start([orders], AuthorizeResult.ALLOW);
  try {
    assert.equal((await fetch(`${url}/scores/component/default/unknown`)).status, 404);
  } finally {
    await backend.stop();
  }
});
