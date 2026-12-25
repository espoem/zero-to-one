import { createBackend } from '@backstage/backend-defaults';

// The features of the portal. Each one is a plugin or a module of a plugin.
const backend = createBackend();
backend.add(import('@backstage/plugin-auth-backend'));
backend.add(import('@backstage/plugin-auth-backend-module-guest-provider'));
backend.add(import('@backstage/plugin-catalog-backend'));
backend.add(import('@backstage/plugin-catalog-backend-module-scaffolder-entity-model'));
backend.add(import('@backstage/plugin-permission-backend'));
backend.add(import('@backstage/plugin-scaffolder-backend'));
backend.add(import('../plugins/catalog-module-folders/folder-provider.ts'));
backend.add(import('../plugins/permission-module-owners/policy.ts'));
backend.add(import('../plugins/scaffolder-module-shop/publish-folder.ts'));
backend.add(import('../plugins/scorecard-backend/plugin.ts'));
await backend.start();
