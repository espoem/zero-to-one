// Creates a certificate authority, certificates and a token key for docker-compose.security.yml.
// Everything goes to ./generated, which Git ignores. For local tests only: the keys have no password.
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const directory = join(import.meta.dirname, 'generated');
rmSync(directory, { recursive: true, force: true });
mkdirSync(directory, { recursive: true });

const openssl = (...args: string[]) =>
  execFileSync('openssl', args, { cwd: directory, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const write = (name: string, content: string) => writeFileSync(join(directory, name), content);
const read = (name: string) => readFileSync(join(directory, name), 'utf8');
const newKey = ['-newkey', 'ec', '-pkeyopt', 'ec_paramgen_curve:P-256', '-nodes'];

function authority(name: string): void {
  openssl(
    'req',
    '-x509',
    ...newKey,
    '-days',
    '30',
    '-subj',
    `/O=zero-to-one/CN=${name}`,
    '-addext',
    'basicConstraints=critical,CA:TRUE',
    '-addext',
    'keyUsage=critical,keyCertSign',
    '-keyout',
    `${name}.key`,
    '-out',
    `${name}.crt`,
  );
}

/** The usage says whether the owner may act as a server, a client or both. */
function certificate(name: string, usage: string, hosts?: string): void {
  openssl(
    'req',
    '-new',
    ...newKey,
    '-subj',
    `/O=zero-to-one/CN=${name}`,
    '-keyout',
    `${name}.key`,
    '-out',
    `${name}.csr`,
  );
  write(
    `${name}.ext`,
    [
      'basicConstraints=critical,CA:FALSE',
      `extendedKeyUsage=${usage}`,
      ...(hosts ? [`subjectAltName=${hosts}`] : []),
    ].join('\n'),
  );
  const signed = openssl(
    'x509',
    '-req',
    '-in',
    `${name}.csr`,
    '-CA',
    'ca.crt',
    '-CAkey',
    'ca.key',
    '-days',
    '30',
    '-extfile',
    `${name}.ext`,
  );
  write(`${name}.crt`, signed);
}

authority('ca');
authority('other-ca');
// A broker also opens connections to other brokers, so it needs both usages.
certificate('broker', 'serverAuth,clientAuth', 'DNS:localhost,DNS:kafka');
certificate('admin', 'clientAuth');
certificate('orders', 'clientAuth');

// Kafka reads the private key and the certificate from one file.
for (const name of ['broker', 'admin', 'orders']) {
  write(`${name}.keystore`, read(`${name}.key`) + read(`${name}.crt`));
}
write(
  'admin.properties',
  [
    'security.protocol=SSL',
    'ssl.keystore.type=PEM',
    'ssl.keystore.location=/credentials/admin.keystore',
    'ssl.truststore.type=PEM',
    'ssl.truststore.location=/credentials/ca.crt',
  ].join('\n'),
);

// The key of a pretend identity provider that signs access tokens.
const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
write('token.key', privateKey.export({ type: 'pkcs8', format: 'pem' }).toString());
write(
  'jwks.json',
  JSON.stringify({
    keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test', use: 'sig', alg: 'RS256' }],
  }),
);
