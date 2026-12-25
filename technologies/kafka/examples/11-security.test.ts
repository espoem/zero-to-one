import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type AccessRequest, type Acl, AclAuthorizer } from './lib/11-acl-authorizer.ts';
import { SaslSession } from './lib/11-sasl-session.ts';
import { clientProof, createCredential, serverSignature, verifyProof } from './lib/11-scram.ts';

const acl = (changes: Partial<Acl>): Acl => ({
  permission: 'Allow',
  principal: 'User:anna',
  host: '*',
  operation: 'Read',
  resourceType: 'Topic',
  pattern: 'Literal',
  name: 'orders',
  ...changes,
});
const read = (changes: Partial<AccessRequest> = {}): AccessRequest => ({
  principal: 'User:anna',
  host: '10.1.2.3',
  operation: 'Read',
  resourceType: 'Topic',
  name: 'orders',
  ...changes,
});

test('nothing is allowed without a rule, except for super users', () => {
  assert.equal(new AclAuthorizer([]).allows(read()), false);
  assert.equal(new AclAuthorizer([], { superUsers: ['User:anna'] }).allows(read()), true);
});

test('one Deny wins over every Allow', () => {
  const authorizer = new AclAuthorizer([
    acl({ principal: 'User:*', pattern: 'Prefixed', name: 'orders' }),
    acl({ permission: 'Deny', name: 'orders-secret' }),
    acl({ name: 'orders-secret' }),
  ]);
  assert.equal(authorizer.allows(read({ name: 'orders-eu' })), true);
  assert.equal(authorizer.allows(read({ name: 'orders-secret' })), false);
  assert.equal(authorizer.allows(read({ name: 'orders-secret', principal: 'User:boris' })), true);
});

test('a prefix also covers names that nobody thought of', () => {
  const authorizer = new AclAuthorizer([acl({ pattern: 'Prefixed', name: 'order' })]);
  assert.equal(authorizer.allows(read({ name: 'orders' })), true);
  assert.equal(authorizer.allows(read({ name: 'order-salaries' })), true);
});

test('an Allow for Read includes Describe, a Deny for Read does not', () => {
  const describe = read({ operation: 'Describe' });
  assert.equal(new AclAuthorizer([acl({})]).allows(describe), true);
  const denied = new AclAuthorizer([
    acl({ permission: 'Deny' }),
    acl({ principal: 'User:*', operation: 'Describe' }),
  ]);
  assert.equal(denied.allows(read()), false);
  assert.equal(denied.allows(describe), true, 'the topic is still visible');
});

test('the first rule for a topic locks out everyone else', () => {
  const before = new AclAuthorizer([], { allowIfNoAcl: true });
  assert.equal(before.allows(read({ principal: 'User:boris' })), true);
  const after = new AclAuthorizer([acl({})], { allowIfNoAcl: true });
  assert.equal(after.allows(read()), true);
  assert.equal(after.allows(read({ principal: 'User:boris' })), false);
});

test('the name * covers every topic, and a prefix may be the whole name', () => {
  assert.equal(new AclAuthorizer([acl({ name: '*' })]).allows(read()), true);
  const whole = new AclAuthorizer([acl({ pattern: 'Prefixed', name: 'orders' })]);
  assert.equal(whole.allows(read()), true);
});

test('Delete and Alter include Describe, AlterConfigs includes DescribeConfigs', () => {
  const allows = (operation: Acl['operation'], requested: AccessRequest['operation']) =>
    new AclAuthorizer([acl({ operation })]).allows(read({ operation: requested }));
  for (const operation of ['Read', 'Write', 'Delete', 'Alter'] as const) {
    assert.equal(allows(operation, 'Describe'), true, operation);
  }
  assert.equal(allows('AlterConfigs', 'DescribeConfigs'), true);
});

test('a host rule can name an address or a range', () => {
  const authorizer = new AclAuthorizer([
    acl({ host: '10.1.0.0/16' }),
    acl({ host: '2001:db8::/32' }),
  ]);
  assert.equal(authorizer.allows(read({ host: '10.1.255.9' })), true);
  assert.equal(authorizer.allows(read({ host: '10.2.0.1' })), false);
  assert.equal(authorizer.allows(read({ host: '2001:db8::7' })), true);
});

const name = fc.constantFrom('a', 'ab', 'abc', 'b', '*');
const principal = fc.constantFrom('User:anna', 'User:boris');
const host = fc.constantFrom('10.1.2.3', '10.2.0.1');
const anyAcl: fc.Arbitrary<Acl> = fc.record({
  permission: fc.constantFrom('Allow', 'Deny'),
  principal: fc.oneof(principal, fc.constant('User:*')),
  host: fc.oneof(host, fc.constantFrom('*', '10.1.0.0/16')),
  operation: fc.constantFrom('All', 'Read', 'Write', 'Describe', 'AlterConfigs'),
  resourceType: fc.constantFrom('Topic', 'Group'),
  pattern: fc.constantFrom('Literal', 'Prefixed'),
  name,
});
const anyRequest: fc.Arbitrary<AccessRequest> = fc.record({
  principal,
  host,
  operation: fc.constantFrom('Read', 'Write', 'Describe', 'DescribeConfigs'),
  resourceType: fc.constantFrom('Topic', 'Group'),
  name: fc.constantFrom('a', 'ab', 'abc', 'b'),
});

test('the index gives the same answer as asking each rule alone', () => {
  fc.assert(
    fc.property(fc.array(anyAcl, { maxLength: 6 }), anyRequest, (acls, request) => {
      // A rule alone answers "allowed" or not. A Deny is recognised by asking its Allow twin.
      const applies = (rule: Acl) => {
        if (rule.permission === 'Allow') return new AclAuthorizer([rule]).allows(request);
        const sameOperation = rule.operation === 'All' || rule.operation === request.operation;
        return (
          sameOperation && new AclAuthorizer([{ ...rule, permission: 'Allow' }]).allows(request)
        );
      };
      const applied = acls.filter(applies);
      const expected =
        applied.some((rule) => rule.permission === 'Allow') &&
        !applied.some((rule) => rule.permission === 'Deny');
      assert.equal(new AclAuthorizer(acls).allows(request), expected);
    }),
  );
});

// The example of RFC 7677, section 3.
const messages =
  'n=user,r=rOprNGfwEbeRWgbNEkqO,' +
  'r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0,s=W22ZaJ0SNY7soEsUEjb6gQ==,i=4096,' +
  'c=biws,r=rOprNGfwEbeRWgbNEkqO%hvYDpWUa2RaTCAfuxFIlj)hNlF$k0';
const salt = Buffer.from('W22ZaJ0SNY7soEsUEjb6gQ==', 'base64');

test('SCRAM gives the values of the example in RFC 7677', () => {
  const credential = createCredential('sha256', 'pencil', salt, 4096);
  const proof = clientProof('sha256', 'pencil', salt, 4096, messages);
  assert.equal(proof.toString('base64'), 'dHzbZapWIk4jUhN+Ute9ytag9zjfMHgsqmmiz7AndVQ=');
  assert.equal(verifyProof(credential, proof, messages), true);
  assert.equal(
    serverSignature(credential, messages).toString('base64'),
    '6rriTRBi23WpRR/wtup+mMhUZUn/dB5nLTJRsjl95G4=',
  );
});

test('a proof is useless for another login', () => {
  for (const hash of ['sha256', 'sha512'] as const) {
    const credential = createCredential(hash, 'pencil', salt, 4096);
    const proof = clientProof(hash, 'pencil', salt, 4096, messages);
    assert.equal(verifyProof(credential, proof, messages.replace('k0', 'k1')), false);
    assert.equal(
      verifyProof(credential, clientProof(hash, 'pen', salt, 4096, messages), messages),
      false,
    );
  }
});

test('the same accented password in two Unicode forms does not match', () => {
  const [composed, decomposed] = ['heslo-é'.normalize('NFC'), 'heslo-é'.normalize('NFD')];
  const credential = createCredential('sha256', composed, salt, 4096);
  const proof = clientProof('sha256', decomposed, salt, 4096, messages);
  assert.equal(verifyProof(credential, proof, messages), false);
});

test('without a limit, a session with a password never ends', () => {
  const session = new SaslSession({ principal: 'anna', at: 0 }, 0);
  assert.equal(session.request(1_000_000), true);
});

test('a session ends at the limit or at the end of the token, whichever is first', () => {
  const byLimit = new SaslSession({ principal: 'anna', at: 100, credentialEnds: 500 }, 50);
  assert.equal(byLimit.request(150), true);
  assert.equal(byLimit.request(151), false);
  const byToken = new SaslSession({ principal: 'anna', at: 100, credentialEnds: 120 }, 50);
  assert.equal(byToken.request(121), false);
  assert.equal(byToken.loginAgain({ principal: 'anna', at: 121 }), false, 'already closed');
});

test('a new login extends the session but cannot change the user', () => {
  const session = new SaslSession({ principal: 'anna', at: 0 }, 50);
  assert.equal(session.loginAgain({ principal: 'anna', at: 40 }), true);
  assert.equal(session.request(90), true);
  assert.equal(session.loginAgain({ principal: 'boris', at: 90 }), false);
  assert.equal(session.request(90), false);
});
