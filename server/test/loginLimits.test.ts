/** Sign-in limits against distributed attempts, with Redis healthy and failing. In-memory store. */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';
import { startFakeRedis } from './redis-fake.mjs';

Object.assign(process.env, {
  DATABASE_URL: '', JWT_SECRET: 'test-secret-test-secret-test-secret', NODE_ENV: 'test', VERCEL: '', RATE_LIMITS: '',
  UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:4121', UPSTASH_REDIS_REST_TOKEN: 'fake-token',
  KV_REST_API_URL: '', KV_REST_API_TOKEN: '', SUPABASE_URL: '', VITE_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '',
});

const base = 'http://127.0.0.1:4122/api/auth';
const PASSWORD = 'correct horse battery';
let server: Server;
let fake: Awaited<ReturnType<typeof startFakeRedis>>;
let signToken: typeof import('../src/session').signToken;

test.before(async () => {
  fake = await startFakeRedis(4121);
  const express = (await import('express')).default;
  const { initDb } = await import('../src/db.js');
  const { optionalAuth } = await import('../src/middleware/auth.js');
  const router = (await import('../src/routes/auth/index.js')).default;
  ({ signToken } = await import('../src/session.js'));
  await initDb();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json(), optionalAuth);
  app.use('/api/auth', router);
  server = app.listen(4122);
});
test.after(() => { server.closeAllConnections(); server.close(); fake.close(); });

/** Limits count in fixed 15 minute windows: a test that straddles two would miscount. */
test.beforeEach(async () => {
  const left = 900_000 - (Date.now() % 900_000);
  if (left < 60_000) await new Promise((r) => setTimeout(r, left + 500));
});

async function call(path: string, ip: string, body?: unknown, cookie?: string) {
  const res = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'x-forwarded-for': ip, ...(body ? { 'content-type': 'application/json' } : {}), ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return {
    status: res.status,
    device: res.headers.getSetCookie().find((c) => c.startsWith('synapse_device='))?.split(';')[0],
    json: await res.json().catch(() => null),
  };
}
const login = (username: string, ip: string, password = 'wrong password!', cookie?: string) =>
  call('/login', ip, { username, password }, cookie);
const register = async (username: string) => {
  const r = await call('/register', '198.51.100.1', { username, password: PASSWORD });
  assert.equal(r.status, 201);
  return { id: r.json.user.id as number, username, device: r.device! };
};
/** A new /64 of one /48 each time. */
const inside = (block: string, i: number) => `${block}:${i.toString(16)}::1`;
const count = (statuses: number[], wanted: number) => statuses.filter((s) => s === wanted).length;

test('a username that is not text is refused and the server stays up', async () => {
  const known = await register('odd_input');
  for (const cookie of [undefined, known.device]) {
    for (const username of [{ toString: 1 }, { toString: null, valueOf: null }, ['a'], 7, null]) {
      const r = await call('/login', '198.51.100.77', { username, password: 'x' }, cookie);
      assert.equal(r.status, 400, JSON.stringify(username));
    }
  }
  assert.equal((await login(known.username, '198.51.100.78', PASSWORD)).status, 200);
});

test('one IPv6 /48 gets a third of an account\'s allowance, so cannot lock it out', async () => {
  const user = await register('v6_victim');
  const burst = await Promise.all(Array.from({ length: 40 }, (_, i) => login(user.username, inside('2001:db8:aaaa', i))));
  assert.equal(count(burst.map((r) => r.status), 401), 10, 'concurrent attempts get no extra guesses');
  assert.equal(count(burst.map((r) => r.status), 429), 30);
  assert.equal((await login(user.username, '203.0.113.20', PASSWORD)).status, 200);
});

test('many networks still meet the shared allowance, and a known browser still gets in', async () => {
  const user = await register('spread');
  const statuses: number[] = [];
  for (let i = 0; i < 31; i++) statuses.push((await login(user.username, inside(`2001:db8:${i + 1}`, 1))).status);
  assert.deepEqual([statuses[29], statuses[30]], [401, 429]);
  // Its own network being used up does not touch it either
  assert.equal((await login(user.username, inside('2001:db8:1', 9), PASSWORD, user.device)).status, 200);
});

test('when Redis fails the database side keeps counting, and nothing opens up', async () => {
  const user = await register('outage');
  fake.mode = 'error';
  const statuses: number[] = [];
  for (let i = 0; i < 31; i++) statuses.push((await login(user.username, `192.0.2.${i + 1}`)).status);
  fake.mode = 'ok';
  assert.deepEqual([statuses[29], statuses[30]], [401, 429], statuses.join());
});

test('Redis dropping out part way does not restart an account\'s count', async () => {
  const user = await register('flapping');
  const statuses: number[] = [];
  for (let i = 0; i < 31; i++) {
    fake.mode = i % 3 === 2 ? 'error' : 'ok';
    statuses.push((await login(user.username, `192.0.2.${i + 51}`)).status);
  }
  fake.mode = 'ok';
  assert.deepEqual([statuses[29], statuses[30]], [401, 429], statuses.join());
});

test('someone sharing a known browser\'s address cannot lock it out, and it stays capped', async () => {
  const user = await register('same_nat');
  const nat = '203.0.113.99';
  for (let i = 0; i < 70; i++) await login(i < 11 ? user.username : `nat_spray_${i}`, nat);
  assert.equal((await login(user.username, nat, PASSWORD)).status, 429, 'an unknown browser there waits');
  assert.equal((await login(user.username, nat, PASSWORD, user.device)).status, 200);
  const statuses: number[] = [];
  for (let i = 0; i < 10; i++) statuses.push((await login(user.username, `192.0.2.${i + 200}`, 'wrong password!', user.device)).status);
  assert.deepEqual([statuses[8], statuses[9]], [401, 429], 'moving address does not add to the device allowance');
});

test('a browser already signed in gets a device cookie, one allowance per session', async () => {
  const user = await register('upgraded');
  const session = `synapse_session=${signToken(user.id, user.username)}`;
  const first = (await call('/me', '198.51.100.2', undefined, session)).device!;
  const second = (await call('/me', '198.51.100.2', undefined, session)).device!;
  assert.equal(first.split('.')[2], second.split('.')[2], 'asking again mints no new allowance');
  const sessionEnds = JSON.parse(Buffer.from(session.split('.')[1], 'base64url').toString()).exp;
  assert.equal(Number(first.split('.')[3]), sessionEnds, 'the cookie does not outlive the session it came from');
  assert.equal((await call('/me', '198.51.100.2', undefined, `${session}; ${first}`)).device, undefined);
  for (let i = 0; i < 31; i++) await login(user.username, `192.0.2.${i + 101}`);
  assert.equal((await login(user.username, '198.51.100.3', PASSWORD)).status, 429);
  assert.equal((await login(user.username, '198.51.100.3', PASSWORD, first)).status, 200);
});
