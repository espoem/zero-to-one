// Seeded-bug spec: the mutant HashModel downgrades hashtable -> listpack on HDEL, so encodingsNeverDowngrade must fail (exit 12).
// Bounds: one fixed 70-byte value/member, fields/members in {a, long}, at most 4 actions per run. Unmodeled: hundreds of incremental HSET steps, eviction, RDB reload re-encoding, and real memory overhead.
// Implementation: technologies/redis/examples/ts/lib/encoding.ts (HashModel, SetModel, ZSetModel).
import { HashModel } from './mutants/02-encoding-bug.ts';
import { SetModel, ZSetModel } from '../../lib/encoding.ts';

let hash = new HashModel();
let set = new SetModel();
let zset = new ZSetModel();
let hashWide = false;
let setWide = false;
let zsetWide = false;
let steps = 0;

const longValue = 'xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
const longMember = 'yyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyyy';

export const hashSetLong = () => {
  if (steps >= 4) return;
  hash.hset('a', longValue);
  if (hash.encoding === 'hashtable') hashWide = true;
  steps += 1;
};

export const hashDelA = () => {
  if (steps >= 4) return;
  hash.hdel('a');
  steps += 1;
};

export const setAddLong = () => {
  if (steps >= 4) return;
  set.sadd(longMember);
  if (set.encoding === 'hashtable') setWide = true;
  steps += 1;
};

export const zsetAddLong = () => {
  if (steps >= 4) return;
  zset.zadd(longMember, 1);
  if (zset.encoding === 'skiplist') zsetWide = true;
  steps += 1;
};

export const zsetRemLong = () => {
  if (steps >= 4) return;
  zset.zrem(longMember);
  steps += 1;
};

// Invariant: [Module 02 §3](../../../../modules/02-core-data-types-encodings-and-complexity.md#3-internal-encodings) — encoding conversions (intset/listpack to hashtable, listpack to skiplist) are one-way while a key lives; once widened, an encoding never returns to a compact form.
export const encodingsNeverDowngrade = (): boolean =>
  (!hashWide || hash.encoding === 'hashtable') &&
  (!setWide || set.encoding === 'hashtable') &&
  (!zsetWide || zset.encoding === 'skiplist') &&
  hash.size >= 0 &&
  set.size >= 0;
