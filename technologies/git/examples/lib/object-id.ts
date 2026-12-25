import { createHash } from 'node:crypto';

export type ObjectType = 'blob' | 'tree' | 'commit' | 'tag';
export type HashName = 'sha1' | 'sha256';

export interface TreeEntry {
  mode: '100644' | '100755' | '120000' | '40000' | '160000';
  name: string;
  id: string;
}

/** The id of an object: the hash of its type, its length in bytes, a zero byte and its content. */
export function objectId(type: ObjectType, content: Uint8Array, hash: HashName = 'sha1'): string {
  return createHash(hash).update(`${type} ${content.byteLength}\0`).update(content).digest('hex');
}

/** The content of a tree. Git compares the name of a folder as if it ended with a slash. */
export function treeContent(entries: readonly TreeEntry[]): Buffer {
  const key = ({ mode, name }: TreeEntry) => Buffer.from(mode === '40000' ? `${name}/` : name);
  return Buffer.concat(
    entries
      .toSorted((a, b) => Buffer.compare(key(a), key(b)))
      .flatMap(({ mode, name, id }) => [Buffer.from(`${mode} ${name}\0`), Buffer.from(id, 'hex')]),
  );
}
