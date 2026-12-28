/** Redis configuration and the shared rate limiter. The database is a closed local port. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import type { Request, Response } from 'express';
import { startFakeRedis } from './redis-fake.mjs';

const EMPTY = { UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '', KV_REST_API_URL: '', KV_REST_API_TOKEN: '' };
Object.assign(process.env, EMPTY, {
  NODE_ENV: 'test', VERCEL: '', RATE_LIMITS: '',
  // Nothing listens here, so the database counter fails
  DATABASE_URL: 'postgresql://u:p@127.0.0.1:4129/none', DATABASE_SSL: 'false',
  UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:4120', UPSTASH_REDIS_REST_TOKEN: 'fake-token',
});

let fake: Awaited<ReturnType<typeof startFakeRedis>>;
let rateLimit: typeof import('../src/middleware/rateLimit').rateLimit;
test.before(async () => {
  fake = await startFakeRedis(4120);
  ({ rateLimit } = await import('../src/middleware/rateLimit'));
});
test.after(() => fake.close());

async function hit(limiter: ReturnType<typeof rateLimit>) {
  const out = { status: 200, passed: false, headers: {} as Record<string, string> };
  const res = {
    set(name: string, value: string) { out.headers[name] = value; return res; },
    status(code: number) { out.status = code; return res; },
    json() { return res; },
  };
  await limiter({ ip: '203.0.113.7' } as Request, res as unknown as Response, () => { out.passed = true; });
  return out;
}

test('counts in Redis, under a hashed key that expires with its window', async () => {
  fake.mode = 'ok';
  const limiter = rateLimit({ name: 'redis-count', max: 2, windowSeconds: 600, failClosed: true });
  assert.ok((await hit(limiter)).passed);
  assert.ok((await hit(limiter)).passed);
  const third = await hit(limiter);
  assert.equal(third.status, 429);
  assert.ok(Number(third.headers['Retry-After']) > 0);
  const [key, entry] = [...fake.store].at(-1)!;
  assert.match(key, /^synapse:test:rl:[0-9a-f]{64}:\d+$/);
  assert.ok(!key.includes('203.0.113.7'));
  assert.equal(entry.value, '3');
  assert.ok(entry.expires <= Date.now() + 600_000);
});

test('with no shared counter: failClosed answers 503, the default lets the request through', async () => {
  fake.mode = 'error';
  const closed = await hit(rateLimit({ name: 'closed', max: 2, windowSeconds: 600, failClosed: true }));
  assert.equal(closed.status, 503);
  assert.ok(!closed.passed);
  assert.ok((await hit(rateLimit({ name: 'open', max: 2, windowSeconds: 600 }))).passed);
});

test('a Redis that never answers is given up on after about a second', async () => {
  fake.mode = 'hang';
  const started = Date.now();
  const out = await hit(rateLimit({ name: 'hang', max: 2, windowSeconds: 600, failClosed: true }));
  assert.equal(out.status, 503);
  assert.ok(Date.now() - started < 2500, `${Date.now() - started} ms`);
  fake.mode = 'ok';
});

function configured(env: Record<string, string>) {
  const script = `import('./src/redis.ts').then((m) => { const x = m.default ?? m; console.log(x.redis ? 'on' : 'off'); });`;
  const child = spawnSync(process.execPath, ['--import', 'tsx', '-e', script], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, ...EMPTY, ...env },
    encoding: 'utf8',
  });
  assert.equal(child.status, 0, child.stderr);
  return { state: child.stdout.trim().split('\n').at(-1), log: child.stderr };
}

test('configuration: unset, partial, insecure and KV names', () => {
  assert.equal(configured({}).state, 'off');
  assert.equal(configured({}).log.includes('Redis'), false);
  const partial = configured({ UPSTASH_REDIS_REST_URL: 'https://private-host.example' });
  assert.equal(partial.state, 'off');
  assert.match(partial.log, /UPSTASH_REDIS_REST_TOKEN/);
  assert.doesNotMatch(partial.log, /private-host/);
  for (const url of ['http://private-host.example', 'not a url']) {
    const bad = configured({ UPSTASH_REDIS_REST_URL: url, UPSTASH_REDIS_REST_TOKEN: 'secret-value' });
    assert.equal(bad.state, 'off');
    assert.doesNotMatch(bad.log, /private-host|secret-value|not a url/);
  }
  const local = { UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:4120', UPSTASH_REDIS_REST_TOKEN: 't' };
  assert.equal(configured(local).state, 'on');
  assert.equal(configured({ ...local, NODE_ENV: 'production' }).state, 'off');
  assert.equal(configured({ KV_REST_API_URL: 'https://db.upstash.io', KV_REST_API_TOKEN: 't' }).state, 'on');
});
