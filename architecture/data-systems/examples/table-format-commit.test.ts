import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import {
  type FileChange,
  type TableVersion,
  TableCatalog,
  applyChange,
  commitChange,
} from './lib/table-format-commit.ts';

/** Lets other writers commit between the read and the swap of the writer under test. */
class RacingCatalog extends TableCatalog {
  private readonly rivals: FileChange[];

  constructor(rivals: readonly FileChange[]) {
    super();
    this.rivals = [...rivals];
  }

  override swap(expectedVersion: number, next: TableVersion): boolean {
    const rival = this.rivals.shift();
    if (rival !== undefined) {
      const base = this.load();
      super.swap(base.version, applyChange(base, rival)!);
    }
    return super.swap(expectedVersion, next);
  }
}

const append = (...add: string[]): FileChange => ({ add, remove: [] });

describe('Commit of a table format', () => {
  it('a reader keeps its version while a writer commits', () => {
    const catalog = new TableCatalog();
    commitChange(catalog, append('a'));
    const seen = catalog.load();
    commitChange(catalog, { add: ['b'], remove: ['a'] });
    assert.deepEqual(seen.files, ['a']);
    assert.deepEqual(catalog.load().files, ['b']);
  });

  it('an append is repeated on the new version and loses no file', () => {
    const catalog = new RacingCatalog([append('rival')]);
    assert.equal(commitChange(catalog, append('mine')), 'committed');
    assert.deepEqual(catalog.load(), { version: 2, files: ['rival', 'mine'] });
  });

  it('a rewrite of a file that another writer replaced is a conflict', () => {
    const catalog = new RacingCatalog([append('a'), { add: ['a2'], remove: ['a'] }]);
    assert.equal(commitChange(catalog, append('lost'), 1), 'gave-up');
    assert.deepEqual(catalog.load().files, ['a']);
    assert.equal(commitChange(catalog, { add: ['compact'], remove: ['a'] }), 'conflict');
    assert.deepEqual(catalog.load().files, ['a2']);
  });

  it('a writer stops after its last attempt', () => {
    const catalog = new RacingCatalog([append('1'), append('2'), append('3')]);
    assert.equal(commitChange(catalog, append('mine'), 2), 'gave-up');
    assert.deepEqual(catalog.load().files, ['1', '2']);
  });

  it('property: every acknowledged append stays in the table, whatever the rivals do', () => {
    fc.assert(
      fc.property(fc.nat(6), fc.integer({ min: 1, max: 8 }), (rivals, attempts) => {
        const catalog = new RacingCatalog(
          Array.from({ length: rivals }, (_, index) => append(`rival-${index}`)),
        );
        const result = commitChange(catalog, append('mine'), attempts);
        assert.equal(result, attempts > rivals ? 'committed' : 'gave-up');
        assert.equal(catalog.load().files.includes('mine'), result === 'committed');
        assert.equal(new Set(catalog.load().files).size, catalog.load().version);
      }),
    );
  });
});
