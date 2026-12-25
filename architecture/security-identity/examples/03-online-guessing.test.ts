import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MAX_CONSECUTIVE_FAILURES,
  accountsWithFailures,
  afterFailures,
  type FailedSignIn,
} from './lib/03-online-guessing.ts';

/**
 * Module 03: online guessing. The attacker sends guesses to the sign-in form, so the hash
 * function does not help; only the number of attempts that the service accepts matters.
 */

function secondsUntilDisabled(): number {
  let total = 0;
  for (let failures = 0; failures < MAX_CONSECUTIVE_FAILURES; failures += 1) {
    const decision = afterFailures(failures);
    if (decision.action === 'wait') total += decision.seconds;
  }
  return total;
}

describe('Module 03: controls against online guessing', () => {
  it('raises the wait from 30 seconds to one hour and disables the authenticator at 100 failures', () => {
    assert.deepEqual(afterFailures(2), { action: 'allow' });
    assert.deepEqual(afterFailures(3), { action: 'wait', seconds: 30 });
    assert.deepEqual(afterFailures(4), { action: 'wait', seconds: 60 });
    assert.deepEqual(afterFailures(10), { action: 'wait', seconds: 3600 });
    assert.deepEqual(afterFailures(99), { action: 'wait', seconds: 3600 });
    assert.deepEqual(afterFailures(100), { action: 'disable-authenticator' });
  });

  it('makes a stranger wait more than three days before the password is disabled', () => {
    // A hard lockout after 5 failures needs 5 requests. Here the waits alone take 91 hours.
    assert.equal(secondsUntilDisabled(), 327_810);
    assert.ok(secondsUntilDisabled() > 3 * 24 * 3600);
  });

  it('shows password spraying only in the count across accounts', () => {
    const minute = 60_000;
    const spray: FailedSignIn[] = Array.from({ length: 200 }, (_, i) => ({
      account: `user-${i}`,
      at: i * 100,
    }));
    const now = 200 * 100;

    const perAccount = new Map<string, number>();
    for (const { account } of spray) perAccount.set(account, (perAccount.get(account) ?? 0) + 1);
    for (const failures of perAccount.values()) {
      assert.equal(afterFailures(failures).action, 'allow');
    }
    assert.equal(accountsWithFailures(spray, now, minute), 200);

    // One user who mistypes a password 200 times is still one account.
    const oneUser = spray.map(({ at }) => ({ account: 'user-0', at }));
    assert.equal(accountsWithFailures(oneUser, now, minute), 1);
    // Failures older than the window do not count.
    assert.equal(accountsWithFailures(spray, now + minute, minute), 0);
  });
});
