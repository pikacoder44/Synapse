/**
 * Who may call what, and who may read a hidden history. Port 4115.
 * In-memory by default, or a LOCAL PostgreSQL named by TEST_DATABASE_URL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';

const db = process.env.TEST_DATABASE_URL ?? '';
if (db && !['127.0.0.1', 'localhost'].includes(new URL(db).hostname)) throw new Error('TEST_DATABASE_URL must be a local database.');

const BASE = 'http://127.0.0.1:4115';
const SECRET = 'authz-test-secret-authz-test-secret';
const PASSWORD = `${randomBytes(18).toString('base64url')}aA1!`;
let server: ChildProcess;

const call = async (url: string, method = 'GET', headers: Record<string, string> = {}, body?: unknown) => {
  const r = await fetch(`${BASE}${url}`, {
    method,
    headers: { 'x-synapse-csrf': '1', 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, headers: r.headers, json: text ? JSON.parse(text) : null };
};

test.before(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env, PORT: '4115', DATABASE_URL: db, DATABASE_SSL: 'false', JWT_SECRET: SECRET, NODE_ENV: 'test', VERCEL: '',
      UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', SUPABASE_URL: '', VITE_SUPABASE_URL: '',
      SUPABASE_SERVICE_ROLE_KEY: '', SEED_SECRET: 'seed-secret-for-tests-only', RATE_LIMITS: 'off', // counts outlive a run in PostgreSQL
    },
    stdio: 'ignore',
  });
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${BASE}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('no server');
});
test.after(() => server.kill());

const PROTECTED: [string, string][] = [
  ['GET', '/api/auth/me'], ['PATCH', '/api/auth/profile'], ['PUT', '/api/auth/profile'], ['GET', '/api/scores/me'],
  ['POST', '/api/scores'], ['POST', '/api/scores/scale-guess'], ['POST', '/api/scores/not-color-blind'],
  ['POST', '/api/scores/human-benchmark'], ['POST', '/api/not-color-blind'],
];

test('every protected endpoint refuses a missing or forged session, under both path spellings', async () => {
  const forged = [
    {},
    { cookie: 'synapse_session=not.a.token' },
    // alg "none"
    { authorization: `Bearer ${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from('{"userId":1}').toString('base64url')}.` },
  ];
  for (const [method, url] of PROTECTED) {
    for (const headers of forged) {
      for (const spelled of [url, url.replace('/api', '')]) {
        const r = await call(spelled, method, headers as Record<string, string>, method === 'GET' ? undefined : {});
        assert.equal(r.status, 401, `${method} ${spelled}`);
      }
    }
  }
});

test('seeding answers 404 without the exact secret', async () => {
  for (const secret of ['', 'seed-secret-for-tests-onlX', 'seed-secret-for-tests']) {
    assert.equal((await call('/api/puzzles/seed', 'POST', { 'x-seed-secret': secret }, {})).status, 404);
  }
});

async function register(name: string, address: number) {
  const r = await call('/api/auth/register', 'POST', { 'x-forwarded-for': `10.2.2.${address}` }, { username: name, password: PASSWORD });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { id: r.json.user.id as number, name, cookie: { cookie: r.headers.get('set-cookie')!.split(';')[0] } };
}

test('a hidden history, its counts and its averages are the owner\'s only', async () => {
  const run = Date.now().toString(36).slice(-6);
  const owner = await register(`hidden_${run}`, 1);
  const other = await register(`other_${run}`, 2);
  const size = (await import('../src/data/scaleTruth.json')).default as Record<string, number>;
  const rounds = ['human', 'giraffe', 'elephant', 'door', 'banana'].map((targetId) => ({ targetId, guess: size[targetId], elapsedMs: 900 }));
  assert.equal((await call('/api/scores', 'POST', owner.cookie, { rounds })).status, 201);
  assert.equal((await call('/api/scores/human-benchmark', 'POST', owner.cookie, { rounds: [210, 220, 230, 240, 250] })).status, 201);

  // Another player's own history endpoint never carries this one's games
  assert.equal((await call('/api/scores/me', 'GET', other.cookie)).json.recentGames.length, 0);

  const profile = `/api/scores/user/${owner.id}`;
  assert.equal((await call(profile)).json.stats.gamesPlayed, 1);

  // Nothing in the API sets the flag, so it is set where it lives
  if (!db) return;
  const { Client } = await import('pg');
  const client = new Client({ connectionString: db });
  await client.connect();
  await client.query('UPDATE users SET is_history_public = FALSE WHERE id = $1', [owner.id]);
  await client.end();

  for (const headers of [{}, other.cookie]) {
    for (const url of [profile, `/api/scores/user/${owner.name}`]) {
      const { json } = await call(url, 'GET', headers as Record<string, string>);
      assert.equal(json.recentScores.length, 0);
      assert.deepEqual([json.stats.gamesPlayed, json.stats.averageScore], [null, null]);
      assert.equal(json.stats.bestScore, null);
    }
    assert.equal((await call(`/api/scores/human-benchmark/user/${owner.id}`, 'GET', headers as Record<string, string>)).json.scores.length, 0);
  }
  const mine = (await call(profile, 'GET', owner.cookie)).json;
  assert.deepEqual([mine.recentScores.length, mine.stats.gamesPlayed, mine.stats.averageScore], [1, 1, 500]);
});

// The seeded in-memory store has one private player, which covers the rule without PostgreSQL
test('the seeded private player shows no history, counts or averages', { skip: !!db }, async () => {
  const { json } = await call('/api/scores/user/7');
  assert.equal(json.user.is_history_public, false);
  assert.equal(json.recentScores.length, 0);
  assert.deepEqual([json.stats.gamesPlayed, json.stats.averageScore], [null, null]);
});
