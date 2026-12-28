/** Which signing secrets a production process accepts. Each case is its own process. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import path from 'node:path';

function load(env: Record<string, string>) {
  const script = `import('./src/config.ts').then((m) => { (m.default ?? m).getJwtSecret(); });`;
  return spawnSync(process.execPath, ['--import', 'tsx', '-e', script], {
    cwd: path.resolve(__dirname, '..'),
    // Set, even when empty, so that no .env file can supply it
    env: { ...process.env, NODE_ENV: 'test', VERCEL: '', JWT_SECRET: '', ...env },
    encoding: 'utf8',
  });
}

test('production refuses a missing or weak secret without printing it', () => {
  const weak = [
    '', 'short-secret', 'a'.repeat(64), 'abcdefgh12345678'.repeat(3), 'test-secret-test-secret-test-secret',
    'your-secure-jwt-secret-key-at-least-32-characters', 'please-CHANGE_ME-before-you-deploy-this-app',
    'synapse-development-only-jwt-secret', `abc123${' '.repeat(40)}`,
  ];
  for (const env of [{ NODE_ENV: 'production' }, { VERCEL: '1' }]) {
    for (const JWT_SECRET of weak) {
      const child = load({ ...env, JWT_SECRET });
      assert.notEqual(child.status, 0, `accepted: ${JWT_SECRET}`);
      assert.match(child.stderr, /at least 32 random characters/);
      if (JWT_SECRET) assert.ok(!child.stderr.includes(JWT_SECRET), 'the secret was printed');
    }
  }
});

test('production accepts random secrets, and development needs none', () => {
  for (const JWT_SECRET of [randomBytes(32).toString('hex'), randomBytes(32).toString('base64'), randomBytes(24).toString('base64url')]) {
    assert.equal(load({ NODE_ENV: 'production', JWT_SECRET }).status, 0);
  }
  assert.equal(load({}).status, 0);
});

test('with no CORS_ORIGIN, the GitHub callback redirects to localhost only outside production', () => {
  const script = `import('./src/routes/auth/github.ts').then(async (m) => {
    await (m.default.handleGitHubCallback ?? m.handleGitHubCallback)({ query: { code: 'c', state: 's' } }, { redirect: (to) => console.log('TO ' + to) });
    process.exit(0);
  });`;
  const target = (env: Record<string, string>) => spawnSync(process.execPath, ['--import', 'tsx', '-e', script], {
    cwd: path.resolve(__dirname, '..'),
    env: { ...process.env, NODE_ENV: 'test', VERCEL: '', CORS_ORIGIN: '', DATABASE_URL: '', JWT_SECRET: randomBytes(32).toString('hex'), ...env },
    encoding: 'utf8',
  }).stdout.split('\n').find((line) => line.startsWith('TO '));
  assert.equal(target({ NODE_ENV: 'production' }), 'TO /?code=c&state=s');
  assert.equal(target({ VERCEL: '1' }), 'TO /?code=c&state=s');
  assert.equal(target({}), 'TO http://localhost:5173/?code=c&state=s');
});
