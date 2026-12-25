import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { before, describe, test } from 'node:test';
import { Jenkins, until } from './jenkins-client.ts';

const URL = 'http://127.0.0.1:18080';
const cli = process.env['CONTAINER_CLI'] ?? 'docker';
const admin = new Jenkins(URL, 'admin', 'example-admin');
const reachable = await fetch(`${URL}/login`).then(
  (response) => response.ok,
  () => false,
);
const container = (service: string): string =>
  execFileSync(cli, [
    'ps',
    '--filter',
    `name=zero-to-one-jenkins.${service}`,
    '--format',
    '{{.Names}}',
  ])
    .toString()
    .trim();

async function agentIsOnline(seconds: number): Promise<void> {
  await until('agent', seconds, async () => {
    const { offline } = await admin.json<{ offline: boolean }>('/computer/linux/api/json');
    return offline ? undefined : true;
  });
}

describe(
  'a real controller with one agent',
  { skip: !reachable && 'the lab is not running' },
  () => {
    before(() => agentIsOnline(60));

    describe('independent jobs', { concurrency: true }, () => {
      test('the configuration comes from the file and the controller has no executors', async () => {
        const root = await admin.json<{ numExecutors: number; jobs: { name: string }[] }>(
          '/api/json',
        );
        assert.equal(root.numExecutors, 0);
        assert.ok(root.jobs.some((job) => job.name === 'shop'));
      });

      test('anonymous visitors see nothing, and a reader cannot start a job', async () => {
        assert.equal((await fetch(`${URL}/api/json`)).status, 403);
        const reader = new Jenkins(URL, 'reader', 'example-reader');
        assert.equal((await reader.get('/job/shop/api/json')).status, 200);
        assert.equal((await reader.post('/job/secret/build')).status, 403);
      });

      test('a POST without a crumb is refused', async () => {
        assert.equal((await admin.post('/job/secret/build', {}, false)).status, 403);
      });

      test('the multibranch project deploys main and only checks the feature branch', async () => {
        assert.equal(await admin.result('shop/job/main', 1), 'SUCCESS');
        assert.equal(await admin.result('shop/job/feature%252Fprice', 1), 'SUCCESS');
        assert.match(await admin.log('shop/job/main', 1), /deployed production-1/);
        assert.doesNotMatch(
          await admin.log('shop/job/feature%252Fprice', 1),
          /deployed production/,
        );
      });

      test('a secret and its Base64 form are masked, and another form is readable', async () => {
        await admin.start('secret');
        assert.equal(await admin.result('secret', 1), 'SUCCESS');
        const log = await admin.log('secret', 1);
        assert.match(log, /plain \*\*\*\*/);
        assert.doesNotMatch(log, /example-shop-token/);
        assert.match(log, /encoded \*\*\*\*/);
        assert.match(log, new RegExp([...'example-shop-token'].reverse().join('')));
      });

      test('the sandbox refuses a call into the controller', async () => {
        await admin.start('sandbox');
        assert.equal(await admin.result('sandbox', 1), 'FAILURE');
        assert.match(
          await admin.log('sandbox', 1),
          /Scripts not permitted to use staticMethod jenkins/,
        );
      });

      test('a value that cannot be saved fails at the next step', async () => {
        await admin.start('serial');
        assert.equal(await admin.result('serial', 1), 'FAILURE');
        assert.match(
          await admin.log('serial', 1),
          /NotSerializableException: java.util.regex.Matcher/,
        );
      });

      test('fail fast stops the slow branch', async () => {
        const begin = Date.now();
        await admin.start('failfast');
        assert.equal(await admin.result('failfast', 1), 'FAILURE');
        assert.ok(Date.now() - begin < 45_000);
      });

      test('an older build is cancelled after a newer one has passed the milestone', async () => {
        await admin.start('older');
        await admin.result('older', 1);
        await admin.start('older', { WAIT: '15' });
        await until('second build', 30, async () =>
          (await admin.log('older', 2)).includes('sleep 15') ? true : undefined,
        );
        await admin.start('older', { WAIT: '1' });
        assert.equal(await admin.result('older', 3), 'SUCCESS');
        assert.equal(await admin.result('older', 2), 'NOT_BUILT');
      });
    });

    test('a running pipeline survives a restart of the controller', async () => {
      await admin.start('restart');
      await until('first step', 30, async () =>
        (await admin.log('restart', 1)).includes('sleep 25') ? true : undefined,
      );
      execFileSync(cli, ['restart', '-t', '20', container('controller')]);
      admin.forgetSession();
      assert.equal(await admin.result('restart', 1, 150), 'SUCCESS');
      const log = await admin.log('restart', 1);
      assert.match(log, /Resuming build/);
      assert.match(log, /survived the restart/);
    });
  },
);
