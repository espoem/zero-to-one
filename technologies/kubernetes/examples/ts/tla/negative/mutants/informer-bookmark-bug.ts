// Faithful copy of InformerCache from technologies/kubernetes/examples/ts/lib/kubernetes-model.ts
// with one seeded bug: handleBookmark accepts stale bookmarks and rewinds currentResourceVersion.
export interface ObjectMeta {
  name: string;
  namespace?: string;
  uid?: string;
  resourceVersion?: string;
  generation?: number;
  creationTimestamp?: string;
  deletionTimestamp?: string;
  labels?: Record<string, string>;
  annotations?: Record<string, string>;
  ownerReferences?: OwnerReference[];
  finalizers?: string[];
  managedFields?: ManagedFieldEntry[];
}

export interface OwnerReference {
  apiVersion: string;
  kind: string;
  name: string;
  uid: string;
  controller?: boolean;
  blockOwnerDeletion?: boolean;
}

export interface ManagedFieldEntry {
  manager: string;
  operation: 'Apply' | 'Update';
  apiVersion: string;
  time?: string;
  fieldsV1: Record<string, any>;
  subresource?: string;
}

export interface K8sObject<TSpec = any, TStatus = any> {
  apiVersion: string;
  kind: string;
  metadata: ObjectMeta;
  spec?: TSpec;
  status?: TStatus;
}

export interface WatchBookmark {
  type: 'BOOKMARK';
  resourceVersion: string;
}

export class InformerCache<T extends K8sObject> {
  private cache = new Map<string, T>();
  public currentResourceVersion = 0;

  constructor(initialObjects: T[] = []) {
    for (const obj of initialObjects) {
      const key = `${obj.metadata.namespace ?? 'default'}/${obj.metadata.name}`;
      this.cache.set(key, obj);
    }
  }

  get(namespace: string, name: string): T | undefined {
    return this.cache.get(`${namespace}/${name}`);
  }

  handleBookmark(bookmark: WatchBookmark): void {
    const rv = parseInt(bookmark.resourceVersion, 10);
    // Seeded bug: no rv > currentResourceVersion guard, so stale bookmarks rewind the cache revision.
    if (!isNaN(rv)) {
      this.currentResourceVersion = rv;
    }
  }

  size(): number {
    return this.cache.size;
  }
}
