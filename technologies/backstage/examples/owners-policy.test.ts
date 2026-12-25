import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  catalogEntityDeletePermission,
  catalogEntityReadPermission,
  catalogLocationCreatePermission,
  catalogLocationDeletePermission,
} from '@backstage/plugin-catalog-common/alpha';
import { AuthorizeResult, createPermission } from '@backstage/plugin-permission-common';
import type { PolicyQueryUser } from '@backstage/plugin-permission-node';
import { OwnersPolicy } from './plugins/permission-module-owners/policy.ts';

const user = {} as PolicyQueryUser;
const policy = (...claims: string[]) => new OwnersPolicy(async () => claims);
const refresh = createPermission({ name: 'scorecard.refresh', attributes: { action: 'update' } });

test('deleting an entity depends on its owner', async () => {
  const decision = await policy('group:default/shop').handle(
    { permission: catalogEntityDeletePermission },
    user,
  );
  assert.equal(decision.result, AuthorizeResult.CONDITIONAL);
  assert.match(JSON.stringify(decision), /IS_ENTITY_OWNER.*group:default\/shop/);
});

test('without a user only reading is allowed', async () => {
  const read = await policy().handle({ permission: catalogEntityReadPermission });
  const remove = await policy().handle({ permission: catalogEntityDeletePermission });
  assert.equal(read.result, AuthorizeResult.ALLOW);
  assert.equal(remove.result, AuthorizeResult.DENY);
});

test('only the platform team refreshes the scores', async () => {
  const shop = await policy('group:default/shop').handle({ permission: refresh }, user);
  const platform = await policy('group:default/platform').handle({ permission: refresh }, user);
  assert.equal(shop.result, AuthorizeResult.DENY);
  assert.equal(platform.result, AuthorizeResult.ALLOW);
});

test('only the platform team registers and removes locations', async () => {
  for (const permission of [catalogLocationCreatePermission, catalogLocationDeletePermission]) {
    const shop = await policy('group:default/shop').handle({ permission }, user);
    const platform = await policy('group:default/platform').handle({ permission }, user);
    assert.equal(shop.result, AuthorizeResult.DENY);
    assert.equal(platform.result, AuthorizeResult.ALLOW);
  }
});
