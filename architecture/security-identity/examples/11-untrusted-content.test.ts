import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import fc from 'fast-check';
import {
  acceptImage,
  escapeHtml,
  firewallMatches,
  jsonForScriptElement,
  pickFields,
  safeLinkUrl,
} from './lib/11-untrusted-content.ts';

const PAGE = 'https://app.example/profile';

describe('Module 11: cross-site scripting by output context', () => {
  it('escaped text contains no character that ends text or a quoted attribute', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary' }), (text) => {
        assert.doesNotMatch(escapeHtml(text), /[<>"']/);
      }),
    );
  });

  it('HTML escaping does not protect a link or an unquoted attribute', () => {
    const link = 'javascript:alert(1)';
    assert.equal(escapeHtml(link), link);

    const attribute = 'x onmouseover=alert(1)';
    assert.equal(`<p title=${escapeHtml(attribute)}>`, '<p title=x onmouseover=alert(1)>');
  });

  it('a prefix check misses script URLs that the URL parser recognises', () => {
    for (const input of ['java\nscript:alert(1)', ' javascript:alert(1)', 'JaVaScript:alert(1)']) {
      assert.equal(input.startsWith('javascript:'), false);
      assert.equal(safeLinkUrl(input, PAGE), null);
    }
    assert.equal(safeLinkUrl('data:text/html,<script>alert(1)</script>', PAGE), null);
    assert.equal(safeLinkUrl('/orders?id=7', PAGE), 'https://app.example/orders?id=7');
  });

  it('JSON inside a script element cannot close the element', () => {
    const value = { name: '</script><script>alert(1)</script>' };
    assert.match(JSON.stringify(value), /<\/script>/);
    assert.doesNotMatch(jsonForScriptElement(value), /</);
    assert.deepEqual(JSON.parse(jsonForScriptElement(value)), value);
  });
});

describe('Module 11: SQL injection behind the first query', () => {
  function database() {
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE users (name TEXT PRIMARY KEY, password TEXT)');
    const insert = db.prepare('INSERT INTO users VALUES (?, ?)');
    insert.run('admin', 'admin-secret');
    insert.run("admin'--", 'mallory-secret'); // stored safely, with a parameter
    const passwordOf = (name: string) =>
      db.prepare('SELECT password FROM users WHERE name = ?').get(name)?.password;
    return { db, passwordOf };
  }

  it('a stored name changes the account of somebody else when a later query concatenates it', () => {
    const { db, passwordOf } = database();
    const { name } = db.prepare("SELECT name FROM users WHERE password = 'mallory-secret'").get()!;

    db.exec(`UPDATE users SET password = 'new' WHERE name = '${name}'`);

    assert.equal(passwordOf('admin'), 'new');
    assert.equal(passwordOf("admin'--"), 'mallory-secret');
  });

  it('a parameter in the later query changes only the right account', () => {
    const { db, passwordOf } = database();
    db.prepare('UPDATE users SET password = ? WHERE name = ?').run('new', "admin'--");
    assert.equal(passwordOf('admin'), 'admin-secret');
    assert.equal(passwordOf("admin'--"), 'new');
  });

  it('a parameter cannot name a column, so ORDER BY with a parameter does not sort', () => {
    const db = new DatabaseSync(':memory:');
    db.exec("CREATE TABLE items (name TEXT); INSERT INTO items VALUES ('b'), ('a'), ('c')");
    const names = (rows: Record<string, unknown>[]) => rows.map((row) => row.name).join('');
    assert.equal(names(db.prepare('SELECT name FROM items ORDER BY ?').all('name')), 'bac');
    assert.equal(names(db.prepare('SELECT name FROM items ORDER BY name').all()), 'abc');
  });
});

describe('Module 11: fields and files from the client', () => {
  it('extra fields of the body do not reach the record', () => {
    const user = { name: 'Eva', role: 'member' };
    const body = JSON.parse('{"name":"Eva N.","role":"admin"}') as typeof user;

    assert.equal({ ...user, ...body }.role, 'admin');
    assert.deepEqual(
      { ...user, ...pickFields(body, ['name']) },
      { name: 'Eva N.', role: 'member' },
    );
  });

  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

  it('an upload is judged by its bytes and never keeps the name of the client', () => {
    const { storedName, headers } = acceptImage(Uint8Array.from(png), 100);
    assert.match(storedName, /^[0-9a-f-]{36}\.png$/);
    assert.equal(headers['Content-Type'], 'image/png');

    const svg = new TextEncoder().encode('<svg onload="alert(1)"/>');
    assert.throws(() => acceptImage(svg, 100), /type not allowed/);
    assert.throws(() => acceptImage(new Uint8Array(101), 100), /too large/);
  });

  it('a valid signature does not prove that the rest of the file is an image', () => {
    const html = new TextEncoder().encode('<script>alert(1)</script>');
    const { headers } = acceptImage(Uint8Array.from([...png, ...html]), 100);
    assert.deepEqual(headers, {
      'Content-Type': 'image/png',
      'X-Content-Type-Options': 'nosniff',
    });
  });
});

describe('Module 11: what a web application firewall sees', () => {
  const attack = 'comment=%3Cscript%3Ealert(1)%3C/script%3E';

  it('padding moves an attack behind the inspected part of the body', () => {
    assert.equal(firewallMatches(attack, 8192), true);
    assert.equal(firewallMatches(`pad=${'x'.repeat(8192)}&${attack}`, 8192), false);
  });

  it('a second encoding hides an attack from a rule that decodes once', () => {
    const twice = encodeURIComponent('<script>alert(1)</script>').replaceAll('%', '%25');
    assert.equal(firewallMatches(twice, 8192), false);
    assert.match(decodeURIComponent(decodeURIComponent(twice)), /<script>/);
  });

  it('a harmless question about HTML matches the same rule', () => {
    assert.equal(firewallMatches('q=Where do I put the <script> tag?', 8192), true);
  });
});
