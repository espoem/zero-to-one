import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fc from 'fast-check';
import {
  AccountRecovery,
  GENERIC_REQUEST_REPLY,
  ISSUED_CODE_MAX_AGE_MS,
  type CodeVault,
} from './lib/09-account-recovery.ts';
import { hashPassword, verifyPassword } from './lib/03-passwords.ts';

/**
 * Module 09: account recovery. A recovery path is a sign-in path, so these tests try the
 * ways in which it is usually weaker than the authenticator that it replaces.
 */

const newCode = () => crypto.randomBytes(16).toString('base64url');

const argon2Vault: CodeVault = {
  newCode,
  seal: (code) => {
    const salt = crypto.randomBytes(16);
    return `${salt.toString('hex')}:${hashPassword(code, salt).toString('hex')}`;
  },
  matches: (code, sealed) => {
    const [salt, hash] = sealed.split(':').map((part) => Buffer.from(part, 'hex'));
    return verifyPassword(code, salt, hash);
  },
};

function countingVault() {
  const calls = { newCode: 0, seal: 0, matches: 0 };
  const hash = (code: string) => crypto.hash('sha256', code);
  const vault: CodeVault = {
    newCode: () => {
      calls.newCode += 1;
      return newCode();
    },
    seal: (code) => {
      calls.seal += 1;
      return hash(code);
    },
    matches: (code, sealed) => {
      calls.matches += 1;
      return hash(code) === sealed;
    },
  };
  const take = () => {
    const seen = { ...calls };
    calls.newCode = calls.seal = calls.matches = 0;
    return seen;
  };
  return { vault, take };
}

function issue(service: AccountRecovery, account: string, now = 0): string {
  const { delivery } = service.requestCode(account, 'email', now);
  assert.ok(delivery);
  return delivery;
}

describe('Module 09: account recovery', () => {
  it('refuses an emailed code alone when the account can use two factors', () => {
    const service = new AccountRecovery(argon2Vault);
    service.enroll('passkey-user', 'aal2');
    service.enroll('password-user', 'aal1');

    const emailed = issue(service, 'passkey-user');
    assert.equal(service.recover('passkey-user', { issuedCode: emailed }, 1).ok, false);

    // The same proof is enough where the account never had more than one factor.
    const other = issue(service, 'password-user');
    assert.equal(service.recover('password-user', { issuedCode: other }, 1).ok, true);
  });

  it('recovers a lost only passkey with a saved code and an emailed code', () => {
    const service = new AccountRecovery(argon2Vault);
    const savedCode = service.enroll('ada', 'aal2');
    const result = service.recover('ada', { savedCode, issuedCode: issue(service, 'ada') }, 1);
    assert.ok(result.ok);
    assert.notEqual(result.newSavedCode, savedCode);
    assert.equal(service.sessionEpoch('ada'), 1, 'sessions from before the recovery must end');
  });

  it('rejects every code from a completed recovery', () => {
    const service = new AccountRecovery(countingVault().vault);
    const savedCode = service.enroll('ada', 'aal2');
    const issuedCode = issue(service, 'ada');
    const first = service.recover('ada', { savedCode, issuedCode }, 1);
    assert.ok(first.ok);

    assert.equal(service.recover('ada', { savedCode, issuedCode }, 2).ok, false);
    // Each old code is also useless next to a fresh code of the other kind.
    const fresh = first.newSavedCode;
    assert.equal(service.recover('ada', { savedCode: fresh, issuedCode }, 2).ok, false);
    const reissued = issue(service, 'ada', 2);
    assert.equal(service.recover('ada', { savedCode, issuedCode: reissued }, 3).ok, false);
    assert.equal(service.recover('ada', { savedCode: fresh, issuedCode: reissued }, 3).ok, true);
  });

  it('refuses to enroll an account twice, so an old session epoch cannot return', () => {
    const service = new AccountRecovery(countingVault().vault);
    service.enroll('ada', 'aal2');
    assert.throws(() => service.enroll('ada', 'aal1'), /already enrolled/);
  });

  it('rejects an issued code at its expiry time and after a newer request', () => {
    const service = new AccountRecovery(countingVault().vault);
    service.enroll('ada', 'aal1');
    const late = issue(service, 'ada', 0);
    const expiry = ISSUED_CODE_MAX_AGE_MS.email;
    assert.equal(service.recover('ada', { issuedCode: late }, expiry).ok, false);

    const replaced = issue(service, 'ada', expiry);
    const latest = issue(service, 'ada', expiry);
    assert.equal(service.recover('ada', { issuedCode: replaced }, expiry + 1).ok, false);
    assert.equal(service.recover('ada', { issuedCode: latest }, expiry + 1).ok, true);
  });

  it('gives known and unknown accounts the same reply and the same hashing work', () => {
    const { vault, take } = countingVault();
    const service = new AccountRecovery(vault);
    service.enroll('ada', 'aal2');
    take();

    const known = service.requestCode('ada', 'email', 0);
    const knownWork = take();
    const unknown = service.requestCode('nobody', 'email', 0);
    assert.deepEqual(take(), knownWork);
    assert.equal(known.reply, GENERIC_REQUEST_REPLY);
    assert.equal(unknown.reply, known.reply);
    assert.equal(unknown.delivery, null);

    const guess = { savedCode: 'wrong', issuedCode: 'wrong' };
    const knownFailure = service.recover('ada', guess, 1);
    const failureWork = take();
    assert.deepEqual(service.recover('nobody', guess, 1), knownFailure);
    assert.deepEqual(take(), failureWork);
  });

  it('keeps sessions and the saved code valid when a stranger requests a code', () => {
    const service = new AccountRecovery(countingVault().vault);
    const savedCode = service.enroll('ada', 'aal1');
    issue(service, 'ada');
    assert.equal(service.sessionEpoch('ada'), 0);
    assert.equal(service.recover('ada', { savedCode }, 1).ok, true);
  });

  it('property test: recovery succeeds exactly for the allowed combinations of proofs', () => {
    const code = fc.constantFrom('absent', 'valid', 'wrong');
    fc.assert(
      fc.property(
        fc.constantFrom('aal1' as const, 'aal2' as const),
        code,
        code,
        fc.boolean(),
        (level, saved, issued, bound) => {
          const service = new AccountRecovery(countingVault().vault);
          const savedCode = service.enroll('ada', level);
          const issuedCode = issue(service, 'ada');
          const pick = (state: string, value: string) => {
            if (state === 'absent') return undefined;
            return state === 'valid' ? value : 'wrong';
          };
          const result = service.recover(
            'ada',
            {
              savedCode: pick(saved, savedCode),
              issuedCode: pick(issued, issuedCode),
              boundAuthenticator: bound,
            },
            1,
          );
          // Oracle: the accepted rows of SP 800-63B-4 §4.2.2, written out one by one.
          const allowed = new Set([
            'aal1 valid absent false',
            'aal1 valid absent true',
            'aal1 absent valid false',
            'aal1 absent valid true',
            'aal1 valid valid false',
            'aal1 valid valid true',
            'aal2 valid valid false',
            'aal2 valid valid true',
            'aal2 valid absent true',
            'aal2 absent valid true',
          ]);
          assert.equal(result.ok, allowed.has(`${level} ${saved} ${issued} ${bound}`));
        },
      ),
      { numRuns: 300 },
    );
  });
});
