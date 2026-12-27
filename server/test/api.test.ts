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
const SECRET = 'test-secret-test-secret-test-secret';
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
      GOOGLE_CLIENT_ID: 'test-google', GITHUB_CLIENT_ID: 'test-github', GITHUB_CLIENT_SECRET: 'test-github-secret', CORS_ORIGIN: 'http://app.test', SEED_SECRET: '', ...env,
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
    const other = await call(`${A}/api/auth/register`, { body: { username: `${provider.slice(0, 2)}o_${run}`, password: PASSWORD, email: taken }, headers: address() });
    assert.equal(other.status, 201, JSON.stringify(other.json));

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
  assert.equal((await call(url, { method: 'PATCH', body: { avatarUrl: 'javascript:alert(1)' }, cookie: user.cookie })).status, 400);
  const ok = await call(url, { method: 'PATCH', body: { name: 'New Name', avatarUrl: 'https://example.com/a.png' }, cookie: user.cookie });
  assert.equal(ok.json.user.name, 'New Name');
});

test('CORS allows listed origins only; seeding is closed; errors stay quiet', async () => {
  const origin = async (value: string) =>
    (await fetch(`${A}/api/health`, { headers: { origin: value } })).headers.get('access-control-allow-origin');
  assert.equal(await origin('http://app.test'), 'http://app.test');
  assert.equal(await origin('https://evil.vercel.app'), null);
  assert.equal(await origin('http://localhost.evil.example'), null);
  assert.equal((await call(`${A}/api/puzzles/seed`, { method: 'POST' })).status, 404);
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
  const child = start(3968, { DATABASE_URL: 'postgresql://secretuser:secretpass@dbsecrethost:5432/secretdb', VERCEL: '1' }, 'pipe');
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
