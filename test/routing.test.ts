/**
 * vercel.json routing and caching. This SIMULATES Vercel's matching (sources read as anchored regular
 * expressions, real files before a service's rewrites); it is not proof of what Vercel does.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';

interface Rewrite { source: string; destination: string | { service: string } }
const root = new URL('../', import.meta.url);
const config = JSON.parse(readFileSync(new URL('vercel.json', root), 'utf8')) as {
  services: { app: { rewrites: Rewrite[] } };
  headers: { source: string; headers: { key: string; value: string }[] }[];
  rewrites: Rewrite[];
};
const match = (source: string, url: string) => new RegExp(`^${source}$`).test(url);
const isFile = (url: string) => {
  const file = new URL(`public${url}`, root);
  return existsSync(file) && statSync(file).isFile();
};
/** 'server', the file served, or 404. `built` stands for Vite's output. */
function resolve(url: string, built = ['/index.html', '/assets/index-BaCbUgN8.js']): string | 404 {
  const top = config.rewrites.find((r) => match(r.source, url))?.destination;
  if (typeof top !== 'object') return 404;
  if (top.service === 'server') return 'server';
  if (built.includes(url) || isFile(url)) return url;
  const rewrite = config.services.app.rewrites.find((r) => match(r.source, url));
  return rewrite ? String(rewrite.destination) : 404;
}
const cacheFor = (url: string) =>
  config.headers.filter((r) => match(r.source, url)).flatMap((r) => r.headers.map((h) => h.value));

// Every path the app understands, read from its source so a new route cannot be missed
const app = readFileSync(new URL('src/lib/routes.ts', root), 'utf8');
const routes = [...app.matchAll(/path === "(\/[^"]+)"/g)].map((m) => m[1]);
const deepLinks = ['/', ...routes, '/profile/12', '/user/some_one', '/user/assets', '/Games/ScaleGuess', '/games/scale-guess/'];
const REVALIDATE = 'public, max-age=0, must-revalidate';

test('every deep link loads the app, under a header that revalidates it', () => {
  assert.ok(routes.length >= 15, String(routes.length));
  for (const url of deepLinks) {
    assert.equal(resolve(url), url === '/index.html' ? url : '/index.html', url);
    assert.deepEqual(cacheFor(url), [REVALIDATE], url);
  }
});

test('the API goes to Express, real files resolve, and a missing file is not the page', () => {
  assert.equal(resolve('/api/auth/me'), 'server');
  assert.equal(resolve('/api/scores/leaderboard'), 'server');
  for (const url of ['/assets/index-BaCbUgN8.js', '/fonts/geist.woff2', '/silhouettes/human.svg', '/favicon.svg']) {
    assert.equal(resolve(url), url);
  }
  for (const url of ['/assets/gone-AAAAAAAA.js', '/assets/gone.png', '/fonts/gone.woff2', '/silhouettes/gone.svg', '/api']) {
    assert.equal(resolve(url), 404, url);
  }
});

test('nothing is immutable; files get bounded lifetimes; the API gets no rule', () => {
  // Headers match by path, so a missing hashed name gets this rule too: it must stay short
  const hashed = ['public, max-age=3600'];
  assert.deepEqual(cacheFor('/assets/index-BaCbUgN8.js'), hashed);
  assert.deepEqual(cacheFor('/assets/index-Dp7yo_Bt.css'), hashed);
  assert.deepEqual(cacheFor('/fonts/geist.woff2'), ['public, max-age=604800']);
  assert.match(cacheFor('/silhouettes/human.svg')[0], /max-age=3600/);
  for (const url of ['/favicon.svg', '/icons.svg', '/assets/banners/a.png']) {
    assert.deepEqual(cacheFor(url), ['public, max-age=86400'], url);
  }
  for (const url of ['/assets/plain.js', '/api', '/api/auth/me', '/api/scores/leaderboard', '/api/assets/index-BaCbUgN8.js']) {
    assert.deepEqual(cacheFor(url), [], url);
  }
  assert.deepEqual(cacheFor('/assets/gone-AAAAAAAA.js'), hashed);
  assert.ok(config.headers.every((r) => r.headers.every((h) => !h.value.includes('immutable'))));
});
