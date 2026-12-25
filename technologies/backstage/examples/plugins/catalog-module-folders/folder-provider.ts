import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  coreServices,
  createBackendModule,
  type SchedulerServiceTaskRunner,
} from '@backstage/backend-plugin-api';
import {
  ANNOTATION_LOCATION,
  ANNOTATION_ORIGIN_LOCATION,
  ANNOTATION_SOURCE_LOCATION,
  type Entity,
} from '@backstage/catalog-model';
import {
  catalogProcessingExtensionPoint,
  type EntityProvider,
  type EntityProviderConnection,
} from '@backstage/plugin-catalog-node';
import { parse } from 'yaml';

/** Finds `catalog-info.yaml` in each folder, as a discovery provider does with the repositories of a Git server. */
export class FolderProvider implements EntityProvider {
  private readonly root: string;
  private readonly runner: SchedulerServiceTaskRunner;

  constructor(root: string, runner: SchedulerServiceTaskRunner) {
    this.root = root;
    this.runner = runner;
  }

  /** The name is the owner of the entities in the database. A new name would leave old ones behind. */
  getProviderName(): string {
    return 'folders:default';
  }

  async connect(connection: EntityProviderConnection): Promise<void> {
    await this.runner.run({
      id: `${this.getProviderName()}:refresh`,
      fn: async () => {
        // A full mutation also removes what is missing. So an error while reading must stop it.
        await connection.applyMutation({ type: 'full', entities: this.read() });
      },
    });
  }

  read(): { entity: Entity; locationKey: string }[] {
    return readdirSync(this.root).flatMap((folder) => {
      const file = join(this.root, folder, 'catalog-info.yaml');
      if (!existsSync(file)) return [];
      const entity = parse(readFileSync(file, 'utf8')) as Entity;
      const location = `url:https://git.example.com/${folder}`;
      entity.metadata.annotations = {
        ...entity.metadata.annotations,
        [ANNOTATION_LOCATION]: location,
        [ANNOTATION_ORIGIN_LOCATION]: location,
        [ANNOTATION_SOURCE_LOCATION]: location,
      };
      return [{ entity, locationKey: this.getProviderName() }];
    });
  }
}

export default createBackendModule({
  pluginId: 'catalog',
  moduleId: 'folders',
  register(env) {
    env.registerInit({
      deps: {
        config: coreServices.rootConfig,
        processing: catalogProcessingExtensionPoint,
        scheduler: coreServices.scheduler,
      },
      async init({ config, processing, scheduler }) {
        const runner = scheduler.createScheduledTaskRunner({
          frequency: { seconds: config.getOptionalNumber('folders.seconds') ?? 60 },
          timeout: { seconds: 30 },
        });
        processing.addEntityProvider(new FolderProvider(config.getString('folders.root'), runner));
      },
    });
  },
});
