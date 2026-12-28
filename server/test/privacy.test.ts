/**
 * Hidden players and the boards. Ports 4143 (app routes) and 4144 (fake Redis).
 * In-memory by default, or a LOCAL PostgreSQL named by TEST_DATABASE_URL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { AddressInfo, Server } from 'node:net';
import { startFakeRedis } from './redis-fake.mjs';

const db = process.env.TEST_DATABASE_URL ?? '';
if (db && !['127.0.0.1', 'localhost'].includes(new URL(db).hostname)) throw new Error('TEST_DATABASE_URL must be a local database.');
Object.assign(process.env, {
  NODE_ENV: 'test', VERCEL: '', DATABASE_URL: db, DATABASE_SSL: 'false', RATE_LIMITS: 'off',
  JWT_SECRET: 'privacy-test-secret-privacy-test-secret',
  UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:4144', UPSTASH_REDIS_REST_TOKEN: 'fake-token',
});

const BASE = 'http://127.0.0.1:4143';
const BOARDS = ['leaderboard', 'not-color-blind/leaderboard?limit=100', 'human-benchmark/leaderboard?limit=100'];
const run = Date.now().toString(36).slice(-6);

let fake: Awaited<ReturnType<typeof startFakeRedis>>;
let server: Server;
let dbm: typeof import('../src/db');
let hidden: { id: number; name: string; cookie: string };
let seen: typeof hidden;

async function call(url: string, cookie = '', body?: unknown) {
  const r = await fetch(`${BASE}/api/scores/${url}`, {
    method: body ? 'POST' : 'GET',
    headers: { 'content-type': 'application/json', cookie },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: r.status, headers: r.headers, json: await r.json() };
}

const listed = async (board: string) =>
  ((await call(board)).json.leaderboard as { user_id: unknown }[]).map((row) => String(row.user_id));

async function setPublic(id: number, value: boolean) {
  // Nothing in the API sets the flag, so it is changed where it lives; the memory store hands out the row itself
  if (db) await dbm.default.query('UPDATE users SET is_history_public = $1 WHERE id = $2', [value, id]);
  else (await dbm.default.query('SELECT * FROM users WHERE id = $1', [id])).rows[0].is_history_public = value;
}

test.before(async () => {
  fake = await startFakeRedis(4144);
  dbm = await import('../src/db');
  await dbm.initDb();
  // The boards show a top 10 or 100: scores left by earlier runs would push this run's players off
  if (db && /[/_-]test($|[_-])/.test(new URL(db).pathname)) await dbm.default.query('TRUNCATE game_results, not_color_blind_scores, human_benchmark_scores');
  const express = (await import('express')).default;
  const { optionalAuth } = await import('../src/middleware/auth');
  const { signToken } = await import('../src/session');
  const app = express();
  app.use(express.json(), optionalAuth);
  app.use('/api/scores', (await import('../src/routes/scores')).default);
  await new Promise<void>((resolve) => { server = app.listen(4143, '127.0.0.1', () => resolve()); });
  assert.equal((server.address() as AddressInfo).port, 4143);

  const player = async (name: string) => {
    const { rows } = await dbm.default.query<{ id: number }>('INSERT INTO users (username, name) VALUES ($1, $2) RETURNING *', [name, 'Same Display Name']);
    return { id: rows[0].id, name, cookie: `synapse_session=${signToken(rows[0].id, name)}` };
  };
  hidden = await player(`hid_${run}`);
  seen = await player(`seen_${run}`);

  const size = (await import('../src/data/scaleTruth.json')).default as Record<string, number>;
  const hsb = { h: 10, s: 50, b: 50 };
  for (const who of [hidden, seen]) {
    const rounds = ['human', 'giraffe', 'elephant', 'door', 'banana'].map((targetId, i) => ({
      targetId, guess: size[targetId] * (who === seen && i === 0 ? 1.2 : 1), elapsedMs: 900,
    }));
    assert.equal((await call('', who.cookie, { rounds })).status, 201);
    const colours = Array(5).fill({ targetHsb: hsb, predictedHsb: hsb, timeTakenSeconds: 1 });
    assert.equal((await call('not-color-blind', who.cookie, { rounds: colours })).status, 201);
    assert.equal((await call('human-benchmark', who.cookie, { rounds: Array(5).fill(101) })).status, 201);
  }
});

test.after(async () => {
  server.closeAllConnections();
  server.close();
  fake.close();
  await dbm.closeDb();
});

test('hiding takes effect on cached boards without any invalidation, and undoing it restores', async () => {
  for (const board of BOARDS) {
    const first = await listed(board);
    assert.ok(first.includes(String(hidden.id)) && first.includes(String(seen.id)), `${board} ${first}`);
  }
  await setPublic(hidden.id, false);
  for (const board of BOARDS) {
    const rows = await listed(board);
    assert.ok(!rows.includes(String(hidden.id)), board);
    assert.ok(rows.includes(String(seen.id)), board); // same display name, different account
  }
  await setPublic(hidden.id, true);
  for (const board of BOARDS) assert.ok((await listed(board)).includes(String(hidden.id)), board);
});

test('a Redis outage, and the recovery from it, never lists a hidden player', async () => {
  for (const board of BOARDS) await call(board); // stored while public
  fake.mode = 'error';
  await setPublic(hidden.id, false);
  for (const board of BOARDS) assert.ok(!(await listed(board)).includes(String(hidden.id)), board);
  fake.mode = 'ok';
  for (const board of BOARDS) assert.ok(!(await listed(board)).includes(String(hidden.id)), board);
});

test('others get no history, numbers or rank of a hidden player; the owner does', async () => {
  await setPublic(hidden.id, false);
  for (const cookie of ['', seen.cookie]) {
    for (const who of [hidden.id, hidden.name.toUpperCase()]) {
      const { json } = await call(`user/${who}`, cookie);
      assert.deepEqual(json.stats, { gamesPlayed: null, bestScore: null, averageScore: null, rank: null });
      assert.deepEqual(json.recentScores, []);
    }
    for (const game of ['not-color-blind', 'human-benchmark']) {
      assert.deepEqual((await call(`${game}/user/${hidden.id}`, cookie)).json.scores, [], game);
    }
  }
  for (const game of ['not-color-blind', 'human-benchmark']) {
    assert.equal((await call(`${game}/user/${hidden.id}`, hidden.cookie)).json.scores.length, 1, game);
  }
  assert.equal((await call(`user/${hidden.id}`, hidden.cookie)).json.stats.bestScore, 500);
});

test('a hidden player does not count in other players\' ranks', async () => {
  const ranks = async () => [(await call(`user/${seen.id}`)).json.stats.rank, (await call('me', seen.cookie)).json.stats.rank];
  await setPublic(hidden.id, true);
  const before = await ranks();
  await setPublic(hidden.id, false);
  assert.deepEqual(await ranks(), before.map((r) => r - 1));
});

test('a row with no account behind it is not listed, whatever name it carries', async () => {
  const hsb = { h: 1, s: 1, b: 1 };
  const made = [
    await dbm.saveNotColorBlindScore({ userId: null, playerName: seen.name, score: 500, targetHsb: hsb, predictedHsb: hsb, timeTakenSeconds: 0.1 }),
    await dbm.saveHumanBenchmarkScore({ userId: null, playerName: seen.name, averageReactionMs: 100, rounds: [100] }),
    await dbm.saveHumanBenchmarkScore({ userId: 'guest', playerName: hidden.name, averageReactionMs: 100, rounds: [100] }),
    await dbm.saveHumanBenchmarkScore({ userId: '999999999', playerName: 'deleted', averageReactionMs: 100, rounds: [100] }),
  ].map((row) => row.id);
  fake.store.clear();
  for (const board of BOARDS.slice(1)) {
    const rows = (await call(board)).json.leaderboard as { id: string }[];
    assert.ok(!rows.some((row) => made.includes(row.id)), board);
  }
  for (const id of ['guest', '999999999']) assert.deepEqual((await call(`human-benchmark/user/${id}`)).json.scores, [], id);
});

test('a stored board that still lists a player hidden since is filtered on the way out', async () => {
  await setPublic(hidden.id, true);
  fake.store.clear();
  const stored = new Map<string, string>();
  for (const board of BOARDS) await call(board);
  for (const [key, entry] of fake.store) stored.set(key, entry.value);
  await setPublic(hidden.id, false);
  for (const board of BOARDS) await call(board);
  // What a hide, unhide and hide during one slow load would leave: old rows under the current key
  let replaced = 0;
  for (const [key, entry] of fake.store) {
    const old = [...stored].find(([k]) => k !== key && k.split(':')[3] === key.split(':')[3] && k.split(':').at(-1) === key.split(':').at(-1));
    if (!stored.has(key) && old) { entry.value = old[1]; replaced++; }
  }
  assert.equal(replaced, BOARDS.length);
  for (const board of BOARDS) {
    const rows = await listed(board);
    assert.ok(!rows.includes(String(hidden.id)) && rows.includes(String(seen.id)), `${board} ${rows}`);
  }
});

test('no shared or browser cache may hold a board', async () => {
  for (const board of BOARDS) {
    const { headers } = await call(board);
    assert.equal(headers.get('vercel-cdn-cache-control'), null);
    // This app has no global header middleware; headers.test.ts checks `no-store` on the real server
    assert.doesNotMatch(headers.get('cache-control') ?? '', /public|max-age/);
  }
});
