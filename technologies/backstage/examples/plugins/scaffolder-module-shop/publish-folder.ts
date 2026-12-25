import { cpSync, existsSync } from 'node:fs';
import {
  coreServices,
  createBackendModule,
  resolveSafeChildPath,
} from '@backstage/backend-plugin-api';
import { ConflictError } from '@backstage/errors';
import {
  createTemplateAction,
  scaffolderActionsExtensionPoint,
} from '@backstage/plugin-scaffolder-node';

/** Publishes the workspace as a new repository. Here, a repository is a folder. */
export function createPublishFolderAction(root: string) {
  return createTemplateAction({
    id: 'shop:publish:folder',
    description: 'Publishes the workspace as a new repository.',
    supportsDryRun: true,
    schema: {
      input: { name: (z) => z.string().regex(/^[a-z][a-z0-9-]{1,40}$/) },
      output: { remoteUrl: (z) => z.string() },
    },
    async handler(ctx) {
      const target = resolveSafeChildPath(root, ctx.input.name);
      if (existsSync(target)) throw new ConflictError(`${ctx.input.name} already exists`);
      ctx.output('remoteUrl', `https://git.example.com/${ctx.input.name}`);
      if (ctx.isDryRun) return;
      cpSync(ctx.workspacePath, target, { recursive: true });
      ctx.logger.info(`Published ${ctx.input.name}`);
    },
  });
}

export default createBackendModule({
  pluginId: 'scaffolder',
  moduleId: 'shop',
  register(env) {
    env.registerInit({
      deps: { actions: scaffolderActionsExtensionPoint, config: coreServices.rootConfig },
      async init({ actions, config }) {
        actions.addActions(createPublishFolderAction(config.getString('folders.root')));
      },
    });
  },
});
