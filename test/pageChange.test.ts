/** Addresses to pages, and the scroll position kept for each history entry. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pathFor, readRoute } from '../src/lib/routes.ts';

test('addresses open their page', () => {
  assert.deepEqual(readRoute({ pathname: '/games/scale-guess', search: '?category=food' }), { route: 'scaleGuess', category: 'food' });
  assert.equal(readRoute({ pathname: '/leaderboard/', search: '' }).route, 'scaleGuessLeaderboard');
  assert.deepEqual(readRoute({ pathname: '/user/Some_One', search: '' }), { route: 'publicProfile', identifier: 'Some_One' });
  assert.equal(readRoute({ pathname: '/nowhere', search: '' }).route, 'home');
  for (const route of ['home', 'scaleGuessLeaderboard', 'notColorBlind', 'humanBenchmarkLeaderboard', 'login', 'register', 'profile'] as const) {
    assert.equal(readRoute({ pathname: pathFor(route), search: '' }).route, route);
  }
});

test('each history entry keeps its own scroll position', async () => {
  // The smallest history the module needs
  const entries: { state: unknown }[] = [{ state: null }];
  let at = 0;
  const page = { scrollY: 0 };
  Object.assign(globalThis, {
    window: page,
    history: {
      get state() { return entries[at].state; },
      pushState(state: unknown) {
        entries.splice(at + 1, Infinity, { state });
        at++;
      },
    },
  });
  const { entry, entryIndex, placeOf, pushEntry, savePlace } = await import('../src/lib/scrollPlaces.ts');

  page.scrollY = 2400;
  savePlace(entryIndex());
  pushEntry('/leaderboard');
  page.scrollY = 90;
  savePlace(entryIndex());
  pushEntry('#login', { dialog: true });
  assert.equal(entryIndex(), 2);
  assert.equal(entry().dialog, true);

  at = 0;
  assert.equal(placeOf(entryIndex()), 2400);
  at = 1;
  assert.equal(entry().dialog, undefined);
  assert.equal(placeOf(entryIndex()), 90);
  assert.equal(placeOf(7), 0);
});
