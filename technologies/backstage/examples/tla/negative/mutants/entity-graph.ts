// Faithful copy that uses the broken pruneOnDelete of this folder.
import { pruneOnDelete, type Edge } from './prune-on-delete.ts';

/** The part of the catalog that knows why an entity exists. */
export class EntityGraph {
  edges: Edge[] = [];
  entities: string[] = [];

  /** A provider or an entity puts an entity into the catalog. An unknown entity cannot emit. */
  emit(source: string, target: string): void {
    if (!source.startsWith('provider:') && !this.entities.includes(source)) return;
    if (this.edges.some((edge) => edge.source === source && edge.target === target)) return;
    this.edges = [...this.edges, { source, target }];
    if (!this.entities.includes(target)) this.entities = [...this.entities, target];
  }

  /** A provider removes an entity, and with it all entities that have no other origin. */
  remove(provider: string, entity: string): void {
    const gone = pruneOnDelete(this.edges, provider, entity);
    this.entities = this.entities.filter((name) => !gone.includes(name));
    this.edges = this.edges.filter(
      (edge) =>
        !gone.includes(edge.source) && !(edge.source === provider && edge.target === entity),
    );
  }
}
