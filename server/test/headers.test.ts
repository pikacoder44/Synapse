/** Which answers a CDN or browser may keep: the running server, and the rules in vercel.json. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { startFakeRedis } from './redis-fake.mjs';

const servers: ChildProcess[] = [];
const A = 'http://127.0.0.1:4122';
const PLAIN = 'http://127.0.0.1:4123';
let fake: Awaited<ReturnType<typeof startFakeRedis>>;

async function start(port: number, env: Record<string, string>) {
  servers.push(spawn(process.execPath, ['--import', 'tsx', 'src/index.ts'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env, PORT: String(port), DATABASE_URL: '', NODE_ENV: 'test', VERCEL: '',
      JWT_SECRET: 'test-secret-test-secret-test-secret', CORS_ORIGIN: 'http://app.test',
      UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', KV_REST_API_URL: '', KV_REST_API_TOKEN: '', ...env,
    },
    stdio: 'ignore',
  }));
  for (let i = 0; i < 100; i++) {
    if (await fetch(`http://127.0.0.1:${port}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no server on ${port}`);
}

test.before(async () => {
  fake = await startFakeRedis(4124);
  await start(4122, { UPSTASH_REDIS_REST_URL: fake.url!, UPSTASH_REDIS_REST_TOKEN: 'fake-token' });
  await start(4123, {});
});
test.after(() => { servers.forEach((s) => s.kill()); fake.close(); });

const BOARDS = ['/api/scores/leaderboard', '/api/scores/not-color-blind/leaderboard', '/api/scores/human-benchmark/leaderboard'];
const redisState = async (base: string) => {
  const res = await fetch(`${base}/api/health`);
  return { status: res.status, redis: (await res.json() as { redis: string }).redis, cache: res.headers.get('cache-control') };
};

test('health reports Redis without failing on it', async () => {
  assert.deepEqual(await redisState(A), { status: 200, redis: 'ok', cache: 'no-store' });
  fake.mode = 'error';
  assert.deepEqual(await redisState(A), { status: 200, redis: 'unavailable', cache: 'no-store' });
  fake.mode = 'ok';
  assert.equal((await redisState(PLAIN)).redis, 'not_configured');
});

test('public leaderboards: CDN only, for a few seconds, varying by Origin', async () => {
  for (const base of [A, PLAIN]) {
    for (const url of BOARDS) {
      const res = await fetch(base + url, { headers: { origin: 'http://app.test' } });
      assert.equal(res.status, 200, url);
      assert.equal(res.headers.get('cache-control'), 'public, max-age=0, must-revalidate');
      assert.equal(res.headers.get('vercel-cdn-cache-control'), 'max-age=10');
      assert.match(res.headers.get('vary') ?? '', /\bOrigin\b/i);
      assert.equal(res.headers.get('set-cookie'), null);
    }
  }
});

test('private, user-specific and error answers are never cacheable', async () => {
  const json = { 'content-type': 'application/json', 'x-synapse-csrf': '1' };
  const registered = await fetch(`${A}/api/auth/register`, {
    method: 'POST', headers: json,
    body: JSON.stringify({ username: `h_${Date.now().toString(36)}`, password: randomBytes(12).toString('base64url') }),
  });
  assert.equal(registered.status, 201);
  const cookie = registered.headers.get('set-cookie')!.split(';')[0];
  const { user } = await registered.json() as { user: { id: number } };
  const answers = [registered];
  for (const url of [
    '/api/auth/me', '/api/scores/me', `/api/scores/user/${user.id}`, `/api/scores/not-color-blind/user/${user.id}`,
    `/api/scores/human-benchmark/user/${user.id}`, '/api/puzzles/session', '/api/health', '/api/nothing',
  ]) {
    answers.push(await fetch(A + url, { headers: { cookie } }));
  }
  answers.push(await fetch(`${A}/api/auth/me`));
  answers.push(await fetch(`${A}/api/scores`, { method: 'POST', headers: json, body: '{' }));
  for (const res of answers) {
    assert.equal(res.headers.get('cache-control'), 'no-store', res.url);
    assert.equal(res.headers.get('vercel-cdn-cache-control'), null, res.url);
    assert.equal(res.headers.get('cdn-cache-control'), null, res.url);
  }
});

test('a saved score is on the cached board at once', async () => {
  const json = { 'content-type': 'application/json', 'x-synapse-csrf': '1' };
  const registered = await fetch(`${A}/api/auth/register`, {
    method: 'POST', headers: json,
    body: JSON.stringify({ username: `c_${Date.now().toString(36)}`, password: randomBytes(12).toString('base64url') }),
  });
  const cookie = registered.headers.get('set-cookie')!.split(';')[0];
  const board = async () => (await fetch(`${A}/api/scores/human-benchmark/leaderboard`)).text();
  const before = await board();
  assert.equal(await board(), before);
  const saved = await fetch(`${A}/api/scores/human-benchmark`, {
    method: 'POST', headers: { ...json, cookie }, body: JSON.stringify({ rounds: [101, 102, 103, 104, 105] }),
  });
  assert.equal(saved.status, 201);
  assert.match(await board(), /"average_reaction_ms":103/);
  assert.ok(fake.commands.some(([name, key]) => name === 'set' && String(key).includes('board:reaction:')));
});

test('with Redis down, limits are still counted by the database (here, its memory stand-in)', async () => {
  fake.mode = 'error';
  let status = 0;
  for (let i = 0; i < 11 && status !== 429; i++) {
    const res = await fetch(`${A}/api/auth/register`, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-synapse-csrf': '1' }, body: '{}',
    });
    status = res.status;
  }
  fake.mode = 'ok';
  assert.equal(status, 429);
});

test('vercel.json caches only static files, and only hashed ones for good', () => {
  const root = path.resolve(__dirname, '../..');
  const config = JSON.parse(readFileSync(path.join(root, 'vercel.json'), 'utf8')) as {
    headers: { source: string; headers: { key: string; value: string }[] }[];
    rewrites: { source: string; destination: unknown }[];
  };
  // These sources use only regular-expression syntax, which Vercel reads the same way
  const cacheFor = (url: string) =>
    config.headers.filter((rule) => new RegExp(`^${rule.source}$`).test(url))
      .flatMap((rule) => rule.headers.map((h) => h.value));

  assert.deepEqual(cacheFor('/assets/index-BaCbUgN8.js'), ['public, max-age=31536000, immutable']);
  assert.deepEqual(cacheFor('/assets/index-Dp7yo_Bt.css'), ['public, max-age=31536000, immutable']);
  assert.deepEqual(cacheFor('/fonts/geist.woff2'), ['public, max-age=604800']);
  assert.match(cacheFor('/silhouettes/human.svg')[0], /max-age=3600/);
  for (const url of [
    '/', '/index.html', '/games/scale-guess', '/profile', '/assets/banners/scale.png', '/assets/plain.js',
    '/api/auth/me', '/api/scores/leaderboard', '/api/assets/index-BaCbUgN8.js',
  ]) {
    assert.deepEqual(cacheFor(url), [], url);
  }
  // A missing file must never be answered with the page under a year-long header
  assert.ok(config.rewrites.every((r) => !String(r.destination).includes('index.html')));
});
