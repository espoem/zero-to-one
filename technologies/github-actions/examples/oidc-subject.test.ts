import assert from 'node:assert/strict';
import { test } from 'node:test';
import { subject, trusts } from './lib/oidc-subject.ts';

const push = { repository: 'octo-org/shop', event: 'push', ref: 'refs/heads/main' };
const pull = { ...push, event: 'pull_request', ref: 'refs/pull/7/merge' };

test('an environment replaces the branch in the subject', () => {
  assert.equal(subject(push), 'repo:octo-org/shop:ref:refs/heads/main');
  assert.equal(
    subject({ ...push, environment: 'production' }),
    'repo:octo-org/shop:environment:production',
  );
});

test('a star at the end of the trust also lets pull requests in', () => {
  assert.ok(trusts('repo:octo-org/shop:*', subject(pull)));
  assert.equal(trusts('repo:octo-org/shop:ref:refs/heads/main', subject(pull)), false);
});

test('the subject with numbers does not match a trust that was written with names', () => {
  const ids = { owner: 123456, repository: 456789 };
  const sub = subject({ ...push, ids });
  assert.equal(sub, 'repo:octo-org@123456/shop@456789:ref:refs/heads/main');
  assert.equal(trusts('repo:octo-org/shop:ref:refs/heads/main', sub), false);
});
