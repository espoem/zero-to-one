import { canRead, type Schema } from '../../../lib/08-avro.ts';

export type Compatibility =
  | 'NONE'
  | 'BACKWARD'
  | 'BACKWARD_TRANSITIVE'
  | 'FORWARD'
  | 'FORWARD_TRANSITIVE'
  | 'FULL'
  | 'FULL_TRANSITIVE';

/** Stores the versions of each subject and refuses a version that breaks the chosen rule. */
export class SchemaRegistryLatestOnly {
  private readonly schemas: Schema[] = [];
  private readonly subjects = new Map<string, number[]>();
  private readonly compatibility: Compatibility;

  constructor(compatibility: Compatibility = 'BACKWARD') {
    this.compatibility = compatibility;
  }

  /** Returns the ID of the schema. The same schema has the same ID in every subject. */
  register(subject: string, schema: Schema): number {
    const text = JSON.stringify(schema);
    const known = this.schemas.findIndex((other) => JSON.stringify(other) === text) + 1;
    const versions = this.subjects.get(subject) ?? [];
    if (versions.includes(known)) return known;
    if (!this.accepts(schema, versions)) throw new Error('incompatible schema');
    const id = known || this.schemas.push(schema);
    this.subjects.set(subject, [...versions, id]);
    return id;
  }

  byId(id: number): Schema {
    const schema = this.schemas[id - 1];
    if (!schema) throw new RangeError(`unknown schema ID ${id}`);
    return schema;
  }

  versions(subject: string): Schema[] {
    return (this.subjects.get(subject) ?? []).map((id) => this.byId(id));
  }

  private accepts(schema: Schema, versions: readonly number[]): boolean {
    const [mode] = this.compatibility.split('_');
    const compared = versions.slice(-1);
    return compared.every((id) => {
      const other = this.byId(id);
      if ((mode === 'BACKWARD' || mode === 'FULL') && !canRead(schema, other)) return false;
      return !((mode === 'FORWARD' || mode === 'FULL') && !canRead(other, schema));
    });
  }
}
