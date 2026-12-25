import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { Clone, RemoteBranch } from './lib/remote-branch.ts';

test('a normal push needs all commits of the server', () => {
  const server = new RemoteBranch(['base']);
  const [ada, bob] = [new Clone(server), new Clone(server)];
  bob.commit('b');
  assert.equal(bob.push('normal'), true);
  ada.commit('a');
  assert.equal(ada.push('normal'), false);
  ada.fetch();
  ada.rebase();
  assert.equal(ada.push('normal'), true);
  assert.deepEqual(server.history, ['base', 'b', 'a']);
});

test('after a fetch the lease holds although nobody looked, and force-if-includes refuses', () => {
  const server = new RemoteBranch(['base', 'x']);
  const [ada, bob] = [new Clone(server), new Clone(server)];
  bob.commit('b');
  bob.push('normal');
  ada.amend('x2');
  assert.equal(ada.push('force-with-lease'), false);
  ada.fetch();
  assert.equal(ada.push('force-if-includes'), false);
  assert.equal(ada.push('force-with-lease'), true);
  assert.deepEqual(server.history, ['base', 'x2']);
});

test('an old tracking branch breaks the lease even for a fast-forward', () => {
  const server = new RemoteBranch(['base']);
  const [ada, bob] = [new Clone(server), new Clone(server)];
  bob.commit('b');
  bob.push('normal');
  ada.commit('b');
  ada.commit('a');
  assert.equal(ada.push('force-with-lease'), false);
  assert.equal(ada.push('normal'), true);
});

test('property: normal pushes never remove a commit from the server', () => {
  const step = fc.tuple(
    fc.constantFrom(0, 1),
    fc.constantFrom('commit', 'fetch', 'rebase', 'push'),
  );
  fc.assert(
    fc.property(fc.array(step, { maxLength: 25 }), (steps) => {
      const server = new RemoteBranch(['base']);
      const clones = [new Clone(server), new Clone(server)];
      steps.forEach(([who, action], index) => {
        const before = server.history;
        const clone = clones[who]!;
        if (action === 'commit') clone.commit(`c${index}`);
        else if (action === 'push') clone.push('normal');
        else clone[action === 'fetch' ? 'fetch' : 'rebase']();
        assert.deepEqual(server.history.slice(0, before.length), before);
      });
    }),
  );
});

test('force-if-includes lets a push replace a commit that was integrated first', () => {
  const server = new RemoteBranch(['base']);
  const [ada, bob] = [new Clone(server), new Clone(server)];
  bob.commit('b');
  bob.push('normal');
  ada.fetch();
  ada.rebase();
  ada.amend('b2');
  assert.equal(ada.push('normal'), false);
  assert.equal(ada.push('force-if-includes'), true);
  assert.deepEqual(server.history, ['base', 'b2']);
});
