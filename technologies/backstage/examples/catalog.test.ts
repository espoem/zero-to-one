import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { createBackendModule } from '@backstage/backend-plugin-api';
import { mockServices, startTestBackend } from '@backstage/backend-test-utils';
import type { Entity } from '@backstage/catalog-model';
import {
  catalogProcessingExtensionPoint,
  type EntityProviderConnection,
} from '@backstage/plugin-catalog-node';

// Real processing, stitching and API of the catalog with a database in memory.
let connection: EntityProviderConnection;
let backend: Awaited<ReturnType<typeof startTestBackend>>;

const provider = createBackendModule({
  pluginId: 'catalog',
  moduleId: 'test-provider',
  register(env) {
    env.registerInit({
      deps: { processing: catalogProcessingExtensionPoint },
      async init({ processing }) {
        processing.addEntityProvider({
          getProviderName: () => 'test',
          connect: async (given) => {
            connection = given;
          },
        });
      },
    });
  },
});

const repository = 'url:https://git.example.com/shop';

function entity(
  kind: string,
  name: string,
  spec: Record<string, string | string[]>,
  location = repository,
): Entity {
  return {
    apiVersion: 'backstage.io/v1alpha1',
    kind,
    metadata: {
      name,
      annotations: {
        'backstage.io/managed-by-location': location,
        'backstage.io/managed-by-origin-location': location,
      },
    },
    spec,
  };
}
const component = (name: string, more: Record<string, string | string[]> = {}): Entity =>
  entity('Component', name, { type: 'service', lifecycle: 'production', owner: 'shop', ...more });

async function setAll(...entities: Entity[]): Promise<void> {
  await connection.applyMutation({
    type: 'full',
    entities: entities.map((item) => ({ entity: item, locationKey: 'test' })),
  });
}

async function find(ref: string): Promise<Entity | undefined> {
  const url = `http://localhost:${backend.server.port()}/api/catalog/entities/by-name/${ref}`;
  const response = await fetch(url);
  return response.ok ? ((await response.json()) as Entity) : undefined;
}

/** Processing runs in the background, so a change needs a moment. */
async function eventually(what: string, check: () => Promise<boolean>): Promise<void> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  assert.fail(`not reached: ${what}`);
}

const relations = (item?: Entity): string[] =>
  (item?.relations ?? []).map((relation) => `${relation.type} ${relation.targetRef}`);

describe('the catalog backend', () => {
  const folder = mkdtempSync(join(tmpdir(), 'catalog-'));

  before(async () => {
    const { metadata, ...rest } = component('invoices');
    // YAML also reads JSON.
    const text = JSON.stringify({ ...rest, metadata: { name: metadata.name } });
    writeFileSync(join(folder, 'invoices.yaml'), text);
    backend = await startTestBackend({
      features: [
        import('@backstage/plugin-catalog-backend'),
        provider,
        mockServices.rootConfig.factory({
          data: {
            backend: { baseUrl: 'http://localhost' },
            catalog: { processingInterval: { seconds: 1 } },
          },
        }),
      ],
    });
  });
  after(async () => {
    await backend.stop();
    rmSync(folder, { recursive: true });
  });

  test('one owner field makes a relation in both directions', async () => {
    await setAll(component('orders'), entity('Group', 'shop', { type: 'team', children: [] }));
    await eventually('relation at the group', async () =>
      relations(await find('group/default/shop')).includes('ownerOf component:default/orders'),
    );
    assert.ok(
      relations(await find('component/default/orders')).includes('ownedBy group:default/shop'),
    );
  });

  test('a reference to an entity that does not exist is no error', async () => {
    await setAll(component('orders', { owner: 'team-that-left' }));
    await eventually('dangling relation', async () =>
      relations(await find('component/default/orders')).includes(
        'ownedBy group:default/team-that-left',
      ),
    );
    assert.equal(await find('group/default/team-that-left'), undefined);
  });

  test('a full mutation removes what is missing', async () => {
    await setAll(component('orders'), component('invoices'));
    await eventually('both', async () => Boolean(await find('component/default/invoices')));
    await setAll(component('orders'));
    await eventually('one', async () => !(await find('component/default/invoices')));
    assert.ok(await find('component/default/orders'));
  });

  test('an invalid new version does not replace the last good one', async () => {
    await setAll(component('orders'));
    await eventually('the first version', async () =>
      Boolean(await find('component/default/orders')),
    );
    const broken = component('orders');
    delete broken.spec?.['owner'];
    await setAll(broken, component('later'));
    await eventually('the next entity', async () => Boolean(await find('component/default/later')));
    assert.equal((await find('component/default/orders'))?.spec?.['owner'], 'shop');
  });

  /** A location that points to a file with the component `invoices`. */
  async function setLocation(origin: string, target: string, marker: string): Promise<void> {
    const location = entity('Location', 'root', { type: 'file', targets: [target] }, origin);
    await setAll(location, component(marker));
    await eventually(marker, async () => Boolean(await find(`component/default/${marker}`)));
    // One more round of processing, so that something wrong would have time to appear.
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }

  test('a location brings its entities and takes them away', async () => {
    await setLocation(`file:${folder}/root.yaml`, './invoices.yaml', 'first-marker');
    await eventually('the child', async () => Boolean(await find('component/default/invoices')));
    await setAll(component('orders'));
    await eventually('no child', async () => !(await find('component/default/invoices')));
    await eventually('no location', async () => !(await find('location/default/root')));
  });

  test('a new location with a missing file is not visible', async () => {
    await setLocation(`file:${folder}/root.yaml`, './missing.yaml', 'second-marker');
    assert.equal(await find('location/default/root'), undefined);
  });

  test('a location from a repository cannot read files of the server', async () => {
    await setLocation(repository, join(folder, 'invoices.yaml'), 'third-marker');
    assert.equal(await find('location/default/root'), undefined);
    assert.equal(await find('component/default/invoices'), undefined);
  });
});
