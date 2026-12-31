/**
 * The home page video: its addresses, the player's states, and that the page cannot load YouTube's player
 * before a press. It reads the component as text; clicking through it needs a browser.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isMissingThumbnail, PLAYER_URL, playerState, THUMBNAIL_URLS, WATCH_URL } from '../src/lib/introVideo.ts';

const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the video is embedded from the cookie-free host and autoplays in the page', () => {
  const url = new URL(PLAYER_URL);
  assert.equal(url.origin, 'https://www.youtube-nocookie.com');
  assert.equal(url.pathname, '/embed/ZsGHz9LF5Go');
  assert.equal(url.searchParams.get('autoplay'), '1');
  assert.equal(url.searchParams.get('playsinline'), '1');
  assert.equal(WATCH_URL, 'https://youtu.be/ZsGHz9LF5Go');
});

test('the thumbnail has a fallback for a video without a large one', () => {
  assert.match(THUMBNAIL_URLS[0], /maxresdefault\.jpg$/);
  assert.match(THUMBNAIL_URLS[1], /hqdefault\.jpg$/);
  assert.equal(isMissingThumbnail(120), true);
  assert.equal(isMissingThumbnail(480), false);
});

test('play loads; the frame or the timeout settles it; a failure can be retried', () => {
  assert.equal(playerState('idle', 'play'), 'loading');
  assert.equal(playerState('loading', 'loaded'), 'ready');
  assert.equal(playerState('loading', 'timeout'), 'failed');
  assert.equal(playerState('loading', 'offline'), 'failed');
  assert.equal(playerState('failed', 'play'), 'loading');
});

test('late events do not undo a newer state', () => {
  assert.equal(playerState('ready', 'timeout'), 'ready');
  assert.equal(playerState('failed', 'loaded'), 'ready');
  assert.equal(playerState('idle', 'loaded'), 'idle');
  assert.equal(playerState('ready', 'play'), 'ready');
});

test('the home page shows the video, and its frame exists only after play', () => {
  assert.match(read('src/pages/HomePage.tsx'), /<VideoIntro \/>/);
  const component = read('src/components/home/VideoIntro.tsx');
  assert.match(component, /state === "idle" \? \(\s*<button/);
  assert.equal(component.match(/<iframe/g)?.length, 1);
  assert.doesNotMatch(read('index.html'), /youtube/i);
});
