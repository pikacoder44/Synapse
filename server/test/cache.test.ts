/** The leaderboard cache against a local fake of the Upstash REST API. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { startFakeRedis } from './redis-fake.mjs';

Object.assign(process.env, {
  NODE_ENV: 'test', VERCEL: '', DATABASE_URL: '',
  UPSTASH_REDIS_REST_URL: 'http://127.0.0.1:4121', UPSTASH_REDIS_REST_TOKEN: 'fake-token',
});

let fake: Awaited<ReturnType<typeof startFakeRedis>>;
let cache: typeof import('../src/cache');
test.before(async () => {
  fake = await startFakeRedis(4121);
  cache = await import('../src/cache');
});
test.after(() => fake.close());
test.beforeEach(() => { fake.store.clear(); fake.mode = 'ok'; fake.offsetMs = 0; });

let loads = 0;
const rows = (value: string) => async () => { loads += 1; return [{ value }]; };

test('miss loads, hit does not, and each variant is separate', async () => {
  loads = 0;
  assert.deepEqual(await cache.cachedBoard('color', 50, rows('a')), [{ value: 'a' }]);
  assert.deepEqual(await cache.cachedBoard('color', 50, rows('b')), [{ value: 'a' }]);
  assert.equal(loads, 1);
  assert.deepEqual(await cache.cachedBoard('color', 10, rows('c')), [{ value: 'c' }]);
  assert.deepEqual(await cache.cachedBoard('reaction', 50, rows('d')), [{ value: 'd' }]);
});

test('an entry expires', async () => {
  await cache.cachedBoard('color', 50, rows('a'));
  fake.offsetMs = (cache.BOARD_TTL_SECONDS + 1) * 1000;
  assert.deepEqual(await cache.cachedBoard('color', 50, rows('b')), [{ value: 'b' }]);
});

test('invalidation drops every variant of that board only', async () => {
  await cache.cachedBoard('color', 50, rows('a'));
  await cache.cachedBoard('color', 10, rows('a'));
  await cache.cachedBoard('scale', 10, rows('a'));
  await cache.invalidateBoards('color');
  assert.deepEqual(await cache.cachedBoard('color', 50, rows('b')), [{ value: 'b' }]);
  assert.deepEqual(await cache.cachedBoard('color', 10, rows('b')), [{ value: 'b' }]);
  assert.deepEqual(await cache.cachedBoard('scale', 10, rows('b')), [{ value: 'a' }]);
});

test('rows read before a change are never served after it', async () => {
  await cache.cachedBoard('scale', 10, async () => {
    await cache.invalidateBoards('scale'); // a score is saved while this read is in flight
    return [{ value: 'old' }];
  });
  assert.deepEqual(await cache.cachedBoard('scale', 10, rows('new')), [{ value: 'new' }]);
});

test('an outage reads the database and never throws', async () => {
  await cache.cachedBoard('color', 50, rows('a'));
  fake.mode = 'error';
  assert.deepEqual(await cache.cachedBoard('color', 50, rows('b')), [{ value: 'b' }]);
  await cache.invalidateBoards('color');
});

test('a failed load is not cached', async () => {
  await assert.rejects(cache.cachedBoard('color', 50, async () => { throw new Error('db down'); }), /db down/);
  assert.deepEqual(await cache.cachedBoard('color', 50, rows('a')), [{ value: 'a' }]);
});

test('an oversized board is not sent to Redis', async () => {
  fake.commands.length = 0;
  await cache.cachedBoard('scale', 10, rows('x'.repeat(1_000_000)));
  assert.equal(fake.commands.some(([name]) => name === 'set'), false);
});
