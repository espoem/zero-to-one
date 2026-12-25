// Runs against docker-compose.security.yml: npm run test:security
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { after, before, describe, test } from 'node:test';
import { inspect } from 'node:util';
import {
  type Acl,
  AclOperations,
  type AclOperationValue,
  AclPermissionTypes,
  Admin,
  type BaseOptions,
  Consumer,
  Producer,
  ResourcePatternTypes,
  ResourceTypes,
  type SASLOptions,
  stringDeserializers,
  stringSerializers,
} from '@platformatic/kafka';
import { containerCli, reachable, until } from './support.ts';

const container = 'zto-kafka-secure';
const credential = (name: string) => new URL(`../security/generated/${name}`, import.meta.url);
const file = (name: string) => readFileSync(credential(name));
const skip =
  existsSync(credential('ca.crt')) && (await reachable('localhost:9095'))
    ? false
    : "Secured Kafka not reachable; run 'node examples/security/make-credentials.ts' and 'docker compose -f docker-compose.security.yml up -d --wait'";

type Connection = Pick<BaseOptions, 'bootstrapBrokers' | 'tls' | 'sasl' | 'retries'>;

/** Connects with a client certificate. */
const withCertificate = (name: string, changes: Partial<Connection> = {}): Connection => ({
  bootstrapBrokers: ['localhost:9095'],
  tls: { ca: file('ca.crt'), cert: file(`${name}.crt`), key: file(`${name}.key`) },
  retries: 0,
  ...changes,
});
/** Connects with a password or a token. */
const withLogin = (sasl: SASLOptions): Connection => ({
  bootstrapBrokers: ['localhost:9094'],
  tls: { ca: file('ca.crt') },
  sasl,
  retries: 0,
});
const password = (
  username: string,
  mechanism: 'SCRAM-SHA-256' | 'SCRAM-SHA-512' = 'SCRAM-SHA-512',
): SASLOptions => ({ mechanism, username, password: `secret-of-${username}` });

const inContainer = (...command: string[]) =>
  execFileSync(containerCli, ['exec', container, ...command], {
    stdio: ['ignore', 'pipe', 'pipe'],
  }).toString();
const tool = (name: string, ...args: string[]) =>
  inContainer(
    `/opt/kafka/bin/${name}`,
    '--bootstrap-server',
    'localhost:9095',
    '--command-config',
    '/credentials/admin.properties',
    ...args,
  );
const user = (name: string, change: string, value: string) =>
  tool(
    'kafka-configs.sh',
    '--alter',
    '--entity-type',
    'users',
    '--entity-name',
    name,
    change,
    value,
  );
const createUser = (name: string, mechanism = 'SCRAM-SHA-512') =>
  user(name, '--add-config', `${mechanism}=[password=secret-of-${name}]`);

describe('a secured broker', { skip }, () => {
  const admin = new Admin({ clientId: 'admin', ...withCertificate('admin') });
  after(() => admin.close());

  const { TOPIC, GROUP, TRANSACTIONAL_ID } = ResourceTypes;
  const { READ, WRITE, DESCRIBE } = AclOperations;
  const rule = (user: string, operation: AclOperationValue, resourceName: string): Acl => ({
    principal: `User:${user}`,
    host: '*',
    operation,
    permissionType: AclPermissionTypes.ALLOW,
    resourceType: TOPIC,
    resourceName,
    resourcePatternType: ResourcePatternTypes.LITERAL,
  });
  const addRules = (...creations: Acl[]) => admin.createAcls({ creations });

  before(async () => {
    await admin.createTopics({
      topics: ['orders', 'orders-secret', 'invoices'],
      partitions: 1,
      replicas: 1,
    });
  });

  async function send(connection: Connection, topic: string, idempotent = false): Promise<void> {
    const producer = new Producer({
      clientId: 'producer',
      serializers: stringSerializers,
      idempotent,
      ...connection,
    });
    try {
      await producer.send({ messages: [{ topic, value: 'hello' }] });
    } finally {
      await producer.close();
    }
  }

  async function visibleTopics(connection: Connection): Promise<string[]> {
    const client = new Admin({ clientId: 'reader', ...connection });
    try {
      return (await client.listTopics()).toSorted();
    } finally {
      await client.close();
    }
  }

  async function read(connection: Connection, topic: string, groupId: string): Promise<string[]> {
    const consumer = new Consumer({
      clientId: 'consumer',
      groupId,
      deserializers: stringDeserializers,
      ...connection,
      retries: 20,
      retryDelay: 200,
    });
    try {
      const stream = await consumer.consume({
        topics: [topic],
        mode: 'earliest',
        maxFetches: 2,
        maxWaitTime: 300,
      });
      const values: string[] = [];
      for await (const { value } of stream) values.push(value ?? '');
      return values;
    } finally {
      await consumer.close(true);
    }
  }

  /** The client wraps the error of the broker several times, so the whole tree is searched. */
  const failsWith = (action: Promise<unknown>, code: string) =>
    assert.rejects(action, (error) => {
      assert.ok(inspect(error, { depth: 12 }).includes(code), inspect(error, { depth: 12 }));
      return true;
    });
  /** A new rule or user reaches the broker through the metadata log, a moment after the command. */
  async function soon(what: string, action: () => Promise<unknown>): Promise<void> {
    let last: unknown;
    try {
      await until(what, () =>
        action().then(
          () => true,
          (error) => {
            last = error;
            return false;
          },
        ),
      );
    } catch (error) {
      throw new Error(inspect(last, { depth: 12 }), { cause: error });
    }
  }

  test('the client refuses a broker with an unknown authority or a wrong name', async () => {
    const certificate = { cert: file('orders.crt'), key: file('orders.key') };
    await failsWith(
      visibleTopics(
        withCertificate('orders', { tls: { ca: file('other-ca.crt'), ...certificate } }),
      ),
      'UNABLE_TO_VERIFY_LEAF_SIGNATURE',
    );
    await failsWith(
      visibleTopics(withCertificate('orders', { bootstrapBrokers: ['127.0.0.1:9095'] })),
      'ERR_TLS_CERT_ALTNAME_INVALID',
    );
  });

  test('the broker refuses a client without a certificate', async () => {
    await failsWith(
      visibleTopics(withCertificate('orders', { tls: { ca: file('ca.crt') } })),
      'Connection closed',
    );
  });

  test('the name in the certificate becomes the user, and hidden topics stay hidden', async () => {
    const orders = withCertificate('orders');
    assert.deepEqual(await visibleTopics(orders), []);
    await addRules(rule('orders', DESCRIBE, 'orders'));
    await until('the topic is visible', async () => (await visibleTopics(orders)).length > 0);
    assert.deepEqual(await visibleTopics(orders), ['orders']);
  });

  test('a wrong password and an unknown user get the same answer', async () => {
    createUser('anna');
    await soon('anna can log in', () => visibleTopics(withLogin(password('anna'))));
    for (const login of [{ ...password('anna'), password: 'wrong' }, password('nobody')]) {
      await failsWith(visibleTopics(withLogin(login)), 'SASL_AUTHENTICATION_FAILED');
    }
  });

  test('Write on a prefix is enough for an idempotent producer, and a Deny takes a topic out', async () => {
    createUser('boris');
    const boris = withLogin(password('boris'));
    await soon('boris can log in', () => visibleTopics(boris));
    await failsWith(send(boris, 'orders'), 'TOPIC_AUTHORIZATION_FAILED');
    // A topic that does not exist gives the same answer, so names cannot be guessed.
    await failsWith(send(boris, 'no-such-topic'), 'TOPIC_AUTHORIZATION_FAILED');

    await addRules(
      { ...rule('boris', WRITE, 'orders'), resourcePatternType: ResourcePatternTypes.PREFIXED },
      { ...rule('boris', WRITE, 'orders-secret'), permissionType: AclPermissionTypes.DENY },
    );
    await soon('boris can write', () => send(boris, 'orders', true));
    await failsWith(send(boris, 'orders-secret'), 'TOPIC_AUTHORIZATION_FAILED');
  });

  test('a transactional producer also needs its transactional ID', async () => {
    const connection = withCertificate('orders');
    await addRules(rule('orders', WRITE, 'orders'));
    await soon('the service can write', () => send(connection, 'orders'));

    const useTransaction = async () => {
      const producer = new Producer({
        clientId: 'producer',
        serializers: stringSerializers,
        idempotent: true,
        transactionalId: 'invoices-1',
        ...connection,
      });
      try {
        const transaction = await producer.beginTransaction();
        await transaction.send({ messages: [{ topic: 'orders', value: 'hello' }] });
        await transaction.commit();
      } finally {
        await producer.close();
      }
    };
    await failsWith(useTransaction(), 'TRANSACTIONAL_ID_AUTHORIZATION_FAILED');
    await addRules({
      ...rule('orders', WRITE, 'invoices-1'),
      resourceType: TRANSACTIONAL_ID,
    });
    const javaTransaction = async () =>
      inContainer(
        ...'/opt/kafka/bin/kafka-producer-perf-test.sh --bootstrap-server localhost:9095'.split(
          ' ',
        ),
        ...'--topic orders --num-records 1 --record-size 1 --throughput -1'.split(' '),
        ...'--transactional-id invoices-1 --command-property security.protocol=SSL'.split(' '),
        'ssl.truststore.type=PEM',
        'ssl.truststore.location=/credentials/ca.crt',
        'ssl.keystore.type=PEM',
        'ssl.keystore.location=/credentials/orders.keystore',
      );
    await soon('the Java client can use a transaction', javaTransaction);
    // Version 2.24 of the Node.js client sends a form of the request that only brokers may send.
    await failsWith(useTransaction(), 'CLUSTER_AUTHORIZATION_FAILED');
  });

  test('a consumer needs Read on the topic and on the group', async () => {
    await admin.createTopics({ topics: ['stock'], partitions: 1, replicas: 1 });
    await send(withCertificate('admin'), 'stock');
    createUser('cyril');
    await addRules(rule('cyril', READ, 'stock'));
    const cyril = withLogin(password('cyril'));
    await until('cyril sees the topic', async () => {
      const topics = await visibleTopics(cyril).catch((): string[] => []);
      return topics.includes('stock');
    });
    await failsWith(read(cyril, 'stock', 'warehouse'), 'GROUP_AUTHORIZATION_FAILED');
    await addRules({ ...rule('cyril', READ, 'warehouse'), resourceType: GROUP });
    await soon('cyril may join the group', () => read(cyril, 'stock', 'warehouse'));
    assert.deepEqual(await read(cyril, 'stock', 'warehouse'), ['hello']);
  });

  test('a deleted user keeps an open connection unless the broker asks for a new login', async () => {
    createUser('dana', 'SCRAM-SHA-256');
    createUser('emil', 'SCRAM-SHA-512');
    await addRules(rule('dana', WRITE, 'invoices'), rule('emil', WRITE, 'invoices'));
    const open = (name: string, mechanism: 'SCRAM-SHA-256' | 'SCRAM-SHA-512') =>
      new Producer({
        clientId: name,
        serializers: stringSerializers,
        ...withLogin(password(name, mechanism)),
      });
    const dana = open('dana', 'SCRAM-SHA-256');
    const emil = open('emil', 'SCRAM-SHA-512');
    const write = (producer: typeof dana) =>
      producer.send({ messages: [{ topic: 'invoices', value: 'hello' }] });
    try {
      for (const producer of [dana, emil]) await soon('the user can write', () => write(producer));
      user('dana', '--delete-config', 'SCRAM-SHA-256');
      user('emil', '--delete-config', 'SCRAM-SHA-512');
      // The broker setting for SHA-256 is 3 seconds. For SHA-512 there is no limit.
      await until('dana is out', () =>
        write(dana).then(
          () => false,
          () => true,
        ),
      );
      await failsWith(write(dana), 'SASL_AUTHENTICATION_FAILED');
      await failsWith(send(withLogin(password('emil')), 'invoices'), 'SASL_AUTHENTICATION_FAILED');
      await write(emil);
    } finally {
      await Promise.all([dana.close(), emil.close()]);
    }
  });

  test('a token from the identity provider is accepted only for this cluster', async () => {
    const token = (audience: string) => {
      const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString('base64url');
      const now = Math.floor(Date.now() / 1000);
      const signed = [
        encode({ alg: 'RS256', kid: 'test', typ: 'JWT' }),
        encode({
          iss: 'https://idp.example.com',
          aud: audience,
          sub: 'frieda',
          iat: now,
          exp: now + 60,
        }),
      ].join('.');
      const signature = createSign('RSA-SHA256')
        .update(signed)
        .sign(file('token.key'), 'base64url');
      return `${signed}.${signature}`;
    };
    await addRules(rule('frieda', WRITE, 'orders'));
    await soon('frieda can write', () =>
      send(withLogin({ mechanism: 'OAUTHBEARER', token: token('kafka') }), 'orders'),
    );
    // The broker puts the refusal into a successful answer. A client that does not read it goes on.
    const refused = { mechanism: 'OAUTHBEARER', token: token('another-system') } as const;
    await failsWith(send(withLogin(refused), 'orders'), 'ILLEGAL_SASL_STATE');
    let answer = '';
    await failsWith(
      send(
        withLogin({
          ...refused,
          authBytesValidator: (bytes, callback) => {
            answer = bytes.toString();
            if (answer.includes('invalid_token'))
              callback(new Error('the broker refused the token'));
            else callback(null, bytes);
          },
        }),
        'orders',
      ),
      'the broker refused the token',
    );
    assert.equal(JSON.parse(answer).status, 'invalid_token');
  });

  test('a password in a dynamic broker setting is readable on the disk of the broker', () => {
    tool(
      'kafka-configs.sh',
      '--alter',
      '--entity-type',
      'brokers',
      '--entity-name',
      '1',
      '--add-config',
      'listener.name.users.scram-sha-512.sasl.jaas.config=[org.apache.kafka.common.security.scram.ScramLoginModule required username="x" password="visible-secret";]',
    );
    const described = tool(
      'kafka-configs.sh',
      '--describe',
      '--entity-type',
      'brokers',
      '--entity-name',
      '1',
    );
    assert.ok(!described.includes('visible-secret'), 'the tool hides the value');
    const log = inContainer('sh', '-c', 'cat /tmp/kafka-data/__cluster_metadata-0/*.log');
    assert.ok(log.includes('visible-secret'));
  });
});
