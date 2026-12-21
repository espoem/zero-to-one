import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AuthoritativeGameServer,
  LagCompensationBuffer,
  PredictedClient,
  sampleInterpolatedPosition,
  withinHitRadius,
  type WorldSnapshot,
} from './lib/authoritative-netcode.ts';

test('Module 21: authoritative tick loop consumes queued inputs in sequence order', () => {
  const server = new AuthoritativeGameServer(50);
  server.addPlayer('alice');
  server.enqueueInput('alice', { seq: 2, dx: 5, dy: 0 });
  server.enqueueInput('alice', { seq: 1, dx: 10, dy: -2 });
  const snapshot = server.step();
  assert.equal(snapshot.tick, 1);
  assert.equal(snapshot.timeMs, 50);
  assert.deepEqual(snapshot.players.get('alice'), { x: 15, y: -2, lastProcessedSeq: 2 });

  // Duplicate and stale sequence numbers are idempotent, not re-applied.
  server.enqueueInput('alice', { seq: 2, dx: 100, dy: 100 });
  const second = server.step();
  assert.deepEqual(second.players.get('alice'), { x: 15, y: -2, lastProcessedSeq: 2 });
  assert.throws(() => server.enqueueInput('nobody', { seq: 3, dx: 1, dy: 1 }), RangeError);
  assert.throws(() => server.enqueueInput('alice', { seq: 0, dx: 1, dy: 1 }), RangeError);

  // A duplicate sequence number arriving in the same tick is also ignored.
  const sameTick = new AuthoritativeGameServer(50);
  sameTick.addPlayer('alice');
  sameTick.enqueueInput('alice', { seq: 1, dx: 7, dy: 0 });
  sameTick.enqueueInput('alice', { seq: 1, dx: 7, dy: 0 });
  assert.deepEqual(sameTick.step().players.get('alice'), { x: 7, y: 0, lastProcessedSeq: 1 });
});

test('Module 21: authoritative server validates tick/history configuration and bounds retained history', () => {
  assert.throws(() => new AuthoritativeGameServer(0), RangeError);
  assert.throws(() => new AuthoritativeGameServer(Number.NaN), RangeError);
  assert.throws(() => new AuthoritativeGameServer(50, 0), RangeError);
  assert.throws(() => new AuthoritativeGameServer(50, 1.5), RangeError);

  const server = new AuthoritativeGameServer(50, 2);
  server.addPlayer('alice');
  const first = server.step();
  const second = server.step();
  const third = server.step();
  assert.deepEqual(
    server.historySnapshots().map((snapshot) => snapshot.tick),
    [2, 3],
  );
  assert.equal(server.historySnapshots().includes(first), false);
  assert.equal(server.historySnapshots()[0], second);
  assert.equal(server.historySnapshots()[1], third);
});

test('Module 21: client prediction reconciles against server snapshot and replays pending inputs', () => {
  const client = new PredictedClient();
  client.applyLocalInput({ seq: 1, dx: 10, dy: 0 });
  client.applyLocalInput({ seq: 2, dx: 5, dy: 0 });
  assert.deepEqual(client.predictedPosition(), { x: 15, y: 0 });

  // The server has acknowledged seq 1 at x=12 (an authoritative correction of +2),
  // while seq 2 is still in flight and must be replayed locally.
  const snapshot = {
    tick: 1,
    timeMs: 50,
    players: new Map([['alice', { x: 12, y: 0, lastProcessedSeq: 1 }]]),
  };
  const correction = client.onServerSnapshot(snapshot, 'alice');
  assert.equal(correction, 2);
  assert.deepEqual(client.predictedPosition(), { x: 17, y: 0 });
  assert.equal(client.pendingCount(), 1);

  // An out-of-order stale snapshot with a lower acknowledgement must not regress
  // the client state or drop the still-pending input.
  const stale = {
    tick: 0,
    timeMs: 0,
    players: new Map([['alice', { x: 4, y: 0, lastProcessedSeq: 0 }]]),
  };
  assert.equal(client.onServerSnapshot(stale, 'alice'), 0);
  assert.deepEqual(client.predictedPosition(), { x: 17, y: 0 });
  assert.equal(client.pendingCount(), 1);

  // When seq 2 is acknowledged, the pending queue empties and state matches.
  const caughtUp = {
    tick: 2,
    timeMs: 100,
    players: new Map([['alice', { x: 17, y: 0, lastProcessedSeq: 2 }]]),
  };
  assert.equal(client.onServerSnapshot(caughtUp, 'alice'), 0);
  assert.deepEqual(client.predictedPosition(), { x: 17, y: 0 });
  assert.equal(client.pendingCount(), 0);

  // Local inputs must carry strictly increasing sequence numbers, and a
  // server -> client round trip whose acknowledgement matches the local tail
  // produces zero correction.
  const local = new PredictedClient();
  local.applyLocalInput({ seq: 1, dx: 10, dy: 0 });
  assert.throws(() => local.applyLocalInput({ seq: 1, dx: 5, dy: 0 }), RangeError);
  assert.throws(() => local.applyLocalInput({ seq: 0, dx: 5, dy: 0 }), RangeError);
  assert.deepEqual(local.predictedPosition(), { x: 10, y: 0 });
  assert.equal(local.pendingCount(), 1);

  const authoritativeServer = new AuthoritativeGameServer(50);
  authoritativeServer.addPlayer('alice');
  authoritativeServer.enqueueInput('alice', { seq: 1, dx: 10, dy: 0 });
  const authoritativeSnapshot = authoritativeServer.step();
  assert.equal(local.onServerSnapshot(authoritativeSnapshot, 'alice'), 0);
  assert.deepEqual(local.predictedPosition(), { x: 10, y: 0 });
  assert.equal(local.pendingCount(), 0);
});

test('Module 21: snapshot interpolation lerps bracketing snapshots and clamps without extrapolation', () => {
  const server = new AuthoritativeGameServer(50);
  server.addPlayer('alice');
  const first = server.step();
  server.enqueueInput('alice', { seq: 1, dx: 10, dy: 0 });
  const second = server.step();
  const snapshots = [first, second];

  assert.deepEqual(sampleInterpolatedPosition(snapshots, 'alice', 25), { x: 0, y: 0 });
  assert.deepEqual(sampleInterpolatedPosition(snapshots, 'alice', 75), { x: 5, y: 0 });
  assert.deepEqual(sampleInterpolatedPosition(snapshots, 'alice', 100), { x: 10, y: 0 });
  // Never extrapolate beyond the latest received snapshot.
  assert.deepEqual(sampleInterpolatedPosition(snapshots, 'alice', 500), { x: 10, y: 0 });
  assert.equal(sampleInterpolatedPosition(snapshots, 'bob', 75), undefined);
});

test('Module 21: snapshot interpolation sorts unsorted input and lets the latest duplicate timestamp win', () => {
  const snapshot = (tick: number, timeMs: number, x: number): WorldSnapshot => ({
    tick,
    timeMs,
    players: new Map([['alice', { x, y: 0, lastProcessedSeq: 0 }]]),
  });
  const early = snapshot(1, 0, 0);
  const duplicateBefore = snapshot(2, 100, 10);
  const duplicateAfter = snapshot(3, 100, 20);
  const late = snapshot(4, 300, 30);
  const unsorted = [late, duplicateBefore, duplicateAfter, early];

  assert.deepEqual(sampleInterpolatedPosition(unsorted, 'alice', 50), { x: 10, y: 0 });
  assert.deepEqual(sampleInterpolatedPosition(unsorted, 'alice', 100), { x: 20, y: 0 });
  assert.deepEqual(sampleInterpolatedPosition(unsorted, 'alice', 200), { x: 25, y: 0 });
});

test('Module 21: lag compensation rewinds target position and exposes the past-hit trade-off', () => {
  const buffer = new LagCompensationBuffer();
  const server = new AuthoritativeGameServer(100);
  server.addPlayer('target', 0, 0);
  const past = server.step();
  server.enqueueInput('target', { seq: 1, dx: 100, dy: 0 });
  const present = server.step();
  // Out-of-order recording still resolves by timestamp; intermediate shot
  // times floor to the latest snapshot at or before the shot, and pre-history
  // shots return undefined.
  buffer.record(present);
  buffer.record(past);
  assert.equal(buffer.positionAt('target', 50), undefined);
  assert.equal(buffer.positionAt('missing', 150), undefined);
  assert.deepEqual(buffer.positionAt('target', 100), { x: 0, y: 0 });
  assert.deepEqual(buffer.positionAt('target', 150), { x: 0, y: 0 });
  assert.deepEqual(buffer.positionAt('target', 200), { x: 100, y: 0 });

  const pastTarget = buffer.positionAt('target', 150);
  const presentTarget = present.players.get('target');
  assert.deepEqual(pastTarget, { x: 0, y: 0 });
  assert.equal(presentTarget?.x, 100);

  const aim = { x: 2, y: 0 };
  const radius = 5;
  assert.equal(
    withinHitRadius(aim, pastTarget ?? { x: Number.NaN, y: 0 }, radius),
    true,
    'historical shot hits the target at the earlier position',
  );
  assert.equal(
    withinHitRadius(aim, presentTarget ?? { x: Number.NaN, y: 0 }, radius),
    false,
    'present position has moved out of the aim radius',
  );
  assert.throws(() => withinHitRadius(aim, aim, -1), RangeError);
});
