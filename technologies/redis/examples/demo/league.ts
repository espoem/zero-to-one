// All access to Redis. The web service in server.ts knows no command and no key.
import { createHash, randomBytes } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createClient } from 'redis';
import { decodeScore } from '../ts/lib/leaderboard.ts';
import { escapeTag, float32Blob, numericRange, tagQuery } from '../ts/lib/query.ts';

const board = 'league:board';
const online = 'league:online';
const playerKey = (name: string) => `player:${name}`;
/** One hash per player with one field per sign-in, so one DEL ends all sessions at once. */
const sessionsKey = (name: string) => `sessions:${name}`;
const hashOf = (secret: string) => createHash('sha256').update(secret).digest('hex');

export interface Player {
  readonly name: string;
  readonly country: string;
  readonly about: string;
  /** Attack, defence and speed, each from 0 to 1. */
  readonly style: readonly number[];
  readonly guest: boolean;
  readonly points: number;
}
export interface Place {
  readonly rank: number;
  readonly name: string;
  readonly points: number;
}
export interface Settings {
  readonly url: string;
  readonly sessionSeconds: number;
  readonly guestSeconds: number;
  readonly resultsPer10Seconds: number;
}

export async function openLeague(settings: Settings) {
  const client = createClient({
    url: settings.url,
    RESP: 2,
    // While Redis is away, a command fails at once. A queue would let the visitors wait.
    disableOfflineQueue: true,
    socket: { reconnectStrategy: 200 },
  });
  client.on('error', (error: Error) => console.error(String(error)));
  await client.connect();
  const send = (...words: (string | number | Buffer)[]): Promise<unknown> =>
    client.sendCommand(words.map((word) => (typeof word === 'number' ? String(word) : word)));

  const code = await readFile(new URL('league.lua', import.meta.url), 'utf8');
  await send('FUNCTION', 'LOAD', 'REPLACE', code);
  await createIndex(send);
  await send('SET', 'league:start', Math.floor(Date.now() / 1000), 'NX');
  const seasonStart = String(await send('GET', 'league:start'));

  async function signIn(name: string, device: string): Promise<string | undefined> {
    if ((await send('EXISTS', playerKey(name))) === 0) return undefined;
    const secret = randomBytes(24).toString('base64url');
    const { sessionSeconds } = settings;
    // Only the hash is stored: who can read the database cannot use the sessions.
    const field = hashOf(secret);
    await send('HSETEX', sessionsKey(name), 'EX', sessionSeconds, 'FIELDS', 1, field, device);
    return `${name}.${secret}`;
  }

  /** Returns the name of the player, and gives the session its full time again. */
  async function whoIs(token: string): Promise<string | undefined> {
    const [name = '', secret = ''] = token.split('.');
    const { sessionSeconds } = settings;
    const field = hashOf(secret);
    const [device] = (await send(
      'HGETEX',
      sessionsKey(name),
      'EX',
      sessionSeconds,
      'FIELDS',
      1,
      field,
    )) as (string | null)[];
    if (device === null) return undefined;
    await send('SADDEX', online, 'EX', 60, 'MEMBERS', 1, name);
    return name;
  }

  async function profile(name: string): Promise<Player | undefined> {
    const json = await send('JSON.GET', playerKey(name));
    return json === null ? undefined : (JSON.parse(String(json)) as Player);
  }

  /** Returns the seconds to wait if the player has sent too many results. */
  async function mustWait(name: string): Promise<number | undefined> {
    const key = `limit:${name}`;
    const [, added] = (await send(
      'INCREX',
      key,
      'BYINT',
      1,
      'UBOUND',
      settings.resultsPer10Seconds,
      'EX',
      10,
      'ENX',
    )) as [number, number];
    return added === 0 ? Math.max(1, Number(await send('TTL', key))) : undefined;
  }

  async function places(from: number, to: number): Promise<Place[]> {
    const flat = (await send('ZRANGE', board, from, to, 'REV', 'WITHSCORES')) as string[];
    return Array.from({ length: flat.length / 2 }, (_, i) => ({
      rank: from + i + 1,
      name: flat[2 * i] ?? '',
      points: decodeScore(Number(flat[2 * i + 1])).points,
    }));
  }

  async function search(query: string, ...words: (string | number | Buffer)[]) {
    const [, ...rows] = (await send(
      'FT.SEARCH',
      'players',
      query,
      ...words,
      'DIALECT',
      2,
    )) as unknown[];
    const names: string[] = [];
    for (let i = 0; i < rows.length; i += 2) names.push(String(rows[i]).slice('player:'.length));
    return names;
  }

  return {
    signIn,
    whoIs,
    profile,
    mustWait,

    async join(player: Player): Promise<boolean> {
      const seconds = player.guest ? settings.guestSeconds : 0;
      const json = JSON.stringify(player);
      return (await send('FCALL', 'league_join', 1, playerKey(player.name), json, seconds)) === 1;
    },

    async devices(name: string): Promise<string[]> {
      return (await send('HVALS', sessionsKey(name))) as string[];
    },
    async signOutEverywhere(name: string): Promise<void> {
      await send('DEL', sessionsKey(name));
    },
    async leave(name: string): Promise<void> {
      await client
        .multi()
        .addCommand(['DEL', playerKey(name), sessionsKey(name)])
        .addCommand(['ZREM', board, name])
        .addCommand(['SREM', online, name])
        .exec();
    },

    async result(name: string, match: string, points: number): Promise<string> {
      const keys = [`result:${match}:${name}`, playerKey(name), board];
      return String(await send('FCALL', 'league_result', 3, ...keys, name, points, seasonStart));
    },

    top: () => places(0, 9),
    async around(name: string): Promise<Place[]> {
      const rank = (await send('ZREVRANK', board, name)) as number | null;
      return rank === null ? [] : places(Math.max(0, rank - 2), rank + 2);
    },

    /** Players of a country with about the same points, ordered by how similar they play. */
    async opponents(me: Player, country: string): Promise<{ name: string; online: boolean }[]> {
      const filter = [
        tagQuery('country', [country]),
        numericRange('points', Math.max(0, me.points - 100), me.points + 100),
        `-@name:{${escapeTag(me.name)}}`,
      ].join(' ');
      const names = await search(
        `(${filter})=>[KNN 5 @style $mine AS distance]`,
        'PARAMS',
        2,
        'mine',
        float32Blob([...me.style]),
        'SORTBY',
        'distance',
        'RETURN',
        1,
        'distance',
      );
      if (names.length === 0) return [];
      const flags = (await send('SMISMEMBER', online, ...names)) as number[];
      return names.map((name, i) => ({ name, online: flags[i] === 1 }));
    },
    /** Only letters and digits reach the query, so nobody can add an operator. */
    async find(text: string): Promise<string[]> {
      const words = text.match(/[\p{L}\p{N}]+/gu);
      return words === null ? [] : search(`@about:(${words.join(' ')})`, 'RETURN', 1, 'name');
    },

    /** After a start, Redis builds the index again. Until then, a search finds only a part. */
    async isReady(): Promise<boolean> {
      const info = (await send('FT.INFO', 'players')) as unknown[];
      return Number(info[info.indexOf('indexing') + 1]) === 0;
    },
    close: () => client.close(),
  };
}

async function createIndex(send: (...words: (string | number)[]) => Promise<unknown>) {
  const schema = `
    $.name    AS name    TAG
    $.country AS country TAG
    $.about   AS about   TEXT
    $.points  AS points  NUMERIC
    $.style   AS style   VECTOR FLAT 6 TYPE FLOAT32 DIM 3 DISTANCE_METRIC L2`;
  const words = `ON JSON PREFIX 1 player: SCHEMA ${schema}`.split(/\s+/);
  await send('FT.CREATE', 'players', ...words).catch((error: Error) => {
    if (!error.message.includes('already exists')) throw error;
  });
}
