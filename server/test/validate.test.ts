// Server rules must agree with what the client plays.
import test from 'node:test';
import assert from 'node:assert/strict';
import truth from '../src/data/scaleTruth.json';
import { describeDbError } from '../src/logSafe';
import { createReadiness } from '../src/ready';
import { colorScore, parseColorRounds, parseReactionRounds, parseScaleRounds, queryLimit, scaleScore } from '../src/validate';
import { calculateColorScore } from '../../src/games/not-color-blind/color';
import { calculateScore } from '../../src/games/scale-guess/utils/scoring';

test('size table matches the client catalogue', async () => {
  // @ts-expect-error plain script without types
  const client = await import('../../scripts/scale-truth.mjs');
  assert.deepEqual(truth, client.truth, 'run: node scripts/scale-truth.mjs');
});

test('scores match the client formulas', () => {
  let seed = 7;
  const rand = (max: number) => (seed = (seed * 48271) % 2147483647) % (max + 1);
  for (let i = 0; i < 2000; i++) {
    const a = { h: rand(360), s: rand(100), b: rand(100) };
    const b = { h: rand(360), s: rand(100), b: rand(100) };
    assert.equal(colorScore(a, b), calculateColorScore(a, b).score);
    const guess = rand(1000) / 37;
    const correct = (rand(1000) + 1) / 53;
    assert.equal(scaleScore(guess, correct), calculateScore(guess, correct));
  }
});

test('ScaleGuess ignores a claimed answer and rejects unknown objects', () => {
  const rounds = ['human', 'giraffe', 'elephant', 'door', 'banana'].map((targetId) => ({ targetId, guess: truth[targetId as keyof typeof truth] * 2, correct: truth[targetId as keyof typeof truth] * 2 }));
  assert.equal(parseScaleRounds(rounds)![0].score, 0);
  assert.equal(parseScaleRounds(rounds.slice(1)), null);
  assert.equal(parseScaleRounds(rounds.map((r) => ({ ...r, targetId: '__proto__' }))), null);
  assert.equal(parseScaleRounds(rounds.map((r) => ({ ...r, guess: Infinity }))), null);
});

test('reaction and colour rounds are bounded', () => {
  assert.equal(parseReactionRounds([1, 1, 1, 1, 1]), null);
  assert.equal(parseReactionRounds([200, 200, 200, 200]), null);
  assert.equal(parseReactionRounds([200, 200, 200, 200, '200']), null);
  assert.deepEqual(parseReactionRounds([100, 200.4, 300, 400, 10000]), [100, 200, 300, 400, 10000]);
  const c = { h: 10, s: 50, b: 50 };
  const round = { targetHsb: c, predictedHsb: c, timeTakenSeconds: 2 };
  assert.equal(parseColorRounds([round, round, round, round, round])!.score, 500);
  assert.equal(parseColorRounds([round]), null);
  assert.equal(parseColorRounds(Array(5).fill({ ...round, targetHsb: { h: 999, s: 1, b: 1 } })), null);
  assert.equal(queryLimit('abc', 50), 50);
  assert.equal(queryLimit('1000', 50), 100);
});

test('round limits: no upper reaction limit, long recall clamped, no repeated ScaleGuess object', () => {
  assert.deepEqual(parseReactionRounds([100, 200, 300, 20_000, 9e9]), [100, 200, 300, 20_000, 3_600_000]);
  assert.equal(parseReactionRounds([99, 200, 200, 200, 200]), null);
  const colour = { h: 1, s: 1, b: 1 };
  const round = { targetHsb: colour, predictedHsb: colour, timeTakenSeconds: 500 };
  assert.equal(parseColorRounds(Array(5).fill(round))!.timeTakenSeconds, 60);
  const scale = (ids: string[]) => parseScaleRounds(ids.map((targetId) => ({ targetId, guess: 1 })));
  assert.ok(scale(['human', 'giraffe', 'elephant', 'door', 'banana']));
  assert.equal(scale(['human', 'giraffe', 'elephant', 'door', 'human']), null);
});

test('readiness: one run at a time, capped backoff, on a timer and on request', async () => {
  let calls = 0;
  let works = false;
  const ensureReady = createReadiness(async () => {
    calls++;
    if (!works) throw new Error('down');
  }, { baseMs: 20, capMs: 40 });
  assert.deepEqual(await Promise.all([ensureReady(), ensureReady()]), [false, false]);
  assert.equal(calls, 1);
  // Not due yet, so a request does not hammer the database
  assert.equal(await ensureReady(), false);
  assert.equal(calls, 1);
  // With no requests it retries by itself, never further apart than the cap
  await new Promise((r) => setTimeout(r, 200));
  assert.ok(calls >= 4, `calls ${calls}`);
  works = true;
  await new Promise((r) => setTimeout(r, 100));
  const settled = calls;
  assert.equal(await ensureReady(), true);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(calls, settled);
});

test('readiness without background: waiting requests share one run, and only a request retries', async () => {
  let calls = 0;
  let settle: (error?: Error) => void = () => {};
  const ensureReady = createReadiness(() => {
    calls++;
    return new Promise<void>((resolve, reject) => { settle = (error) => (error ? reject(error) : resolve()); });
  }, { baseMs: 20, capMs: 20, background: false });

  let answered = false;
  const first = ensureReady().finally(() => { answered = true; });
  const second = ensureReady();
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(answered, false);
  settle(new Error('down'));
  assert.deepEqual(await Promise.all([first, second]), [false, false]);
  assert.equal(calls, 1);

  await new Promise((r) => setTimeout(r, 100));
  assert.equal(calls, 1);

  const retry = ensureReady();
  settle();
  assert.equal(await retry, true);
  assert.equal(await ensureReady(), true);
  assert.equal(calls, 2);
});

test('readiness: a rejection that is not an Error still settles and can be retried', async () => {
  let calls = 0;
  const ensureReady = createReadiness(() => (++calls === 1 ? Promise.reject(undefined) : Promise.resolve()), { baseMs: 1, background: false });
  assert.equal(await ensureReady(), false);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(await ensureReady(), true);
});

test('database errors are logged as a code and a fixed description, never their own text', () => {
  const describe = (message: string, code?: string) => describeDbError(Object.assign(new Error(message), { code }));
  for (const [message, code, expected] of [
    ['getaddrinfo ENOTFOUND dbsecrethost', 'ENOTFOUND', 'code=ENOTFOUND: database host name not found'],
    ['connect ECONNREFUSED dbsecrethost:6543', 'ECONNREFUSED', 'code=ECONNREFUSED: connection refused'],
    ['password authentication failed for user secretuser', '28P01', 'code=28P01: password authentication failed'],
    ['no pg_hba.conf entry for host dbsecrethost, user secretuser', '28000', 'code=28000: authorization rejected'],
    ['(ENOTFOUND) tenant/user secretuser not found', 'XX000', 'code=XX000: server or pooler internal error'],
    ['invalid input syntax for type integer: secretvalue', '22P02', 'code=22P02: invalid data'],
    ['could not connect to dbsecrethost as secretuser', undefined, 'code=none: unrecognised error'],
    ['Query read timeout for secretuser', undefined, 'code=none: unrecognised error'],
    ['secretvalue', 'secretuser', 'code=none: unrecognised error'],
  ] as const) {
    assert.equal(describe(message, code), expected);
  }
  assert.equal(describe('Query read timeout'), 'code=none: query read timeout');
  assert.equal(describe('timeout exceeded when trying to connect'), 'code=none: connection timed out');
  assert.equal(describe('Connection terminated unexpectedly'), 'code=none: connection closed unexpectedly');
  for (const other of [undefined, null, 'dbsecrethost', 42]) {
    assert.equal(describeDbError(other), 'code=none: unrecognised error');
  }
});
