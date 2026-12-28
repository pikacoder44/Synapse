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
async function call(path: string, body?: unknown, cookie?: string) {
  const res = await fetch(base + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      'x-synapse-csrf': '1',
      'x-forwarded-for': `10.${(host >> 8) & 255}.${host++ & 255}.1`,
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
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    json: text.startsWith('{') ? JSON.parse(text) : null,
  };
}

async function register(name: string) {
  const username = `${name}_${run}`;
  const r = await call('/register', { username, password: PASSWORD });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { username, cookie: r.cookie!, user: r.json.user };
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
  assert.ok(both.every((r) => !r.cookie));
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

test('reset attempts are limited per account', async () => {
  await awayFromWindowEdge();
  const statuses: number[] = [];
  for (let i = 0; i < 11; i++) {
    statuses.push((await call('/password/reset', { username: `guess_${run}`, recoveryKey: 'x', newPassword: NEXT })).status);
  }
  assert.equal(statuses[9], 400);
  assert.equal(statuses[10], 429, statuses.join());
});

test('github: a refusal returns with its state, and an unconfigured server says so', async () => {
  const back = await call('/github/callback?error=access_denied&state=abc');
  assert.equal(back.location, 'http://app.test/?error=access_denied&state=abc');
  // Only the in-memory store may invent a demo player
  const r = await call('/github', { code: 'x' });
  assert.equal(r.status, db ? 503 : 200);
});
