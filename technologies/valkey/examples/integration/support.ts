import { execFileSync } from 'node:child_process';
import { connect } from 'node:net';
import { GlideClient, type GlideClientConfiguration, ProtocolVersion } from '@valkey/valkey-glide';

export const host = process.env.VALKEY_HOST ?? 'localhost';
export const port = Number(process.env.VALKEY_PORT ?? 6379);
export const bundlePort = Number(process.env.VALKEY_BUNDLE_PORT ?? 6380);
const container = process.env.VALKEY_CONTAINER ?? 'zto-valkey';

const isReachable = (to: number): Promise<boolean> =>
  new Promise((resolve) => {
    const socket = connect({ host, port: to, timeout: 1000 });
    const finish = (answer: boolean) => {
      socket.destroy();
      resolve(answer);
    };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });

/** False if the server answers, otherwise the reason why the live tests are skipped. */
export const skipWithout = async (to: number): Promise<false | string> =>
  (await isReachable(to)) ? false : `no Valkey server on ${host}:${to}`;

export const skip = await skipWithout(port);

export const openClient = (options: Partial<GlideClientConfiguration> = {}): Promise<GlideClient> =>
  GlideClient.createClient({
    addresses: [{ host, port }],
    protocol: ProtocolVersion.RESP3,
    ...options,
  });

/** Runs the container tool, for example to stop a server in the middle of its work. */
export const docker = (...args: string[]): string =>
  execFileSync(process.env.CONTAINER_CLI ?? 'docker', args, { encoding: 'utf8' }).trim();

/** Runs valkey-cli in the container and returns what it prints. */
export const cli = (...args: string[]): string =>
  docker('exec', '-i', container, 'valkey-cli', ...args);
