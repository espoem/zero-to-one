import type { DatabaseService } from '@backstage/backend-plugin-api';
import type { Score } from './score.ts';

interface Row {
  entity_ref: string;
  percent: number;
  checks: string;
}

/** Keeps the last score of each entity in the database of the plugin. */
export class ScoreStore {
  private readonly database: DatabaseService;

  constructor(database: DatabaseService) {
    this.database = database;
  }

  async prepare(): Promise<void> {
    const client = await this.database.getClient();
    if (await client.schema.hasTable('scores')) return;
    await client.schema.createTable('scores', (table) => {
      table.string('entity_ref').primary();
      table.integer('percent').notNullable();
      table.text('checks').notNullable();
    });
  }

  /** Replaces all scores in one transaction, so a reader never sees half of them. */
  async replaceAll(scores: ReadonlyMap<string, Score>): Promise<void> {
    const client = await this.database.getClient();
    await client.transaction(async (transaction) => {
      await transaction<Row>('scores').delete();
      for (const [entityRef, score] of scores) {
        await transaction<Row>('scores').insert({
          entity_ref: entityRef,
          percent: score.percent,
          checks: JSON.stringify(score.checks),
        });
      }
    });
  }

  async find(entityRef: string): Promise<Score | undefined> {
    const client = await this.database.getClient();
    const row = await client<Row>('scores').where({ entity_ref: entityRef }).first();
    return row && { percent: row.percent, checks: JSON.parse(row.checks) as Score['checks'] };
  }
}
