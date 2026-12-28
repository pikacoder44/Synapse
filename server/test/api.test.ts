/**
 * End-to-end API checks against a throwaway server: in-memory by default, or a LOCAL PostgreSQL
 * named by TEST_DATABASE_URL. Never point this at a shared database.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import sizes from '../src/data/scaleTruth.json';

const db = process.env.TEST_DATABASE_URL ?? '';
if (db && !['127.0.0.1', 'localhost'].includes(new URL(db).hostname)) {
  throw new Error('TEST_DATABASE_URL must be a local database.');
}

const run = Date.now().toString(36).slice(-6);
// Random: servers started as on Vercel refuse a patterned secret
const SECRET = randomBytes(32).toString('hex');
const PASSWORD = randomBytes(12).toString('base64url'); // throwaway, new on every run
const servers: ChildProcess[] = [];

function start(port: number, env: Record<string, string> = {}, stderr: 'ignore' | 'pipe' = 'ignore') {
  const providers = pathToFileURL(path.resolve(__dirname, 'mock-providers.mjs')).href;
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', providers, 'src/index.ts'], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      PORT: String(port), DATABASE_URL: db, DATABASE_SSL: 'false', JWT_SECRET: SECRET,
      NODE_ENV: 'test', VERCEL: '', TRUST_PROXY: '1',
      SUPABASE_URL: '', VITE_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', GOOGLE_CLIENT_ID: 'test-google', GITHUB_CLIENT_ID: 'test-github', GITHUB_CLIENT_SECRET: 'test-github-secret', CORS_ORIGIN: 'http://app.test', SEED_SECRET: '', ...env,
    },
    stdio: ['ignore', 'ignore', stderr],
  });
  servers.push(child);
  return child;
}

const A = 'http://127.0.0.1:3941';
const B = 'http://127.0.0.1:3942';

async function waitFor(base: string) {
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no server at ${base}`);
}

interface Options { method?: string; body?: unknown; cookie?: string; headers?: Record<string, string> }
async function call(url: string, { method, body, cookie, headers = {} }: Options = {}) {
  const res = await fetch(url, {
    method: method ?? (body === undefined ? 'GET' : 'POST'),
    headers: {
      'x-synapse-csrf': '1',
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(cookie ? { cookie } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return {
    status: res.status,
    headers: res.headers,
    cookie: res.headers.get('set-cookie')?.split(';')[0],
    json: text ? JSON.parse(text) : null,
  };
}

// Each test sign-up comes from its own address, so the sign-up limit does not apply across tests
const address = () => ({ 'x-forwarded-for': `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250)).join('.')}` });

async function register(name: string) {
  const r = await call(`${A}/api/auth/register`, { body: { username: `${name}_${run}`, password: PASSWORD }, headers: address() });
  assert.equal(r.status, 201, JSON.stringify(r.json));
  return { id: r.json.user.id as number, name: r.json.user.username as string, cookie: r.cookie!, res: r };
}

const colour = { h: 200, s: 50, b: 50 };
const matches = {
  // A perfect guess for five different objects
  '': { rounds: ['human', 'giraffe', 'elephant', 'door', 'banana'].map((targetId) => ({ targetId, guess: sizes[targetId], elapsedMs: 900 })) },
  '/not-color-blind': { rounds: Array(5).fill({ targetHsb: colour, predictedHsb: colour, timeTakenSeconds: 2.5 }) },
  '/human-benchmark': { rounds: [210, 220, 230, 240, 250], averageReactionMs: 1 },
};

test.before(async () => {
  start(3941);
  await waitFor(A);
  // Counts outlive a run in PostgreSQL, so a second run would start already limited. Local only (above)
  if (db) {
    const { Client } = await import('pg');
    const client = new Client({ connectionString: db });
    await client.connect();
    await client.query('TRUNCATE rate_limits');
    await client.end();
  }
  // A second instance, started after the first has created the schema
  start(3942);
  await waitFor(B);
});
test.after(() => servers.forEach((s) => s.kill()));

test('sign-in uses an HttpOnly cookie and never returns the token', async () => {
  const user = await register('cookie');
  const set = user.res.headers.get('set-cookie')!;
  assert.match(set, /HttpOnly/i);
  assert.match(set, /SameSite=Lax/i);
  assert.match(set, /Max-Age=\d+/i);
  assert.equal(user.res.json.token, undefined);
  assert.equal((await call(`${A}/api/auth/me`, { cookie: user.cookie })).status, 200);
  assert.equal((await call(`${A}/api/auth/me`)).status, 401);
  assert.equal((await call(`${A}/api/auth/me`, { cookie: 'synapse_session=forged.token.value' })).status, 401);
});

test('a write without the CSRF header is refused', async () => {
  const user = await register('csrf');
  const res = await fetch(`${A}/api/scores`, {
    method: 'POST', headers: { cookie: user.cookie, 'content-type': 'application/json' }, body: JSON.stringify(matches['']),
  });
  assert.equal(res.status, 403);
});

test('sign-out ends the session on every instance', async () => {
  const user = await register('logout');
  if (db) assert.equal((await call(`${B}/api/auth/me`, { cookie: user.cookie })).status, 200);
  assert.equal((await call(`${A}/api/auth/logout`, { method: 'POST', cookie: user.cookie })).status, 204);
  assert.equal((await call(`${A}/api/auth/me`, { cookie: user.cookie })).status, 401);
  if (db) assert.equal((await call(`${B}/api/auth/me`, { cookie: user.cookie })).status, 401);
});

test('a token stored by the old client becomes a cookie once', async () => {
  const user = await register('legacy');
  const jwt = (await import('jsonwebtoken')).default;
  const legacy = jwt.sign({ userId: user.id, username: user.name }, SECRET, { expiresIn: '1d' });
  const headers = { authorization: `Bearer ${legacy}` };
  const moved = await call(`${A}/api/auth/session`, { method: 'POST', headers });
  assert.equal(moved.status, 200);
  assert.ok(moved.cookie);
  assert.equal((await call(`${A}/api/auth/me`, { headers })).status, 401);
});

test('the legacy exchange never extends a session', async () => {
  const user = await register('renew');
  const jwt = (await import('jsonwebtoken')).default;
  const exchange = (token: string) => call(`${A}/api/auth/session`, { method: 'POST', headers: { authorization: `Bearer ${token}` } });
  const exp = (token: string) => (jwt.decode(token) as { exp: number }).exp;

  const legacy = jwt.sign({ userId: user.id, username: user.name }, SECRET, { expiresIn: 600 });
  const moved = await exchange(legacy);
  const token = moved.cookie!.split('=')[1];
  assert.ok(Math.abs(exp(token) - exp(legacy)) <= 2, `${exp(token)} vs ${exp(legacy)}`);
  assert.ok(Number(/Max-Age=(\d+)/i.exec(moved.headers.get('set-cookie')!)![1]) <= 600);
  // Neither the cookie's token nor one from a normal sign-in can be exchanged again
  assert.equal((await exchange(token)).status, 401);
  assert.equal((await exchange(user.cookie.split('=')[1])).status, 401);
});

test('only a Bearer header stands in for the CSRF header', async () => {
  const user = await register('basic');
  const res = await fetch(`${A}/api/scores`, {
    method: 'POST',
    headers: { cookie: user.cookie, authorization: 'Basic eDp5', 'content-type': 'application/json' },
    body: JSON.stringify(matches['']),
  });
  assert.equal(res.status, 403);
});

test('a NUL byte is a bad request, not a server error', async () => {
  for (const url of ['scores/user/%00', 'scores/human-benchmark/user/%00', 'scores/not-color-blind/user/%00']) {
    assert.equal((await call(`${A}/api/scores/${url.slice(7)}`)).status, 400, url);
  }
  const body = { username: `nul_${run}`, password: PASSWORD, name: 'a\u0000b' };
  assert.equal((await call(`${A}/api/auth/register`, { body })).status, 400);
});

test('a slow reaction round or a long recall is stored, not refused', async () => {
  const user = await register('slow');
  const hb = await call(`${A}/api/scores/human-benchmark`, { body: { rounds: [200, 200, 200, 200, 25_200] }, cookie: user.cookie });
  assert.equal(hb.status, 201, JSON.stringify(hb.json));
  assert.equal((hb.json.result ?? hb.json.scoreRecord).average_reaction_ms, 5200);
  const rounds = matches['/not-color-blind'].rounds.map((r) => ({ ...r, timeTakenSeconds: 300 }));
  const ncb = await call(`${A}/api/scores/not-color-blind`, { body: { rounds }, cookie: user.cookie });
  assert.equal(ncb.status, 201, JSON.stringify(ncb.json));
  assert.equal(Number((ncb.json.result ?? ncb.json.scoreRecord).time_taken_seconds), 60);
});

for (const provider of ['github', 'google'] as const) {
  test(`${provider} sign-in neither replaces nor takes over an email address`, async () => {
    const id = `${provider === 'github' ? 7 : 8}${Date.now()}`;
    const signIn = (email: string) => {
      const identity = Buffer.from(JSON.stringify({ id, login: `${provider.slice(0, 2)}_${run}`, email })).toString('base64url');
      return call(`${A}/api/auth/${provider}`, { body: provider === 'github' ? { code: identity } : { access_token: identity } });
    };
    const own = `${provider}-${run}@example.test`;
    const taken = `${provider}-taken-${run}@example.test`;
    // Another provider account holds the address
    const identity = Buffer.from(JSON.stringify({ id: `1${id}`, login: `${provider.slice(0, 2)}o_${run}`, email: taken })).toString('base64url');
    const other = await call(`${A}/api/auth/${provider}`, { body: provider === 'github' ? { code: identity } : { access_token: identity } });
    assert.equal(other.status, 200, JSON.stringify(other.json));

    const first = await signIn(own);
    assert.equal(first.status, 200, JSON.stringify(first.json));
    // The provider's address changes to one another account holds
    const again = await signIn(taken);
    assert.equal(again.status, 200, JSON.stringify(again.json));
    assert.equal(again.json.user.id, first.json.user.id);
    assert.equal(again.json.user.email, own);
    assert.equal((await call(`${A}/api/auth/me`, { cookie: other.cookie })).json.user.email, taken);
  });
}

const googleToken = (aud?: string) =>
  Buffer.from(JSON.stringify({ id: `9${Date.now()}`, email: `aud-${run}@example.test`, aud })).toString('base64url');

test('google: an access token issued to another app signs nobody in', async () => {
  const r = await call(`${A}/api/auth/google`, { body: { access_token: googleToken('someone-elses-app') } });
  assert.equal(r.status, 401);
  assert.equal(r.cookie, undefined);
});

test('google: the generic CLIENT_ID, which GitHub reads, does not replace the Google client', async () => {
  const child = start(3996, { CLIENT_ID: 'a-github-app', GOOGLE_CLIENT_ID: '', VITE_GOOGLE_CLIENT_ID: 'shared-google' });
  try {
    await waitFor('http://127.0.0.1:3996');
    const signIn = (aud: string) => call('http://127.0.0.1:3996/api/auth/google', { body: { access_token: googleToken(aud) }, headers: address() });
    assert.equal((await signIn('a-github-app')).status, 401);
    assert.equal((await signIn('shared-google')).status, 200);
  } finally {
    await stop(child);
  }
});

test('github: the server callback hands the code and state back to the app unchanged', async () => {
  const res = await fetch(`${A}/api/auth/github/callback?code=abc&state=s%261`, { redirect: 'manual' });
  assert.equal(res.headers.get('location'), 'http://app.test/?code=abc&state=s%261');
});

for (const provider of ['github', 'google'] as const) {
  test(`${provider}: an address does not move an account to a second ${provider} identity`, async () => {
    const email = `relink-${provider}-${run}@example.test`;
    const signIn = (id: string) => {
      const identity = Buffer.from(JSON.stringify({ id: `${id}${Date.now() % 1e6}`, login: `rl${id}_${run}`, email })).toString('base64url');
      return call(`${A}/api/auth/${provider}`, { body: provider === 'github' ? { code: identity } : { access_token: identity } });
    };
    const first = await signIn('41');
    assert.equal(first.status, 200, JSON.stringify(first.json));
    const second = await signIn('42');
    assert.equal(second.status, 409);
    assert.equal(second.cookie, undefined);
    const me = await call(`${A}/api/auth/me`, { cookie: first.cookie });
    assert.equal(me.json.user[`${provider}Id`], first.json.user[`${provider}Id`]);
  });
}

test('registering cannot claim an address, so it cannot block its owner from signing in', async () => {
  const email = `squat-${run}@example.test`;
  const squat = await call(`${A}/api/auth/register`, { body: { username: `sq_${run}`, password: PASSWORD, email }, headers: address() });
  assert.equal(squat.status, 201);
  assert.ok(!squat.json.user.email);
  const identity = Buffer.from(JSON.stringify({ id: `55${Date.now()}`, login: `own_${run}`, email })).toString('base64url');
  const owner = await call(`${A}/api/auth/github`, { body: { code: identity } });
  assert.equal(owner.status, 200, JSON.stringify(owner.json));
  assert.notEqual(owner.json.user.id, squat.json.user.id);
});

test('a rejected request body is never written to the log', async () => {
  const child = start(3997, {}, 'pipe');
  let log = '';
  child.stderr!.on('data', (chunk) => { log += chunk; });
  try {
    await waitFor('http://127.0.0.1:3997');
    for (const body of ['{"username":"a","password":"do-not-log-me",}', '{"username":"a","password":"do-not-log-me\\u0000"}']) {
      assert.equal((await call('http://127.0.0.1:3997/api/auth/login', { body })).status, 400);
    }
    await new Promise((r) => setTimeout(r, 200));
    assert.doesNotMatch(log, /do-not-log-me/);
  } finally {
    await stop(child);
  }
});

for (const [game, match] of Object.entries(matches)) {
  test(`scores${game || '/scale-guess'}: needs sign-in, validates, scores itself, stores a resend once`, async () => {
    const user = await register(`s${game.slice(1, 4) || 'sg'}`);
    const url = `${A}/api/scores${game}`;
    assert.equal((await call(url, { body: match })).status, 401);
    assert.equal((await call(url, { body: { rounds: match.rounds.slice(1) }, cookie: user.cookie })).status, 400);
    assert.equal((await call(url, { body: '{"rounds":', cookie: user.cookie })).status, 400);

    const body = { ...match, submissionId: `match-${game.length}-${run}`, score: 1, totalScore: 1 };
    const [first, again] = await Promise.all([
      call(url, { body, cookie: user.cookie }),
      call(url, { body, cookie: user.cookie }),
    ]);
    assert.equal(first.status, 201, JSON.stringify(first.json));
    assert.equal(again.status, 201, JSON.stringify(again.json));
    const record = first.json.result ?? first.json.scoreRecord;
    assert.equal(record.id, (again.json.result ?? again.json.scoreRecord).id);
    assert.equal(String(record.user_id), String(user.id));
    if (game === '') assert.equal(record.total_score, 500);
    if (game === '/not-color-blind') assert.equal(record.score, 500);
    if (game === '/human-benchmark') assert.equal(record.average_reaction_ms, 230);

    const board = await call(`${A}/api/scores${game}/leaderboard`);
    assert.equal(board.status, 200);
    assert.ok(board.json.leaderboard.some((e: { user_id: unknown }) => String(e.user_id) === String(user.id)) || game === '');
  });
}

test('limits and bad query values do not cause server errors', async () => {
  for (const url of ['not-color-blind/leaderboard?limit=abc', 'human-benchmark/leaderboard?limit=-5', 'human-benchmark/user/abc?limit=x', 'not-color-blind/user/abc']) {
    assert.equal((await call(`${A}/api/scores/${url}`)).status, 200, url);
  }
  assert.equal((await call(`${A}/api/scores/user/99999999999999999`)).status, 404);
  assert.equal((await call(`${A}/api/scores/user/${encodeURIComponent("x' OR '1'='1")}`)).status, 404);
  assert.equal((await call(`${A}/api/auth/login`, { body: { username: "admin' OR 1=1--", password: 'x' } })).status, 401);
  assert.equal((await call(`${A}/api/auth/login`, { body: { username: ['a'], password: {} } })).status, 400);
  assert.equal((await call(`${A}/api/auth/register`, { body: { username: 'big', password: 'x'.repeat(40_000) } })).status, 413);
});

test('a hidden history is visible to its owner only', { skip: !db }, async () => {
  const { Client } = await import('pg');
  const owner = await register('private');
  await call(`${A}/api/scores/human-benchmark`, { body: matches['/human-benchmark'], cookie: owner.cookie });
  const client = new Client({ connectionString: db });
  await client.connect();
  await client.query('UPDATE users SET is_history_public = FALSE WHERE id = $1', [owner.id]);
  await client.end();
  const url = `${A}/api/scores/human-benchmark/user/${owner.id}`;
  assert.equal((await call(url)).json.scores.length, 0);
  assert.equal((await call(url, { cookie: owner.cookie })).json.scores.length, 1);
  assert.equal((await call(`${A}/api/scores/user/${owner.id}`)).json.recentScores.length, 0);
});

test('profile: sign-in required, unsafe picture URLs refused', async () => {
  const user = await register('profile');
  const url = `${A}/api/auth/profile`;
  assert.equal((await call(url, { method: 'PATCH', body: { name: 'x' } })).status, 401);
  assert.equal((await call(url, { method: 'PATCH', body: { avatarUrl: 'javascript:alert(1)', previousAvatarUrl: null }, cookie: user.cookie })).status, 400);
  const ok = await call(url, { method: 'PATCH', body: { name: 'New Name', avatarUrl: 'https://example.com/a.png', previousAvatarUrl: null }, cookie: user.cookie });
  assert.equal(ok.json.user.name, 'New Name');
});

test('CORS allows listed origins only; seeding is closed; errors stay quiet', async () => {
  const origin = async (value: string) =>
    (await fetch(`${A}/api/health`, { headers: { origin: value } })).headers.get('access-control-allow-origin');
  assert.equal(await origin('http://app.test'), 'http://app.test');
  assert.equal(await origin('https://evil.vercel.app'), null);
  assert.equal(await origin('http://localhost.evil.example'), null);
  assert.equal((await call(`${A}/api/puzzles/seed`, { method: 'POST', headers: address() })).status, 404);
  const health = await call(`${A}/api/health`);
  assert.equal(health.json.database.error, undefined);
});

test('repeated failed sign-ins are limited, across instances with a shared database', async () => {
  const body = { username: `nobody_${run}`, password: 'wrong' };
  const statuses: number[] = [];
  for (let i = 0; i < 12; i++) statuses.push((await call(`${i % 2 && db ? B : A}/api/auth/login`, { body })).status);
  assert.equal(statuses[0], 401);
  assert.equal(statuses[11], 429, statuses.join());
});

test('production refuses to start without a secret or a database', async () => {
  for (const env of [{ NODE_ENV: 'production', JWT_SECRET: '', DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/x' }, { NODE_ENV: 'production', DATABASE_URL: '' }]) {
    const child = start(3943, env);
    const code = await new Promise((resolve) => child.once('exit', resolve));
    assert.notEqual(code, 0);
  }
});

const status = (url: string) => fetch(url).then((r) => r.status, () => 0);

async function until(url: string, wanted: number, seconds = 40) {
  let last = 0;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; ) {
    last = await status(url);
    if (last === wanted) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.fail(`${url} answered ${last}, not ${wanted}`);
}

const stop = (child: ChildProcess) => {
  child.kill();
  return new Promise((r) => child.once('exit', r));
};

const BOARDS = ['/api/scores/leaderboard', '/api/scores/not-color-blind/leaderboard', '/api/scores/human-benchmark/leaderboard'];

/** A fresh database on the local server, dropped afterwards. */
async function withDatabase(label: string, body: (url: string, client: import('pg').Client) => Promise<void>) {
  const { Client } = await import('pg');
  const name = `synapse_${label}_${run}`;
  const url = new URL(db);
  url.pathname = `/${name}`;
  const admin = new Client({ connectionString: db });
  await admin.connect();
  // Every connection is closed even if a step is refused (no CREATEDB), or the test run never ends
  try {
    await admin.query(`CREATE DATABASE ${name}`);
    const client = new Client({ connectionString: url.href });
    try {
      await client.connect();
      await body(url.href, client);
    } finally {
      await client.end();
      await admin.query(`DROP DATABASE ${name} WITH (FORCE)`);
    }
  } finally {
    await admin.end();
  }
}

test('an unreachable database: the server listens, routes answer 503 without details', async () => {
  const child = start(3944, { DATABASE_URL: 'postgresql://u:p@127.0.0.1:1/x' });
  const base = 'http://127.0.0.1:3944';
  await until(`${base}/api`, 200);
  for (const board of BOARDS) {
    const r = await call(base + board);
    assert.equal(r.status, 503, board);
    assert.doesNotMatch(JSON.stringify(r.json), /ECONNREFUSED|127\.0\.0\.1|leaderboard/);
  }
  // A signed-in browser gets the same answer, not a server error
  assert.equal((await call(`${base}/api/auth/me`, { cookie: 'synapse_session=a.b.c' })).status, 503);
  const health = await call(`${base}/api/health`);
  assert.equal(health.status, 503);
  assert.equal(health.json.database.connected, false);
  assert.equal(health.json.database.initialized, false);
  assert.doesNotMatch(JSON.stringify(health.json), /ECONNREFUSED|127\.0\.0\.1/);
  await stop(child);
});

test('startup during an outage recovers by itself, and a later outage shows no stand-in data', { skip: !db }, async () => {
  const net = await import('node:net');
  const target = new URL(db);
  await withDatabase('outage', async (url) => {
    // The database is reached through this proxy, so it can be taken away and given back
    const sockets = new Set<import('node:net').Socket>();
    const proxy = net.createServer((from) => {
      const to = net.connect(Number(target.port || 5432), target.hostname);
      for (const s of [from, to]) {
        sockets.add(s);
        s.on('error', () => {}).on('close', () => { sockets.delete(s); from.destroy(); to.destroy(); });
      }
      from.pipe(to).pipe(from);
    });
    const up = () => new Promise<void>((r) => proxy.listen(3960, '127.0.0.1', r));
    const down = () => new Promise<void>((r) => { proxy.close(() => r()); sockets.forEach((s) => s.destroy()); });

    const through = new URL(url);
    through.port = '3960';
    const child = start(3946, { DATABASE_URL: through.href });
    const base = 'http://127.0.0.1:3946';
    try {
      await until(`${base}/api/health`, 503);
      await up();
      await until(`${base}/api/health`, 200);
      for (const board of BOARDS) assert.equal(await status(base + board), 200, board);

      await down();
      for (const board of BOARDS) assert.equal(await status(base + board), 500, board);
      const health = await call(`${base}/api/health`);
      assert.equal(health.status, 503);
      assert.equal(health.json.database.connected, false);
      assert.equal(health.json.database.initialized, true);

      await up();
      await until(`${base}/api/health`, 200);
    } finally {
      await stop(child);
      if (proxy.listening) await down();
    }
  });
});

test('a failed schema bootstrap applies nothing, turns health red and is retried', { skip: !db }, async () => {
  await withDatabase('broken', async (url, client) => {
    // Row level security cannot be enabled on a view, so the bootstrap fails near its end
    await client.query('CREATE VIEW rate_limits AS SELECT 1 AS x');
    const child = start(3945, { DATABASE_URL: url });
    const base = 'http://127.0.0.1:3945';
    try {
      await until(`${base}/api/health`, 503);
      const health = await call(`${base}/api/health`);
      assert.equal(health.json.database.connected, true);
      assert.equal(health.json.database.initialized, false);
      const tables = await client.query(`SELECT count(*)::int AS n FROM pg_tables WHERE schemaname = 'public'`);
      assert.equal(tables.rows[0].n, 0);

      await client.query('DROP VIEW rate_limits');
      await until(`${base}/api/health`, 200);
      const secured = await client.query(
        `SELECT count(*)::int AS n FROM pg_class WHERE relrowsecurity AND relnamespace = 'public'::regnamespace`,
      );
      assert.equal(secured.rows[0].n, 8);
    } finally {
      await stop(child);
    }
  });
});

test('instances starting together share the work, and a later start changes and locks nothing', { skip: !db }, async () => {
  await withDatabase('start', async (url, client) => {
    const ports = [3947, 3948, 3949];
    const together = ports.map((p) => start(p, { DATABASE_URL: url }));
    await Promise.all(ports.map((p) => until(`http://127.0.0.1:${p}/api/health`, 200)));
    await Promise.all(together.map(stop));
    const seeded = () => client.query(`SELECT count(*)::int AS n, max(updated_at)::text AS at FROM puzzle_items`).then((r) => r.rows[0]);
    const before = await seeded();
    assert.ok(before.n > 0);

    // Writers hold their tables: any ALTER or index build at startup would now time out
    await client.query('BEGIN');
    await client.query('LOCK TABLE users, game_results, puzzle_items, puzzles, not_color_blind_scores, human_benchmark_scores, revoked_sessions, rate_limits IN ROW EXCLUSIVE MODE');
    const later = start(3950, { DATABASE_URL: url });
    try {
      await until('http://127.0.0.1:3950/api/health', 200, 4);
    } finally {
      await client.query('ROLLBACK');
      await stop(later);
    }
    assert.deepEqual(await seeded(), before);
  });
});

/** A TCP server in front of the database (or of nothing), so a test can make it misbehave. */
async function listen(port: number, onConnection: (from: import('node:net').Socket) => void) {
  const net = await import('node:net');
  const sockets = new Set<import('node:net').Socket>();
  const server = net.createServer((from) => {
    sockets.add(from);
    from.on('error', () => {});
    onConnection(from);
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  return () => new Promise<void>((r) => { server.close(() => r()); sockets.forEach((s) => s.destroy()); });
}

test('a database that never answers: health is 503 within seconds', async () => {
  const close = await listen(3961, () => {});
  const child = start(3951, { DATABASE_URL: 'postgresql://u:p@127.0.0.1:3961/x', DATABASE_SSL: 'false' });
  try {
    await until('http://127.0.0.1:3951/api', 200);
    const started = Date.now();
    const health = await call('http://127.0.0.1:3951/api/health');
    assert.equal(health.status, 503);
    assert.equal(health.json.database.connected, false);
    assert.ok(Date.now() - started < 3500, `took ${Date.now() - started} ms`);
  } finally {
    await stop(child);
    await close();
  }
});

test('a bootstrap whose connection stalls lets go of the schema lock', { skip: !db }, async () => {
  const net = await import('node:net');
  const target = new URL(db);
  await withDatabase('stall', async (url, client) => {
    let stalled = false;
    // Once, stop passing answers back as soon as the schema lock is asked for
    const close = await listen(3962, (from) => {
      const to = net.connect(Number(target.port || 5432), target.hostname);
      let mute = false;
      from.on('data', (chunk) => {
        if (!stalled && chunk.includes('pg_advisory_xact_lock')) stalled = mute = true;
        to.write(chunk);
      });
      to.on('data', (chunk) => { if (!mute) from.write(chunk); });
      to.on('error', () => {}).on('close', () => from.destroy());
      from.on('close', () => to.destroy());
    });
    const through = new URL(url);
    through.port = '3962';
    const child = start(3952, { DATABASE_URL: through.href });
    try {
      // The client gives up after 15 s; the next attempt must get the lock. Rolling back on the
      // stalled connection instead would take another 15 s
      await until('http://127.0.0.1:3952/api/health', 200, 24);
      assert.equal(stalled, true);
    } finally {
      await stop(child);
      await close();
    }
  });
});

test('a schema step that times out on a lock is not reported as done', { skip: !db }, async () => {
  await withDatabase('locked', async (url, client) => {
    const first = start(3953, { DATABASE_URL: url });
    await until('http://127.0.0.1:3953/api/health', 200);
    await stop(first);
    const definition = () => client.query(
      `SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'not_color_blind_scores_score_check'`,
    ).then((r) => r.rows[0].def as string);
    await client.query(`ALTER TABLE not_color_blind_scores DROP CONSTRAINT not_color_blind_scores_score_check,
      ADD CONSTRAINT not_color_blind_scores_score_check CHECK (score <= 100)`);
    await client.query('BEGIN');
    await client.query('LOCK TABLE not_color_blind_scores IN ACCESS SHARE MODE');
    const child = start(3954, { DATABASE_URL: url });
    try {
      await until('http://127.0.0.1:3954/api/health', 503);
      // Past the 5 s lock timeout
      await new Promise((r) => setTimeout(r, 7000));
      assert.equal(await status('http://127.0.0.1:3954/api/health'), 503);
      await client.query('ROLLBACK');
      await until('http://127.0.0.1:3954/api/health', 200);
      assert.match(await definition(), /500/);
    } finally {
      await stop(child);
    }
  });
});

/** A proxy to the database that delays each answer and counts what the server does through it. */
async function slowDatabase(port: number, url: string, delayMs: number) {
  const net = await import('node:net');
  const target = new URL(db);
  const seen = { connections: 0, bootstraps: 0 };
  const close = await listen(port, (from) => {
    seen.connections++;
    const to = net.connect(Number(target.port || 5432), target.hostname);
    from.on('data', (chunk) => {
      if (chunk.includes('pg_advisory_xact_lock')) seen.bootstraps++;
      to.write(chunk);
    });
    to.on('data', (chunk) => setTimeout(() => from.write(chunk), delayMs));
    to.on('error', () => {}).on('close', () => from.destroy());
    from.on('close', () => to.destroy());
  });
  const through = new URL(url);
  through.port = String(port);
  return { url: through.href, seen, close };
}

test('serverless: requests wait for a slow bootstrap, which runs once', { skip: !db }, async () => {
  await withDatabase('slow', async (url) => {
    // The schema exists already, as in production
    const first = start(3959, { DATABASE_URL: url });
    await until('http://127.0.0.1:3959/api/health', 200);
    await stop(first);
    const proxy = await slowDatabase(3963, url, 250);
    const child = start(3955, { DATABASE_URL: proxy.url, VERCEL: '1' });
    const base = 'http://127.0.0.1:3955';
    try {
      // The status page needs no schema, and must not start work that nothing waits for
      await until(`${base}/api`, 200);
      await new Promise((r) => setTimeout(r, 500));
      assert.equal(proxy.seen.connections, 0);

      const started = Date.now();
      const [health, ...boards] = await Promise.all([call(`${base}/api/health`), ...BOARDS.map((b) => status(base + b))]);
      assert.ok(Date.now() - started > 2000, 'the bootstrap must outlast the old 2 s health limit');
      assert.deepEqual(boards, [200, 200, 200]);
      assert.equal(health.json.database.initialized, true);
      assert.equal(proxy.seen.bootstraps, 1);

      assert.equal(await status(`${base}/api/health`), 200);
      assert.equal(proxy.seen.bootstraps, 1);
    } finally {
      await stop(child);
      await proxy.close();
    }
  });
});

test('serverless: a failed bootstrap is reported, and only a request retries it', async () => {
  let connections = 0;
  const close = await listen(3964, (from) => { connections++; from.destroy(); });
  const child = start(3956, { DATABASE_URL: 'postgresql://u:p@127.0.0.1:3964/x', VERCEL: '1' });
  const base = 'http://127.0.0.1:3956';
  try {
    await until(`${base}/api`, 200);
    assert.equal(await status(base + BOARDS[0]), 503);
    // Past the first backoff: a timer would have connected again
    await new Promise((r) => setTimeout(r, 1500));
    assert.equal(connections, 1);
    const health = await call(`${base}/api/health`);
    assert.equal(health.status, 503);
    assert.equal(health.json.database.initialized, false);
    assert.ok(connections > 1);
  } finally {
    await stop(child);
    await close();
  }
});

test('serverless: health does not answer while the bootstrap is still pending', async () => {
  const close = await listen(3965, () => {});
  const child = start(3957, { DATABASE_URL: 'postgresql://u:p@127.0.0.1:3965/x', VERCEL: '1' });
  try {
    await until('http://127.0.0.1:3957/api', 200);
    const started = Date.now();
    const health = await call('http://127.0.0.1:3957/api/health');
    // Settled by the 10 s connection timeout, not by the health limit
    assert.ok(Date.now() - started > 8000, `took ${Date.now() - started} ms`);
    assert.equal(health.status, 503);
    assert.equal(health.json.database.initialized, false);
  } finally {
    await stop(child);
    await close();
  }
});

test('a holder that stops responding loses the schema lock to the database', { skip: !db }, async () => {
  const net = await import('node:net');
  const target = new URL(db);
  await withDatabase('frozen', async (url) => {
    let frozen = false;
    // The first connection to take the lock hears nothing more, and the database never sees it close
    const close = await listen(3966, (from) => {
      const to = net.connect(Number(target.port || 5432), target.hostname);
      let mine = false;
      from.on('data', (chunk) => {
        if (!frozen && chunk.includes('pg_advisory_xact_lock')) frozen = mine = true;
        to.write(chunk);
      });
      to.on('data', (chunk) => { if (!mine) from.write(chunk); });
      to.on('error', () => {}).on('close', () => from.destroy());
      from.on('close', () => { if (!mine) to.destroy(); });
    });
    const through = new URL(url);
    through.port = '3966';
    const child = start(3958, { DATABASE_URL: through.href });
    try {
      await until('http://127.0.0.1:3958/api/health', 200, 40);
      assert.equal(frozen, true);
    } finally {
      await stop(child);
      await close();
    }
  });
});

test('serverless: repeated failures release their connections, stay retryable and log no SQL', { skip: !db }, async () => {
  await withDatabase('retry', async (url, client) => {
    // Row level security cannot be enabled on a view, so every bootstrap fails near its end
    await client.query('CREATE VIEW rate_limits AS SELECT 1 AS x');
    const child = start(3967, { DATABASE_URL: url, VERCEL: '1', DB_POOL_MAX: '1' }, 'pipe');
    let log = '';
    child.stderr!.on('data', (chunk) => { log += chunk; });
    const base = 'http://127.0.0.1:3967';
    try {
      await until(`${base}/api`, 200);
      // With a pool of one, a connection that is not released would make the next attempt time out
      for (const wait of [0, 700, 1200, 2200]) {
        await new Promise((r) => setTimeout(r, wait));
        assert.equal(await status(base + BOARDS[0]), 503);
      }
      assert.equal(log.match(/initDb failed at step "row level security"/g)?.length, 4, log);
      assert.match(log, /code=42809/);
      assert.doesNotMatch(log, /ALTER TABLE|SELECT|postgresql:|127\.0\.0\.1|connection timed out/);

      await client.query('DROP VIEW rate_limits');
      await until(`${base}${BOARDS[0]}`, 200);
    } finally {
      await stop(child);
    }
  });
});

test('connection failures are logged without the host or account name', async () => {
  const child = start(3968, { DATABASE_URL: 'postgresql://secretuser:secretpass@dbsecrethost:5432/secretdb', DATABASE_SSL: '', VERCEL: '1' }, 'pipe');
  let log = '';
  child.stderr!.on('data', (chunk) => { log += chunk; });
  const base = 'http://127.0.0.1:3968';
  try {
    await until(`${base}/api`, 200);
    assert.equal(await status(base + BOARDS[0]), 503);
    await new Promise((r) => setTimeout(r, 200));
    assert.match(log, /initDb failed at step "connect" after \d+ ms \(total \d+ ms\), code=/);
    assert.match(log, /Database initialization failed, retrying in \d+ ms: code=/);
    assert.doesNotMatch(log, /secret/);
  } finally {
    await stop(child);
  }
});

/** The project the avatar tests configure. It does not exist: its requests go to the fake Storage. */
const PROJECT = 'https://testref.supabase.co';
const toFake = (port: number) =>
  `const f=globalThis.fetch;globalThis.fetch=(u,i)=>f(String(u).replace("${PROJECT}","http://127.0.0.1:${port}"),i)`;

/** How Storage reports a missing object: HTTP 400, the real status in the body. */
const NO_SUCH_KEY = { statusCode: '404', code: 'NoSuchKey', error: 'not_found', message: 'Object not found' };

/** Stands in for Supabase Storage: the objects it holds, with copies and deletes that can be slow or fail. */
async function fakeStorage(port: number) {
  const http = await import('node:http');
  const objects = new Set<string>();
  const deleted: string[] = [];
  const state = { failDelete: false, failCopy: false, copyDelayMs: 0, deleteDelayMs: 0, copying: 0, deleting: 0, keys: new Set<string>(),
    copyReply: null as null | { status: number; body: object } };
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      state.keys.add(String(req.headers.apikey));
      const sent = JSON.parse(body);
      if (req.url === '/storage/v1/object/copy') {
        state.copying++;
        setTimeout(() => {
          if (state.failCopy) { res.writeHead(500).end(); return; }
          const reply = state.copyReply ?? (objects.has(sent.sourceKey) ? null : { status: 400, body: NO_SUCH_KEY });
          if (reply) { res.writeHead(reply.status, { 'content-type': 'application/json' }).end(JSON.stringify(reply.body)); return; }
          objects.add(sent.destinationKey);
          res.end('{}');
        }, state.copyDelayMs);
        return;
      }
      if (state.failDelete) { res.writeHead(500).end(); return; }
      state.deleting++;
      setTimeout(() => {
        const removed = (sent.prefixes as string[]).filter((n) => objects.delete(n));
        deleted.push(...removed);
        res.end(JSON.stringify(removed.map((n) => ({ name: n }))));
      }, state.deleteDelayMs);
    });
  });
  await new Promise<void>((r) => server.listen(port, '127.0.0.1', r));
  const origin = PROJECT;
  const url = (name: string) => `${origin}/storage/v1/object/public/avatars/${name}`;
  return {
    origin, objects, deleted, state, url,
    /** As the browser does: puts a file in the bucket and returns its public URL. */
    upload(userId: number, stamp: number) {
      objects.add(`${userId}-${stamp}.png`);
      return url(`${userId}-${stamp}.png`);
    },
    close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }),
  };
}

const objectName = (url: string) => url.split('/avatars/')[1];

/** A server with storage configured, and a way to sign up and save on it. */
async function withStorage(port: number, env: Record<string, string>, body: (ctx: {
  base: string;
  store: Awaited<ReturnType<typeof fakeStorage>>;
  join: (name: string, extra?: Record<string, string>) => ReturnType<typeof call>;
}) => Promise<void>) {
  const store = await fakeStorage(port + 1);
  const child = start(port, {
    SUPABASE_URL: PROJECT, SUPABASE_SERVICE_ROLE_KEY: 'test-service-key',
    // A small heap, so a check that hoards memory fails here
    NODE_OPTIONS: `--max-old-space-size=256 --import=data:text/javascript,${encodeURIComponent(toFake(port + 1))}`,
    ...env,
  });
  const base = `http://127.0.0.1:${port}`;
  try {
    await waitFor(base);
    const join = (name: string, extra: Record<string, string> = {}) =>
      call(`${base}/api/auth/register`, { body: { username: `${name}_${run}`, password: PASSWORD, ...extra }, headers: address() });
    await body({ base, store, join });
  } finally {
    await stop(child);
    await store.close();
  }
}

/** One signed-up user. `save` behaves as an up-to-date page: it says which picture it replaces. */
function account(base: string, who: Awaited<ReturnType<typeof call>>) {
  const patch = (body: Record<string, unknown>) => call(`${base}/api/auth/profile`, { method: 'PATCH', cookie: who.cookie, body });
  const current = async (): Promise<string | null> => (await call(`${base}/api/auth/me`, { cookie: who.cookie })).json.user.avatarUrl ?? null;
  const save = async (avatarUrl: string | null) => patch({ avatarUrl, previousAvatarUrl: await current() });
  return { id: who.json.user.id as number, patch, current, save };
}

test('avatars: only the owner can use or remove a stored picture', async () => {
  await withStorage(3970, {}, async ({ base, store, join }) => {
    const ann = account(base, await join('ann'));
    const bob = account(base, await join('bob'));

    const uploaded = store.upload(ann.id, 1);
    let r = await ann.save(uploaded);
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.equal(r.json.avatarCleanup, 'none');
    // Stored under a new name, and the upload it came from is gone
    const first: string = r.json.user.avatarUrl;
    assert.notEqual(first, uploaded);
    assert.match(objectName(first), new RegExp(`^${ann.id}-\\d+\\.png$`));
    assert.deepEqual([...store.objects], [objectName(first)]);

    // Bob cannot take Ann's picture, in any spelling, at sign-up or later
    const theirs = [
      first, `${first}?v=1`, `${first}#x`, first.replace('/public/', '/sign/'),
      first.replace('testref', 'otherref'), first.replace('/avatars/', '/avatars/x/../'),
      first.replace('/avatars/', '/avatars%2F'), `${store.origin}/storage/v1/render/image/public/avatars/${objectName(first)}`,
    ];
    for (const url of theirs) assert.equal((await bob.save(url)).status, 400, url);
    assert.equal((await join('eve', { avatarUrl: first })).status, 400);

    // Nor can Ann spell her own picture another way, which would make cleanup delete the live file
    const name = objectName(first);
    const spelled = [
      name.replace('-', '%2D'), name.replace('-', '%2d'), name.replace('.', '%2E'), name.replace('png', '%70ng'),
      name.replace('-', '%252D'), `./${name}`, `x/../${name}`, `/${name}`, `x\\..\\${name}`, `${name}/`, `${name}%00`,
      `${ann.id}-1.`, `${ann.id}-1.p_g`, `${ann.id}-1.png.exe`, `${ann.id}-1.abcdefghijk`, `${ann.id}-a.png`, `${ann.id}.png`, `${ann.id}-1`,
    ];
    for (const path of spelled) assert.equal((await ann.patch({ avatarUrl: store.url(path), previousAvatarUrl: first })).status, 400, path);
    assert.equal((await ann.patch({ avatarUrl: first.replace('https:', 'HTTPS:'), previousAvatarUrl: first })).status, 400);
    assert.equal(await ann.current(), first);
    assert.ok(store.objects.has(name));

    // A name-only save leaves the picture; replacing it removes the old object
    r = await ann.patch({ name: 'Ann' });
    assert.equal(r.json.user.avatarUrl, first);
    assert.equal(r.json.avatarCleanup, 'none');
    r = await ann.save(store.upload(ann.id, 2));
    assert.equal(r.json.avatarCleanup, 'deleted');
    assert.equal(store.objects.has(name), false);
    const second: string = r.json.user.avatarUrl;

    // A removed picture cannot be brought back, and a copy that fails changes nothing
    assert.equal((await ann.save(first)).status, 409);
    store.state.failCopy = true;
    assert.equal((await ann.save(store.upload(ann.id, 3))).status, 503);
    store.state.failCopy = false;
    assert.equal(await ann.current(), second);

    // Preset, then nothing
    assert.equal((await ann.save('https://api.dicebear.com/7.x/bottts/svg?seed=Cosmo')).json.avatarCleanup, 'deleted');
    assert.equal((await ann.save(null)).json.avatarCleanup, 'none');

    // A failed delete saves the change and says so
    const kept: string = (await ann.save(store.upload(ann.id, 4))).json.user.avatarUrl;
    store.state.failDelete = true;
    r = await ann.save(null);
    assert.equal(r.status, 200);
    assert.equal(r.json.avatarCleanup, 'failed');
    assert.equal(r.json.user.avatarUrl, undefined);
    assert.ok(store.objects.has(objectName(kept)));
    // So is a new picture whose original upload could not be removed
    assert.equal((await ann.save(store.upload(ann.id, 5))).json.avatarCleanup, 'failed');
    store.state.failDelete = false;

    assert.deepEqual([...store.state.keys], ['test-service-key']);
  });
});

test('avatars: a picture another profile shows is kept, however it is spelled', { skip: !db }, async () => {
  await withDatabase('shared', async (url, client) => {
    await withStorage(3972, { DATABASE_URL: url }, async ({ base, store, join }) => {
      const ann = account(base, await join('ann'));
      const bob = account(base, await join('bob'));
      for (const [stamp, spell] of [[1, (u: string) => u], [2, (u: string) => u.replace(`${ann.id}-`, `${ann.id}%2D`)]] as const) {
        const shared = store.upload(ann.id, stamp);
        // Shared before this rule existed
        await client.query('UPDATE users SET avatar_url = $1 WHERE id = $2', [shared, ann.id]);
        await client.query('UPDATE users SET avatar_url = $1 WHERE id = $2', [spell(shared), bob.id]);
        assert.equal((await ann.save(null)).json.avatarCleanup, 'kept');
        // Removing it from Bob cannot delete Ann's object either
        assert.equal((await bob.save(null)).json.avatarCleanup, 'kept');
        assert.ok(store.objects.has(objectName(shared)));
      }
    });
  });
});

test('avatars: without storage settings, ownership still holds and no cleanup is claimed', async () => {
  const ann = await register('noconfig');
  const bucket = 'https://x.supabase.co/storage/v1/object/public/avatars/';
  const save = (avatarUrl: string | null, previousAvatarUrl: string | null) =>
    call(`${A}/api/auth/profile`, { method: 'PATCH', cookie: ann.cookie, body: { avatarUrl, previousAvatarUrl } });
  assert.equal((await save(`${bucket}${ann.id + 1}-1.png`, null)).status, 400);
  assert.equal((await save(`${bucket}${ann.id}%2D1.png`, null)).status, 400);
  assert.equal((await save(`${bucket}${ann.id}-1.png`, null)).status, 200);
  assert.equal((await save(null, `${bucket}${ann.id}-1.png`)).json.avatarCleanup, 'failed');
});

test('avatars: a delete that lands late cannot remove the current picture', async () => {
  await withStorage(3974, {}, async ({ base, store, join }) => {
    const ann = account(base, await join('late'));
    const old: string = (await ann.save(store.upload(ann.id, 1))).json.user.avatarUrl;

    // Storage takes longer to delete than the server waits
    store.state.deleteDelayMs = 4500;
    const preset = 'https://api.dicebear.com/7.x/bottts/svg?seed=a';
    assert.equal((await ann.save(preset)).json.avatarCleanup, 'failed');
    assert.ok(store.objects.has(objectName(old)), 'the delete is still under way');

    // Stale pages are refused; an up-to-date one may ask for the old address again
    store.state.deleteDelayMs = 0;
    assert.equal((await ann.patch({ avatarUrl: old })).status, 409);
    assert.equal((await ann.patch({ avatarUrl: old, previousAvatarUrl: old })).status, 409);
    const again = await ann.save(old);
    assert.equal(again.status, 200, JSON.stringify(again.json));
    const current: string = again.json.user.avatarUrl;
    assert.notEqual(current, old);

    for (let i = 0; i < 300 && !store.deleted.includes(objectName(old)); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(store.deleted.includes(objectName(old)));
    assert.equal(await ann.current(), current);
    assert.ok(store.objects.has(objectName(current)));
  });
});

test('avatars: of several replacements at once, one wins and the rest leave nothing behind', async () => {
  await withStorage(3976, {}, async ({ base, store, join }) => {
    const ann = account(base, await join('many'));
    const start: string = (await ann.save(store.upload(ann.id, 1))).json.user.avatarUrl;
    store.state.copyDelayMs = 300;
    const uploads = [2, 3, 4, 5].map((stamp) => store.upload(ann.id, stamp));
    const results = await Promise.all(uploads.map((url) => ann.patch({ avatarUrl: url, previousAvatarUrl: start })));
    assert.deepEqual(results.map((r) => r.status).sort(), [200, 409, 409, 409]);
    const winner = results.findIndex((r) => r.status === 200);
    const current: string = results[winner].json.user.avatarUrl;
    assert.equal(await ann.current(), current);
    // The winner's copy and the losers' own uploads: no stray copies, and no old picture
    assert.deepEqual([...store.objects].sort(), [objectName(current), ...uploads.filter((_, i) => i !== winner).map(objectName)].sort());
  });
});

test('avatars: a locked profile is refused at once, and Storage is never waited on with a connection held', { skip: !db }, async () => {
  const { Client } = await import('pg');
  await withDatabase('locks', async (url) => {
    await withStorage(3978, { DATABASE_URL: url, DB_POOL_MAX: '3', VERCEL: '' }, async ({ base, join }) => {
      const ann = account(base, await join('held'));
      const holder = new Client({ connectionString: url });
      await holder.connect();
      try {
        await holder.query('BEGIN');
        await holder.query('SELECT * FROM users WHERE id = $1 FOR UPDATE', [ann.id]);
        const started = Date.now();
        const results = await Promise.all(Array.from({ length: 6 }, () => ann.patch({ name: 'x' })));
        assert.deepEqual(results.map((r) => r.status), Array(6).fill(409));
        assert.equal(await status(base + BOARDS[0]), 200);
        assert.ok(Date.now() - started < 2500, `took ${Date.now() - started} ms`);
        await holder.query('ROLLBACK');
        assert.equal((await ann.patch({ name: 'x' })).status, 200);
      } finally {
        await holder.end();
      }
    });
    await withStorage(3980, { DATABASE_URL: url, DB_POOL_MAX: '1' }, async ({ base, store, join }) => {
      const bea = account(base, await join('slow'));
      store.state.copyDelayMs = store.state.deleteDelayMs = 1500;
      const saving = bea.patch({ avatarUrl: store.upload(bea.id, 1), previousAvatarUrl: null });
      for (const busy of ['copying', 'deleting'] as const) {
        while (store.state[busy] === 0) await new Promise((r) => setTimeout(r, 10));
        const started = Date.now();
        assert.equal(await status(base + BOARDS[0]), 200);
        assert.ok(Date.now() - started < 1000, `${busy}: waited ${Date.now() - started} ms`);
      }
      assert.equal((await saving).status, 200);
    });
  });
});

test('avatars: an external URL cannot hold back cleanup', async () => {
  await withStorage(3982, {}, async ({ base, store, join }) => {
    const ann = account(base, await join('target'));
    const mal = account(base, await join('mal'));
    let shown: string = (await ann.save(store.upload(ann.id, 1))).json.user.avatarUrl;

    // Each names, or might name, the file Ann is about to stop using
    const external = [
      () => 'https://example.com/avatars/%',
      () => 'https://example.com/storage/avatars/%',
      (name: string) => `https://example.com/avatars/${name}`,
      (name: string) => `https://example.com/?file=${name}`,
      (name: string) => `https://example.com/avatars/${name.replace('-', '%2D')}`,
      (name: string) => `https://example.com/%E0%A4%A/avatars/${name}`,
    ];
    let stamp = 2;
    for (const make of external) {
      const url = make(objectName(shown));
      assert.equal((await mal.save(url)).status, 200, url);
      const r = await ann.save(store.upload(ann.id, stamp++));
      assert.equal(r.json.avatarCleanup, 'deleted', url);
      shown = r.json.user.avatarUrl;
      assert.deepEqual([...store.objects], [objectName(shown)], url);
    }
    // The same at sign-up
    assert.equal((await join('mal2', { avatarUrl: `https://example.com/avatars/${objectName(shown)}` })).status, 201);
    assert.equal((await ann.save(null)).json.avatarCleanup, 'deleted');
    assert.deepEqual([...store.objects], []);

    // One dressed up as storage is refused, so it is never stored at all
    assert.equal((await mal.save('https://example.com/storage/v1/object/public/avatars/x.png')).status, 400);
  });
});

test('avatars: rows stored before the checks protect a file only from the project host', { skip: !db }, async () => {
  await withDatabase('history', async (url, client) => {
    const origin = PROJECT;
    const env = { DATABASE_URL: url, RATE_LIMITS: 'off' };
    await withStorage(3984, env, async ({ base, store, join }) => {
      const ann = account(base, await join('owner'));
      const holder = account(base, await join('holder'));
      const at = (name: string) => `${origin}/storage/v1/object/public/avatars/${name}`;
      const show = (id: number, value: string | null) => client.query('UPDATE users SET avatar_url = $1 WHERE id = $2', [value, id]);
      let stamp = 1;
      const upload = () => {
        const name = `${ann.id}-${stamp++}.png`;
        store.objects.add(name);
        return at(name);
      };
      /** Ann has a picture, another row holds what `make` returns, Ann removes hers. */
      const removeWhile = async (make: (name: string) => string) => {
        const saved = await ann.save(upload());
        assert.equal(saved.status, 200, JSON.stringify(saved.json));
        const name = objectName(saved.json.user.avatarUrl);
        const row = make(name);
        await show(holder.id, row);
        const r = await ann.save(null);
        await show(holder.id, null);
        return { row, cleanup: r.json.avatarCleanup, stored: store.objects.has(name) };
      };

      const path = '/storage/v1/object/public/avatars/';
      const external: ((name: string) => string)[] = [
        () => 'https://example.com/avatars/%',
        () => 'https://example.com/storage/avatars/%',
        () => 'https://storage.example.com/avatars/%',
        () => 'https://example.com/%?storage&avatars',
        () => 'https://example.com/storage/v1/x/avatars/a?q=%',
        () => `https://example.com${path}%`,
        (n) => `https://example.com${path}${n}`,
        (n) => `https://example.com/${path}${n}`,
        (n) => `https://example.com/storage%2Fv1%2Fx%2Favatars%2F${n}`,
        (n) => `https://otherref.supabase.co${path}${n}`,
        (n) => `https://testref.supabase.co.example.com${path}${n}`,
        (n) => `https://testref.supabase.co@example.com${path}${n}`,
        (n) => `https://example.com/?file=${n}`,
        (n) => `https://example.com${path}${n.replace('-', '-\t')}`,
        (n) => `https://example.com${path}${n.replace('-', '\r\n-')}`,
        (n) => `https://example.com${path}${n.replace('-', '%252D')}`,
        (n) => `//example.com${path}${n}`,
        (n) => `${path}${n}`,
        // Malformed, on the project itself, naming no file of Ann's
        () => `${origin}${path}%`,
        () => `${origin}/%?storage&avatars`,
      ];
      for (const make of external) {
        const { row, cleanup, stored } = await removeWhile(make);
        assert.deepEqual([cleanup, stored], ['deleted', false], row);
      }

      const genuine: ((name: string) => string)[] = [
        (n) => at(n),
        (n) => at(n).replace('https:', 'http:'),
        (n) => at(n).replace('testref.', 'testref.storage.'),
        (n) => at(n).replace('https://testref', 'HTTPS://TestRef'),
        (n) => `${at(n)}?t=1&download=me.png`,
        (n) => `${at(n)}?broken=%`,
        (n) => at(n.replace('-', '%2D')),
        (n) => at(n.replace('-', '%2d').replace('.png', '%2E%70ng')),
        (n) => `${origin}/storage/v1/render/image/public/avatars/${n}?width=64`,
        (n) => `https://testref.supabase.co.${path}${n}`,
        (n) => `https://testref.supabase.co./storage//v1/object/public/avatars//${n}`,
        (n) => `https://testref.storage.supabase.co./${path}${n}`,
        // The URL parser drops tabs and line breaks, so these are all the same file
        (n) => at(n.replace('-', '-\t')),
        (n) => at(n.replace('.png', '.p\nng')),
        (n) => at(n.replace('-', '\r\n-')),
        (n) => at(n).replace('testref', 'test\tref'),
        (n) => at(n.replace('-', '%\t2D')),
        (n) => `${at(n.replace('-', '-\n'))}?broken=%`,
        // Encoded more than once, or alongside bad encoding
        (n) => at(n.replace('-', '%252D')),
        (n) => at(`%E0%A4%A/../${n.replace('-', '%2D')}`),
        (n) => at(`${n.replace('-', '%2D')}%`),
        // No scheme: a browser still loads it from the project
        (n) => `//testref.supabase.co${path}${n}`,
      ];
      for (const make of genuine) {
        const { row, cleanup, stored } = await removeWhile(make);
        assert.deepEqual([cleanup, stored], ['kept', true], row);
      }

      // The same hosts are refused on write, so the live file cannot be saved under another spelling
      const current: string = (await ann.save(upload())).json.user.avatarUrl;
      const name = objectName(current);
      for (const make of genuine.slice(1)) {
        const r = await ann.patch({ avatarUrl: make(name), previousAvatarUrl: current });
        assert.equal(r.status, 400, make(name));
        assert.equal((await holder.save(make(name))).status, 400, make(name));
      }
      assert.equal(await ann.current(), current);
      assert.ok(store.objects.has(name));

      // A row that already holds such a spelling of its own file keeps the file
      await show(ann.id, `https://testref.supabase.co./storage//v1/object/public/avatars/${name}`);
      assert.equal((await ann.save(null)).json.avatarCleanup, 'kept');
      assert.ok(store.objects.has(name));

      // Replacing and removing still work
      const first: string = (await ann.save(upload())).json.user.avatarUrl;
      assert.equal((await ann.save(upload())).json.avatarCleanup, 'deleted');
      assert.equal(store.objects.has(objectName(first)), false);
      assert.equal((await ann.save(null)).json.avatarCleanup, 'deleted');
    });
  });
});

/**
 * Runs `code` against the storage helper in its own process with a small heap, so a check that hoards
 * memory dies and one that stalls times out. `Storage` requests are recorded, never sent.
 */
async function probe(env: Record<string, string>, code: string) {
  const { execFileSync } = await import('node:child_process');
  const script = `(async () => {
    const pick = (m, key) => (m[key] ? m : m.default);
    const storage = pick(await import('./src/avatarStorage.ts'), 'removeOldAvatar');
    const database = pick(await import('./src/db.ts'), 'initDb');
    const pool = database.default.query ? database.default : database.default.default;
    if (process.env.DATABASE_URL && !process.env.VERCEL) await database.initDb();
    const sent = [];
    globalThis.fetch = async (url) => { sent.push(String(url)); return new Response('[]'); };
    const logged = [];
    console.error = (...parts) => { logged.push(parts.map(String).join(' ')); };
    console.warn = console.log = () => {};
    const timed = (work) => { const t = Date.now(); const value = work(); return { value, ms: Date.now() - t }; };
    ${code}
  })().then((out) => { process.stdout.write('\\n@@' + JSON.stringify(out)); process.exit(0); });`;
  const out = execFileSync(process.execPath, ['--max-old-space-size=256', '--import', 'tsx', '-e', script], {
    env: {
      ...process.env, NODE_OPTIONS: '', DATABASE_URL: db, DATABASE_SSL: 'false', NODE_ENV: 'test', VERCEL: '',
      SUPABASE_URL: PROJECT, VITE_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', ...env,
    },
    encoding: 'utf8', timeout: 60_000, stdio: ['ignore', 'pipe', 'ignore'],
  });
  return JSON.parse(out.slice(out.lastIndexOf('@@') + 2));
}

/** A URL whose path holds one character encoded `layers` times, padded to the largest accepted size. */
const nested = (head: string, layers: number, size = 1_500_000) => {
  const start = `${head}%${'25'.repeat(layers - 1)}41`;
  return start + 'a'.repeat(Math.max(0, size - start.length));
};

test('avatars: the URL check takes bounded time and memory on hostile input', async () => {
  const out = await probe({ DATABASE_URL: '' }, `
    const nested = ${nested.toString()};
    const inputs = [
      nested('data:image/png,', 2000),
      nested('data:image/png,', 5000),
      nested('https://example.com/', 5000),
      nested('${PROJECT}/', 5000),
      ('data:image/png,' + '/storage/v1/'.repeat(125000)).slice(0, 1500000),
      'data:image/png,' + '%41'.repeat(499990),
      'data:image/png,' + '%'.repeat(1499000),
    ];
    return inputs.map((url) => timed(() => storage.isAvatarStorageUrl(url)));
  `);
  for (const [i, { ms }] of out.entries()) assert.ok(ms < 1500, `input ${i} took ${ms} ms`);
  assert.deepEqual(out.map((r: { value: boolean }) => r.value), [false, false, false, true, false, false, false]);
});

test('avatars: decoding stops at three passes, and doubt protects only on the project host', async () => {
  const out = await probe({}, `
    const nested = ${nested.toString()};
    const P = '${PROJECT}/storage/v1/object/public/avatars/';
    const name = '900001-1.png';
    // The name with its dash encoded 'layers' times
    const hidden = (layers, file = name) => file.replace('-', '%' + '25'.repeat(layers - 1) + '2D');
    const rows = {
      one: P + hidden(1), two: P + hidden(2), three: P + hidden(3), four: P + hidden(4), deep: P + hidden(5000),
      threeOfAnother: P + hidden(3, '900002-2.png'), fourOfAnother: P + hidden(4, '900002-2.png'),
      percent: P + '%', letters: P + '%zz', truncated: P + '%E0%A4%A', many: P + '%%%2', namedMalformed: P + name + '?x=%zz%',
      external: 'https://example.com/storage/v1/object/public/avatars/' + hidden(1),
      externalDeep: nested('https://example.com/avatars/', 5000, 2000),
      externalBroken: 'https://example.com/avatars/%?' + name,
      largeData: nested('data:image/png,', 5000),
      shouting: 'DATA:image/svg+xml,%' + name,
    };
    const stamp = Date.now();
    const { rows: added } = await pool.query(
      'INSERT INTO users (username, avatar_url) VALUES ($1, $2) RETURNING *', ['probe' + stamp, 'x']);
    const id = added[0].id;
    const set = (url) => process.env.DATABASE_URL
      ? pool.query('UPDATE users SET avatar_url = $1 WHERE id = $2', [url, id])
      : (added[0].avatar_url = url);
    const results = {};
    for (const [key, url] of Object.entries(rows)) {
      await set(url);
      let returned = 0;
      const query = pool.query;
      pool.query = async (...args) => {
        const result = await query.apply(pool, args);
        returned += result.rows.filter((row) => row.avatar_url === url).length;
        return result;
      };
      const t = Date.now();
      // Without a service key: 'failed' means it would have been deleted, 'kept' that the row protects it
      const cleanup = await storage.removeOldAvatar(P + name, 900001);
      results[key] = { cleanup, returned, ms: Date.now() - t };
      pool.query = query;
    }
    await set(null);
    return results;
  `);
  const protects = ['one', 'two', 'three', 'four', 'deep', 'fourOfAnother', 'namedMalformed'];
  for (const [key, r] of Object.entries(out as Record<string, { cleanup: string; returned: number; ms: number }>)) {
    assert.equal(r.cleanup, protects.includes(key) ? 'kept' : 'failed', key);
    assert.ok(r.ms < 1500, `${key} took ${r.ms} ms`);
    // Data URLs are never even loaded
    if (key === 'largeData' || key === 'shouting') assert.equal(r.returned, 0, key);
  }
  assert.equal(out.one.returned, 1);
});

test('avatars: the key is only sent to an https Supabase project', async () => {
  const run = (url: string) => probe({ DATABASE_URL: '', SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: 'k' }, `
    const file = new URL(process.env.SUPABASE_URL).origin + '/storage/v1/object/public/avatars/900001-1.png';
    const cleanup = await storage.removeOldAvatar(file, 900001);
    const copy = await storage.copyAvatar('900001-1.png', 900001);
    return { cleanup, copy: typeof copy === 'string' ? copy : 'copied', sent };
  `);
  for (const url of [
    'http://testref.supabase.co', 'https://example.com', 'https://testref.supabase.co.example.com',
    'https://testref.supabase.co:8443', 'https://user@testref.supabase.co', 'https://supabase.co',
  ]) {
    const r = await run(url);
    assert.deepEqual([r.copy, r.sent], ['misconfigured', []], url);
  }
  for (const url of [PROJECT, `${PROJECT}/`, 'https://testref.storage.supabase.co']) {
    const r = await run(url);
    assert.equal(r.sent.length, 2, url);
    assert.ok(r.sent.every((to: string) => to.startsWith(new URL(url).origin)), url);
  }
});

test('avatars: a maximum-size hostile picture is refused without stalling the server', async () => {
  await withStorage(3986, {}, async ({ base, join }) => {
    const ann = account(base, await join('hostile'));
    for (const picture of [
      nested('data:image/png,', 2000), nested('data:image/png,', 5000),
      ('data:image/png,' + '/storage/v1/'.repeat(125_000)).slice(0, 1_500_000),
    ]) {
      const started = Date.now();
      const r: Awaited<ReturnType<typeof call>> = await ann.patch({ avatarUrl: picture, previousAvatarUrl: null });
      assert.equal(r.status, 400);
      assert.ok(Date.now() - started < 3000, `took ${Date.now() - started} ms`);
    }
    assert.equal(await status(`${base}/api/health`), 200);
  });
});

test('avatars: a SUPABASE_URL that differs from VITE_SUPABASE_URL is an explicit error', async () => {
  const run = (env: Record<string, string>) => probe({ DATABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: 'secret-key-value', ...env }, `
    const file = '${PROJECT}/storage/v1/object/public/avatars/900001-1.png';
    const copy = await storage.copyAvatar('900001-1.png', 900001);
    const cleanup = await storage.removeOldAvatar(file, 900001);
    return { copy: typeof copy === 'string' ? copy : 'copied', cleanup, sent, logged };
  `);
  for (const env of [
    { VITE_SUPABASE_URL: 'https://otherref.supabase.co' },
    { VITE_SUPABASE_URL: 'not a url' },
    { SUPABASE_URL: '', VITE_SUPABASE_URL: PROJECT },
  ]) {
    const r = await run(env);
    assert.deepEqual([r.copy, r.cleanup, r.sent], ['misconfigured', 'failed', []], JSON.stringify(env));
    const log = r.logged.join('\n');
    assert.match(log, /Avatar storage is misconfigured: (VITE_)?SUPABASE_URL/);
    assert.ok(!log.includes('secret-key-value'));
  }
  for (const VITE_SUPABASE_URL of ['', PROJECT, `${PROJECT}/`, 'HTTPS://TESTREF.supabase.co:443']) {
    const r = await run({ VITE_SUPABASE_URL });
    assert.equal(r.sent.length, 2, VITE_SUPABASE_URL);
  }
});

test('avatars: a failed copy is reported for what it is and deletes nothing', async () => {
  await withStorage(3988, {}, async ({ store, base, join }) => {
    const ann = account(base, await join('copyfail'));
    const active: string = (await ann.save(store.upload(ann.id, 1))).json.user.avatarUrl;
    const deletedBefore = store.deleted.length;
    const upload = store.upload(ann.id, 2);

    const gone = /no longer exists/;
    const broken = /not available right now/;
    const retry = /Could not store the picture/;
    const cases: [string, number, object, number, RegExp][] = [
      ['missing source', 400, NO_SUCH_KEY, 409, gone],
      ['missing source, older form', 400, { statusCode: '404', error: 'not_found', message: 'Object not found' }, 409, gone],
      ['missing source, HTTP 404', 404, NO_SUCH_KEY, 409, gone],
      ['bare HTTP 400', 400, {}, 503, retry],
      ['invalid request', 400, { statusCode: '400', code: 'InvalidRequest', error: 'InvalidRequest', message: 'detail-x' }, 503, retry],
      ['another 404', 400, { statusCode: '404', error: 'not_found', message: 'detail-x' }, 503, retry],
      ['server error', 500, { statusCode: '500', code: 'InternalError', message: 'detail-x' }, 503, retry],
      ['rejected key', 400, { statusCode: '403', error: 'Unauthorized', message: 'detail-x' }, 503, broken],
      ['invalid JWT', 400, { statusCode: '400', code: 'InvalidJWT', error: 'InvalidJWT', message: 'detail-x' }, 503, broken],
      ['HTTP 401', 401, { message: 'detail-x' }, 503, broken],
      ['no such bucket', 400, { statusCode: '404', code: 'NoSuchBucket', error: 'Bucket not found', message: 'Bucket not found' }, 503, broken],
    ];
    const check = async (label: string, status: number, message: RegExp) => {
      const r = await ann.save(upload);
      assert.equal(r.status, status, label);
      assert.match(r.json.error, message, label);
      assert.doesNotMatch(JSON.stringify(r.json), /detail-x|test-service-key|Bucket|JWT/, label);
      assert.equal(await ann.current(), active, label);
      assert.ok(store.objects.has(objectName(active)), label);
      assert.equal(store.deleted.length, deletedBefore, label);
    };
    for (const [label, replyStatus, body, status, message] of cases) {
      store.state.copyReply = { status: replyStatus, body };
      await check(label, status, message);
    }
    store.state.copyReply = null;
    store.state.copyDelayMs = 4500;
    await check('timeout', 504, /took too long/);
  });
});

/** On Vercel a database is required to start; this one is never contacted by `copyAvatar`. */
const onVercel = (env: Record<string, string>) => probe({
  VERCEL: '1', DATABASE_URL: 'postgresql://probe@127.0.0.1:1/none', SUPABASE_SERVICE_ROLE_KEY: 'secret-key-value',
  VITE_SUPABASE_URL: PROJECT, ...env,
}, `
  const copy = await storage.copyAvatar('900001-1.png', 900001);
  return { copy: typeof copy === 'string' ? copy : 'copied', sent, logged };
`);

test('avatars: on Vercel the key is used only when both project URLs are present and agree', async () => {
  const cases: [Record<string, string>, RegExp][] = [
    [{ VITE_SUPABASE_URL: '' }, /VITE_SUPABASE_URL is missing/],
    [{ SUPABASE_URL: '' }, /SUPABASE_URL is missing/],
    [{ SUPABASE_URL: '', VITE_SUPABASE_URL: '' }, /SUPABASE_URL is missing/],
    [{ VITE_SUPABASE_URL: 'https://otherref.supabase.co' }, /does not match/],
    [{ VITE_SUPABASE_URL: 'http://testref.supabase.co' }, /VITE_SUPABASE_URL is not https/],
    [{ VITE_SUPABASE_URL: 'https://user@testref.supabase.co' }, /VITE_SUPABASE_URL is not https/],
    [{ VITE_SUPABASE_URL: 'not a url' }, /VITE_SUPABASE_URL is not https/],
    [{ SUPABASE_URL: 'http://testref.supabase.co' }, /SUPABASE_URL is not https/],
  ];
  for (const [env, problem] of cases) {
    const r = await onVercel(env);
    assert.deepEqual([r.copy, r.sent], ['misconfigured', []], JSON.stringify(env));
    const log = r.logged.join('\n');
    assert.match(log, problem, JSON.stringify(env));
    assert.doesNotMatch(log, /secret-key-value|testref|otherref|not a url/, JSON.stringify(env));
  }
  for (const VITE_SUPABASE_URL of [PROJECT, `${PROJECT}/`]) {
    const r = await onVercel({ VITE_SUPABASE_URL });
    assert.deepEqual([r.copy, r.sent.length], ['copied', 1], VITE_SUPABASE_URL);
  }
  // Off Vercel the client's variable may be absent, and without a key nothing is required
  assert.equal((await onVercel({ VERCEL: '', DATABASE_URL: '', VITE_SUPABASE_URL: '' })).copy, 'copied');
  assert.equal((await onVercel({ SUPABASE_SERVICE_ROLE_KEY: '', VITE_SUPABASE_URL: '' })).copy, 'unchecked');
});

test('avatars: on Vercel a missing VITE_SUPABASE_URL answers 503 and keeps the picture', { skip: !db }, async () => {
  await withDatabase('vercel_config', async (url) => {
    for (const [port, vite, expected] of [[3990, '', 503], [3992, PROJECT, 200]] as const) {
      await withStorage(port, { DATABASE_URL: url, VERCEL: '1', VITE_SUPABASE_URL: vite }, async ({ base, store, join }) => {
        const ann = account(base, await join(`vercel${port}`));
        const r = await ann.save(store.upload(ann.id, 1));
        assert.equal(r.status, expected, JSON.stringify(r.json));
        if (expected === 503) {
          assert.equal(r.json.error, 'Picture storage is not available right now.');
          assert.equal(await ann.current(), null);
          assert.equal(store.state.keys.size, 0);
        }
      });
    }
  });
});
