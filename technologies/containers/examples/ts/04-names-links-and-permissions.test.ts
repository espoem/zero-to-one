import assert from 'node:assert/strict';
import {
  chmodSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, it } from 'node:test';

const isRoot = process.getuid?.() === 0;

describe(
  'Module 04: names, inodes, links and permission bits',
  { skip: process.platform === 'win32' },
  () => {
    let dir = '';
    const at = (name: string) => join(dir, name);

    beforeEach(() => {
      dir = mkdtempSync(join(tmpdir(), 'names-'));
    });
    afterEach(() => {
      rmSync(dir, { recursive: true, force: true });
    });

    it('a hard link is a second name of the same inode, and the data stays until the last name is gone', () => {
      writeFileSync(at('report'), 'v1');
      linkSync(at('report'), at('copy'));
      assert.equal(statSync(at('copy')).ino, statSync(at('report')).ino);
      assert.equal(statSync(at('report')).nlink, 2);
      writeFileSync(at('copy'), 'v2');
      assert.equal(readFileSync(at('report'), 'utf8'), 'v2');
      unlinkSync(at('report'));
      assert.equal(readFileSync(at('copy'), 'utf8'), 'v2');
      assert.equal(statSync(at('copy')).nlink, 1);
    });

    it('a symbolic link is its own inode that stores a path, and it can point to nothing', () => {
      writeFileSync(at('report'), 'v1');
      symlinkSync('report', at('latest'));
      assert.notEqual(lstatSync(at('latest')).ino, statSync(at('report')).ino);
      assert.equal(statSync(at('latest')).ino, statSync(at('report')).ino);
      unlinkSync(at('report'));
      assert.throws(() => readFileSync(at('latest')), { code: 'ENOENT' });
      assert.ok(lstatSync(at('latest')).isSymbolicLink());
    });

    it('a replacement by rename gives the name a new inode, so a hard link keeps the old content', () => {
      writeFileSync(at('app.conf'), 'old');
      linkSync(at('app.conf'), at('held'));
      symlinkSync('app.conf', at('by-name'));
      writeFileSync(at('app.conf.tmp'), 'new');
      renameSync(at('app.conf.tmp'), at('app.conf'));
      assert.equal(readFileSync(at('held'), 'utf8'), 'old');
      assert.equal(readFileSync(at('by-name'), 'utf8'), 'new');
    });

    it('the umask removes bits from the mode of a new file', () => {
      const previous = process.umask(0o027);
      try {
        writeFileSync(at('created'), '', { mode: 0o666 });
        mkdirSync(at('created-dir'), { mode: 0o777 });
      } finally {
        process.umask(previous);
      }
      assert.equal(statSync(at('created')).mode & 0o777, 0o640);
      assert.equal(statSync(at('created-dir')).mode & 0o777, 0o750);
    });

    it(
      'a directory needs x to open a file and r to list the names',
      { skip: isRoot && 'root ignores the bits' },
      () => {
        mkdirSync(at('box'));
        writeFileSync(at('box/note'), 'text');
        try {
          chmodSync(at('box'), 0o100);
          assert.equal(readFileSync(at('box/note'), 'utf8'), 'text');
          assert.throws(() => readdirSync(at('box')), { code: 'EACCES' });
          chmodSync(at('box'), 0o400);
          assert.deepEqual(readdirSync(at('box')), ['note']);
          assert.throws(() => readFileSync(at('box/note')), { code: 'EACCES' });
        } finally {
          chmodSync(at('box'), 0o700);
        }
      },
    );

    it('a read-only file can be deleted by a user who may write to its directory', () => {
      writeFileSync(at('locked'), 'text', { mode: 0o400 });
      unlinkSync(at('locked'));
      assert.deepEqual(readdirSync(dir), []);
    });
  },
);
