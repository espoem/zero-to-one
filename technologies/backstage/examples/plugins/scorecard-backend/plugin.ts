import { coreServices, createBackendPlugin } from '@backstage/backend-plugin-api';
import { stringifyEntityRef } from '@backstage/catalog-model';
import { NotAllowedError, NotFoundError } from '@backstage/errors';
import { catalogServiceRef } from '@backstage/plugin-catalog-node';
import { AuthorizeResult, createPermission } from '@backstage/plugin-permission-common';
import Router from 'express-promise-router';
import { scoreEntity } from './score.ts';
import { ScoreStore } from './store.ts';

export const refreshPermission = createPermission({
  name: 'scorecard.refresh',
  attributes: { action: 'update' },
});

/** Rates the entries of the catalog. */
export const scorecardPlugin = createBackendPlugin({
  pluginId: 'scorecard',
  register(env) {
    env.registerInit({
      deps: {
        auth: coreServices.auth,
        catalog: catalogServiceRef,
        database: coreServices.database,
        httpAuth: coreServices.httpAuth,
        httpRouter: coreServices.httpRouter,
        logger: coreServices.logger,
        permissions: coreServices.permissions,
        permissionsRegistry: coreServices.permissionsRegistry,
        scheduler: coreServices.scheduler,
        config: coreServices.rootConfig,
      },
      async init({ auth, catalog, database, httpAuth, httpRouter, logger, permissions, ...rest }) {
        const store = new ScoreStore(database);
        await store.prepare();
        rest.permissionsRegistry.addPermissions([refreshPermission]);

        const refresh = async (): Promise<number> => {
          const credentials = await auth.getOwnServiceCredentials();
          const { items } = await catalog.getEntities({}, { credentials });
          const refs = new Set(items.map((entity) => stringifyEntityRef(entity)));
          const components = items.filter((entity) => entity.kind === 'Component');
          await store.replaceAll(
            new Map(
              components.map((entity) => [stringifyEntityRef(entity), scoreEntity(entity, refs)]),
            ),
          );
          logger.info(`Rated ${components.length} components`);
          return components.length;
        };
        // A global task runs on one instance only, even when the backend has several.
        await rest.scheduler.scheduleTask({
          id: 'refresh-scores',
          frequency: { seconds: rest.config.getOptionalNumber('scorecard.refreshSeconds') ?? 600 },
          timeout: { minutes: 1 },
          scope: 'global',
          fn: async () => {
            await refresh();
          },
        });

        // This router passes a rejected promise on to the error handler. The one of Express 4 does not.
        const router = Router();
        router.get('/scores/:kind/:namespace/:name', async (request, response) => {
          const { kind, namespace, name } = request.params;
          const credentials = await httpAuth.credentials(request, { allow: ['user', 'service'] });
          // The catalog decides whether this caller may see the entity.
          const entity = await catalog.getEntityByRef({ kind, namespace, name }, { credentials });
          const score = entity && (await store.find(stringifyEntityRef(entity)));
          if (!score) throw new NotFoundError(`No score for ${kind}:${namespace}/${name}`);
          response.json(score);
        });
        router.post('/refresh', async (request, response) => {
          const credentials = await httpAuth.credentials(request, { allow: ['user', 'service'] });
          const [decision] = await permissions.authorize([{ permission: refreshPermission }], {
            credentials,
          });
          if (decision?.result !== AuthorizeResult.ALLOW) throw new NotAllowedError('Not allowed');
          response.json({ rated: await refresh() });
        });
        httpRouter.use(router);
      },
    });
  },
});

export default scorecardPlugin;
