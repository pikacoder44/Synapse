/**
 * Sign-in, password policy, password change and recovery, run in this process so an account with an
 * old short password can be seeded. In-memory by default, or a LOCAL PostgreSQL in TEST_DATABASE_URL.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import type { Server } from 'node:http';

const db = process.env.TEST_DATABASE_URL ?? '';
if (db && !['127.0.0.1', 'localhost'].includes(new URL(db).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local database.');
}
// Set before anything loads: dotenv never replaces a variable that is already there
Object.assign(process.env, {
  DATABASE_URL: db, DATABASE_SSL: 'false', JWT_SECRET: 'test-secret-test-secret-test-secret',
  NODE_ENV: 'test', VERCEL: '', RATE_LIMITS: '', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '',
  KV_REST_API_URL: '', KV_REST_API_TOKEN: '', GITHUB_CLIENT_ID: '', CLIENT_ID: '', VITE_GITHUB_CLIENT_ID: '',
  CORS_ORIGIN: 'http://app.test', SUPABASE_URL: '', VITE_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '',
});

const PORT = 4100;
const base = `http://127.0.0.1:${PORT}/api/auth`;
const run = Date.now().toString(36).slice(-6);
const PASSWORD = 'correct horse battery';
const NEXT = 'another long secret';
let server: Server;
let pool: (typeof import('../src/db.js'))['default'];
let closeDb: () => Promise<void>;

test.before(async () => {
  const express = (await import('express')).default;
  const database = await import('../src/db.js');
  const { optionalAuth, requireCsrfHeader } = await import('../src/middleware/auth.js');
  const authRouter = (await import('../src/routes/auth/index.js')).default;
  pool = database.default;
  closeDb = database.closeDb;
  await database.initDb();
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json(), requireCsrfHeader, optionalAuth);
  app.use('/api/auth', authRouter);
  server = app.listen(PORT);
});
test.after(async () => {
  server.close();
  await closeDb();
});

// Each request comes from its own address unless a test fixes one, so only account limits add up
let host = 0;
async function call(path: string, body?: unknown, cookie?: string, ip?: string) {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'x-synapse-csrf': '1',
      'x-forwarded-for': ip ?? `10.${(host >> 8) & 255}.${host++ & 255}.1`,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'manual',
  });
  const text = await res.text();
  return {
    status: res.status,
    location: res.headers.get('location'),
    cookie: res.headers.getSetCookie().find((c) => !c.startsWith('synapse_device='))?.split(';')[0],
    device: res.headers.getSetCookie().find((c) => c.startsWith('synapse_device='))?.split(';')[0],
    json: text.startsWith('{') ? JSON.parse(text) : null,
  };
}

async function register(name: string) {
  const username = `${name}_${run}`;
  const r = await call('/register', { username, password: PASSWORD });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { username, cookie: r.cookie!, device: r.device!, user: r.json.user };
}

/** Limits count in fixed 15 minute windows: a run that straddles two would miscount. */
async function awayFromWindowEdge() {
  const left = 900_000 - (Date.now() % 900_000);
  if (left < 40_000) await new Promise((r) => setTimeout(r, left + 500));
}

const login = (username: string, password: string) => call('/login', { username, password });

test('registration applies the password rules', async () => {
  for (const password of ['elevenchars', 'é'.repeat(37), 'passwordpassword', `weak_policy_${run}`, 123456789012]) {
    const r = await call('/register', { username: `weak_policy_${run}`, password });
    assert.equal(r.status, 400, String(password));
  }
  const ok = await register('policy');
  assert.equal(ok.user.hasPassword, true);
  assert.ok(!('password' in ok.user) && !('session_version' in ok.user) && !('recovery_key_hash' in ok.user));
});

test('an older account with a short password still signs in', async () => {
  const bcrypt = (await import('bcryptjs')).default;
  await pool.query('INSERT INTO users (username, password) VALUES ($1, $2)', [`old_${run}`, await bcrypt.hash('abcd', 12)]);
  assert.equal((await login(`old_${run}`, 'abcd')).status, 200);
});

test('a provider account, an unknown name and a wrong password read the same', async () => {
  await pool.query('INSERT INTO users (username, google_id) VALUES ($1, $2)', [`oauth_${run}`, `g-${run}`]);
  await register('known');
  const answers = await Promise.all([`oauth_${run}`, `nobody_${run}`, `known_${run}`].map((u) => login(u, 'wrong password!')));
  for (const r of answers) {
    assert.equal(r.status, 401);
    assert.deepEqual(r.json, answers[0].json);
  }
});

test('one account is limited however many addresses try it, existing or not', async () => {
  await awayFromWindowEdge();
  await register('target');
  for (const name of [`target_${run}`, `ghost_${run}`]) {
    const statuses: number[] = [];
    for (let i = 0; i < 31; i++) statuses.push((await login(i % 2 ? name : name.toUpperCase(), 'wrong password!')).status);
    assert.equal(statuses[29], 401, name);
    assert.equal(statuses[30], 429, name);
  }
});

test('changing the password needs the current one and ends every other session', async () => {
  const user = await register('change');
  const other = (await login(user.username, PASSWORD)).cookie!;
  assert.equal((await call('/password', { currentPassword: PASSWORD, newPassword: NEXT })).status, 401);
  assert.equal((await call('/password', { currentPassword: 'wrong', newPassword: NEXT }, user.cookie)).status, 400);
  assert.equal((await call('/password', { currentPassword: PASSWORD, newPassword: 'short' }, user.cookie)).status, 400);

  const changed = await call('/password', { currentPassword: PASSWORD, newPassword: NEXT }, user.cookie);
  assert.equal(changed.status, 204, JSON.stringify(changed.json));
  assert.equal((await call('/me', undefined, other)).status, 401);
  assert.equal((await call('/me', undefined, user.cookie)).status, 401);
  assert.equal((await call('/me', undefined, changed.cookie)).status, 200);
  assert.equal((await login(user.username, PASSWORD)).status, 401);
  assert.equal((await login(user.username, NEXT)).status, 200);
});

test('a token without a version claim counts as version 0', async () => {
  const user = await register('claimless');
  const jwt = (await import('jsonwebtoken')).default;
  const token = jwt.sign({ userId: user.user.id, username: user.username }, process.env.JWT_SECRET!, { expiresIn: 60 });
  const cookie = `synapse_session=${token}`;
  assert.equal((await call('/me', undefined, cookie)).status, 200);
  await call('/password', { currentPassword: PASSWORD, newPassword: NEXT }, user.cookie);
  assert.equal((await call('/me', undefined, cookie)).status, 401);
});

test('signing out still ends that session only', async () => {
  const user = await register('signout');
  const other = (await login(user.username, PASSWORD)).cookie!;
  assert.equal((await call('/logout', {}, user.cookie)).status, 204);
  assert.equal((await call('/me', undefined, user.cookie)).status, 401);
  assert.equal((await call('/me', undefined, other)).status, 200);
});

test('a recovery key resets the password once, even when used twice at once', async () => {
  const user = await register('recover');
  assert.equal((await call('/password/recovery-key', { currentPassword: PASSWORD })).status, 401);
  assert.equal((await call('/password/recovery-key', { currentPassword: 'wrong' }, user.cookie)).status, 400);
  const made = await call('/password/recovery-key', { currentPassword: PASSWORD }, user.cookie);
  assert.equal(made.status, 201, JSON.stringify(made.json));
  const key: string = made.json.recoveryKey;
  assert.match(key, /^([0-9a-f]{4}-){7}[0-9a-f]{4}$/);
  const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [user.user.id]);
  assert.match(rows[0].recovery_key_hash, /^[0-9a-f]{64}$/);
  assert.ok(!rows[0].recovery_key_hash.includes(key.replace(/-/g, '')));

  const reset = (username: string, recoveryKey: string) => call('/password/reset', { username, recoveryKey, newPassword: NEXT });
  const wrongKey = await reset(user.username, '0000'.repeat(8));
  const noUser = await reset(`nobody2_${run}`, key);
  assert.equal(wrongKey.status, 400);
  assert.deepEqual([noUser.status, noUser.json], [wrongKey.status, wrongKey.json]);

  // Typed back in another case, with spaces
  const typed = key.toUpperCase().replace(/-/g, ' ');
  const both = await Promise.all([reset(user.username.toUpperCase(), typed), reset(user.username, key)]);
  assert.deepEqual(both.map((r) => r.status).sort(), [204, 400]);
  assert.ok(both.every((r) => !r.cookie?.startsWith('synapse_session=')));
  assert.equal((await call('/me', undefined, user.cookie)).status, 401);
  assert.equal((await login(user.username, NEXT)).status, 200);
  assert.equal((await reset(user.username, key)).status, 400);
});

test('a password change drops the recovery key', async () => {
  const user = await register('dropkey');
  const { json } = await call('/password/recovery-key', { currentPassword: PASSWORD }, user.cookie);
  await call('/password', { currentPassword: PASSWORD, newPassword: NEXT }, user.cookie);
  const r = await call('/password/reset', { username: user.username, recoveryKey: json.recoveryKey, newPassword: PASSWORD });
  assert.equal(r.status, 400);
});

const reset = (username: string, recoveryKey: string, ip?: string) =>
  call('/password/reset', { username, recoveryKey, newPassword: NEXT }, undefined, ip);

test('reset attempts are limited per address, so nobody can block another player\'s recovery', async () => {
  await awayFromWindowEdge();
  const user = await register('unblockable');
  const { json } = await call('/password/recovery-key', { currentPassword: PASSWORD }, user.cookie);
  const statuses: number[] = [];
  // Unused by any earlier run: counts outlive a run in PostgreSQL
  const attacker = `172.16.${Math.floor(Math.random() * 256)}.${Math.floor(Math.random() * 256)}`;
  for (let i = 0; i < 11; i++) statuses.push((await reset(user.username, 'x', attacker)).status);
  assert.deepEqual([statuses[9], statuses[10]], [400, 429], statuses.join());
  for (let i = 0; i < 20; i++) await reset(user.username, 'x');
  assert.equal((await reset(user.username, json.recoveryKey)).status, 204);
});

test('a new recovery key replaces the old one', async () => {
  const user = await register('replace');
  const make = async () => (await call('/password/recovery-key', { currentPassword: PASSWORD }, user.cookie)).json.recoveryKey as string;
  const [old, current] = [await make(), await make()];
  assert.equal((await reset(user.username, old)).status, 400);
  assert.equal((await reset(user.username, current)).status, 204);
});

/** Thirty strangers' addresses, all at once, then one more. */
async function exhaust(username: string) {
  const burst = await Promise.all(Array.from({ length: 40 }, () => login(username, 'wrong password!')));
  assert.equal(burst.filter((r) => r.status === 401).length, 30, 'concurrent attempts get no extra guesses');
  assert.equal(burst.filter((r) => r.status === 429).length, 10);
}

test('a distributed attack does not lock out a browser that has signed in before', async () => {
  await awayFromWindowEdge();
  const victim = await register('victim');
  const bystander = await register('bystander');
  await exhaust(victim.username);
  assert.equal((await login(victim.username, PASSWORD)).status, 429, 'an unknown browser waits');

  assert.ok(victim.device, 'registration remembers the browser');
  const back = await call('/login', { username: victim.username.toUpperCase(), password: PASSWORD }, victim.device);
  assert.equal(back.status, 200);
  // A cookie for another account, or a made-up one, is a stranger's
  assert.equal((await call('/login', { username: victim.username, password: PASSWORD }, bystander.device)).status, 429);
  const forged = victim.device.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  assert.equal((await call('/login', { username: victim.username, password: PASSWORD }, forged)).status, 429);
  // Nor is it a session
  assert.equal((await call('/me', undefined, victim.device.replace('synapse_device', 'synapse_session'))).status, 401);

  // The known browser has its own, smaller allowance (one used above)
  const statuses: number[] = [];
  for (let i = 0; i < 10; i++) statuses.push((await call('/login', { username: victim.username, password: 'wrong password!' }, victim.device)).status);
  assert.deepEqual([statuses[8], statuses[9]], [401, 429], statuses.join());
});

test('recovery lets a new browser back in during an attack, and a password change forgets old browsers', async () => {
  await awayFromWindowEdge();
  const user = await register('rescued');
  const { json } = await call('/password/recovery-key', { currentPassword: PASSWORD }, user.cookie);
  await exhaust(user.username);
  const done = await reset(user.username, json.recoveryKey);
  assert.equal(done.status, 204);
  assert.equal((await call('/login', { username: user.username, password: NEXT }, done.device)).status, 200);
  assert.equal((await call('/login', { username: user.username, password: NEXT }, user.device)).status, 429);
});

test('sessions of the previous release stay; a rollback cannot revive an ended one', async () => {
  const user = await register('rollback');
  const jwt = (await import('jsonwebtoken')).default;
  const secret = process.env.JWT_SECRET!;
  // The previous release accepts only tokens signed with the secret itself
  assert.throws(() => jwt.verify(user.cookie.split('=')[1], secret));
  const claims = { userId: user.user.id, username: user.username };
  const me = (token: string) => call('/me', undefined, `synapse_session=${token}`).then((r) => r.status);
  assert.equal(await me(jwt.sign(claims, secret, { expiresIn: 60 })), 200);
  assert.equal(await me(jwt.sign({ ...claims, ver: 0 }, secret, { expiresIn: 60 })), 401);
});

test('github: a refusal returns with its state, and an unconfigured server says so', async () => {
  const back = await call('/github/callback?error=access_denied&state=abc');
  assert.equal(back.location, 'http://app.test/?error=access_denied&state=abc');
  // Only the in-memory store may invent a demo player
  const r = await call('/github', { code: 'x' });
  assert.equal(r.status, db ? 503 : 200);
});
