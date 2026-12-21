// Terraform & OpenTofu cryptographic helpers: provider checksums and OpenTofu native state encryption.
import crypto from 'node:crypto';

export function computeSha256ZhHash(content: Buffer | string): string {
  const hash = crypto.createHash('sha256').update(content).digest('hex');
  return `zh:${hash}`;
}

export function computeH1Hash(content: Buffer | string): string {
  const hash = crypto.createHash('sha256').update(content).digest('base64');
  return `h1:${hash}`;
}

export interface EncryptedStateEnvelope {
  format: 'opentofu.state.encrypted.v1';
  key_provider: 'pbkdf2';
  cipher: 'aes-256-gcm';
  salt: string; // hex
  iv: string; // hex (96-bit nonce)
  auth_tag: string; // hex (128-bit)
  ciphertext: string; // hex
}

export function encryptOpenTofuState(
  stateJson: string,
  passphrase: string,
): EncryptedStateEnvelope {
  const salt = crypto.randomBytes(16);
  const key = crypto.pbkdf2Sync(passphrase, salt, 100_000, 32, 'sha256');
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(stateJson, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return {
    format: 'opentofu.state.encrypted.v1',
    key_provider: 'pbkdf2',
    cipher: 'aes-256-gcm',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    auth_tag: authTag.toString('hex'),
    ciphertext: encrypted.toString('hex'),
  };
}

export function decryptOpenTofuState(envelope: EncryptedStateEnvelope, passphrase: string): string {
  if (envelope.format !== 'opentofu.state.encrypted.v1') {
    throw new Error(`Unsupported encrypted state format: ${envelope.format}`);
  }

  const salt = Buffer.from(envelope.salt, 'hex');
  const iv = Buffer.from(envelope.iv, 'hex');
  const authTag = Buffer.from(envelope.auth_tag, 'hex');
  const ciphertext = Buffer.from(envelope.ciphertext, 'hex');

  const key = crypto.pbkdf2Sync(passphrase, salt, 100_000, 32, 'sha256');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function readStateWithTerraformBinary(rawContent: string): Record<string, unknown> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawContent);
  } catch {
    throw new Error('Terraform error: state file is not valid JSON');
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Terraform error: state file must be a JSON object');
  }
  const record = parsed as Record<string, unknown>;
  if (record['format'] === 'opentofu.state.encrypted.v1') {
    throw new Error(
      'Terraform error: state file is encrypted with OpenTofu state encryption format and cannot be read by Terraform',
    );
  }
  return record;
}
