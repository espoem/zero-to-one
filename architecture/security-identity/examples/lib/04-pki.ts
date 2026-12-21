/**
 * Module 04: Public Key Infrastructure, X.509 & Mutual TLS (mTLS)
 * Mock X.509 certificate issuance, RFC 5280 path validation, SAN matching, SPIFFE IDs.
 */
import crypto from 'node:crypto';

export interface MockX509Cert {
  subject: string;
  issuer: string;
  notBefore: number;
  notAfter: number;
  isCA: boolean;
  pathLenConstraint?: number;
  sanDNS: string[];
  sanURI?: string[];
  publicKey: crypto.KeyObject;
  signature: Buffer;
  tbsBytes: Buffer;
}

// Signs a mock certificate using issuer's private key
export function issueCert(
  subject: string,
  issuer: string,
  isCA: boolean,
  sanDNS: string[],
  issuerPrivKey: crypto.KeyObject,
  subjectPubKey: crypto.KeyObject,
  notBefore: number,
  notAfter: number,
  sanURI?: string[],
): MockX509Cert {
  const tbsString = `${subject}|${issuer}|${isCA}|${sanDNS.sort().join(',')}|${sanURI?.join(',') || ''}|${notBefore}|${notAfter}`;
  const tbsBytes = Buffer.from(tbsString, 'utf8');

  const signer = crypto.createSign('SHA256');
  signer.update(tbsBytes);
  signer.end();
  const signature = signer.sign(issuerPrivKey);

  return {
    subject,
    issuer,
    notBefore,
    notAfter,
    isCA,
    sanDNS,
    sanURI,
    publicKey: subjectPubKey,
    signature,
    tbsBytes,
  };
}

// Validates a leaf certificate against an issuer certificate
export function verifyCert(
  child: MockX509Cert,
  issuer: MockX509Cert,
  currentTime: number,
): { valid: boolean; reason?: string } {
  // 1. Issuer relationship check
  if (child.issuer !== issuer.subject) {
    return { valid: false, reason: 'Issuer distinguished name mismatch' };
  }

  // 2. Issuer must be a valid CA
  if (!issuer.isCA) {
    return { valid: false, reason: 'Issuer certificate BasicConstraints is not a CA (cA: FALSE)' };
  }

  // 3. Temporal validity check
  if (currentTime < child.notBefore || currentTime > child.notAfter) {
    return { valid: false, reason: 'Certificate is expired or not yet valid' };
  }

  // 4. Cryptographic signature check
  const verifier = crypto.createVerify('SHA256');
  verifier.update(child.tbsBytes);
  verifier.end();
  const sigValid = verifier.verify(issuer.publicKey, child.signature);
  if (!sigValid) {
    return { valid: false, reason: 'Cryptographic signature verification failed' };
  }

  return { valid: true };
}

// Matches target hostname against SAN entries
export function matchSAN(hostname: string, sanList: string[]): boolean {
  const hLower = hostname.toLowerCase();
  for (const san of sanList) {
    const sLower = san.toLowerCase();
    if (sLower === hLower) return true;

    // Single-label wildcard match (*.example.com)
    if (sLower.startsWith('*.')) {
      const baseDomain = sLower.slice(2);
      if (hLower.endsWith('.' + baseDomain)) {
        const prefix = hLower.slice(0, -(baseDomain.length + 1));
        // Wildcard matches exactly one DNS label (no dots in prefix)
        if (!prefix.includes('.')) {
          return true;
        }
      }
    }
  }
  return false;
}

// Validates SPIFFE ID URI
export function validateSPIFFEID(
  uri: string,
  expectedTrustDomain: string,
): { valid: boolean; workloadPath?: string } {
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'spiffe:') return { valid: false };
    if (parsed.hostname !== expectedTrustDomain) return { valid: false };
    return { valid: true, workloadPath: parsed.pathname };
  } catch {
    return { valid: false };
  }
}
