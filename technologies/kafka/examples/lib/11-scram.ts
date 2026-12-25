import { createHash, createHmac, pbkdf2Sync, timingSafeEqual } from 'node:crypto';

export type Hash = 'sha256' | 'sha512';

/** What the broker stores for a user. The password cannot be read from it. */
export interface ScramCredential {
  readonly hash: Hash;
  readonly salt: Buffer;
  readonly iterations: number;
  readonly storedKey: Buffer;
  readonly serverKey: Buffer;
}

export function createCredential(
  hash: Hash,
  password: string,
  salt: Buffer,
  iterations: number,
): ScramCredential {
  const salted = saltedPassword(hash, password, salt, iterations);
  return {
    hash,
    salt,
    iterations,
    storedKey: digest(hash, hmac(hash, salted, 'Client Key')),
    serverKey: hmac(hash, salted, 'Server Key'),
  };
}

/** Client: proves the password for this one login. `messages` contains the nonces of both sides. */
export function clientProof(
  hash: Hash,
  password: string,
  salt: Buffer,
  iterations: number,
  messages: string,
): Buffer {
  const clientKey = hmac(hash, saltedPassword(hash, password, salt, iterations), 'Client Key');
  return xor(clientKey, hmac(hash, digest(hash, clientKey), messages));
}

/** Broker: checks the proof with the stored key only. */
export function verifyProof(
  { hash, storedKey }: ScramCredential,
  proof: Buffer,
  messages: string,
): boolean {
  if (proof.length !== storedKey.length) return false;
  const clientKey = xor(proof, hmac(hash, storedKey, messages));
  return timingSafeEqual(digest(hash, clientKey), storedKey);
}

/** Broker: proves to the client that it knows the user too. */
export function serverSignature({ hash, serverKey }: ScramCredential, messages: string): Buffer {
  return hmac(hash, serverKey, messages);
}

function saltedPassword(hash: Hash, password: string, salt: Buffer, iterations: number): Buffer {
  return pbkdf2Sync(password, salt, iterations, hash === 'sha256' ? 32 : 64, hash);
}

function hmac(hash: Hash, key: Buffer, message: string): Buffer {
  return createHmac(hash, key).update(message).digest();
}

function digest(hash: Hash, data: Buffer): Buffer {
  return createHash(hash).update(data).digest();
}

function xor(left: Buffer, right: Buffer): Buffer {
  return Buffer.from(left.map((byte, index) => byte ^ right[index]!));
}
