/** Avatar uploads through the API, against an in-process stand-in for Supabase Storage. Ports 4110-4114. */
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { decodeAvatar, MAX_AVATAR_BYTES } from '../src/avatarStorage';

const PROJECT = 'https://testref.supabase.co';
const ROOT = path.resolve(__dirname, '..');
const BASE = 'http://127.0.0.1:4110';
const DEV = 'http://127.0.0.1:4112';
const PASSWORD = `${randomBytes(18).toString('base64url')}aA1!`;

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const dataUrl = (type: string, bytes: Buffer) => `data:${type};base64,${bytes.toString('base64')}`;
const png = dataUrl('image/png', PNG);

const env = (extra: Record<string, string>) => ({
  ...process.env,
  DATABASE_URL: '', NODE_ENV: 'test', VERCEL: '', TRUST_PROXY: '1', NODE_OPTIONS: '',
  JWT_SECRET: 'storage-test-secret-storage-test-secret', UPSTASH_REDIS_REST_URL: '', UPSTASH_REDIS_REST_TOKEN: '',
  SUPABASE_URL: '', VITE_SUPABASE_URL: '', SUPABASE_SERVICE_ROLE_KEY: '', ...extra,
});

const objects = new Map<string, { type: string; bytes: Buffer }>();
const state = { failUpload: false, hold: null as null | (() => Promise<unknown>), requests: 0 };
const storage = http.createServer((req, res) => {
  const chunks: Buffer[] = [];
  req.on('data', (c) => chunks.push(c));
  req.on('end', async () => {
    state.requests++;
    const body = Buffer.concat(chunks);
    const upload = /^\/storage\/v1\/object\/avatars\/(.+)$/.exec(req.url!);
    if (req.method === 'POST' && upload) {
      if (state.failUpload) { res.writeHead(500).end('{}'); return; }
      await state.hold?.();
      objects.set(upload[1], { type: String(req.headers['content-type']), bytes: body });
      res.end('{}');
      return;
    }
    const removed = (JSON.parse(body.toString()).prefixes as string[]).filter((n) => objects.delete(n));
    res.end(JSON.stringify(removed.map((name) => ({ name }))));
  });
});

const servers: ChildProcess[] = [];
async function start(base: string, extra: Record<string, string>) {
  const toFake = `const f=globalThis.fetch;globalThis.fetch=(u,i)=>f(String(u).replace("${PROJECT}","http://127.0.0.1:4111"),i)`;
  servers.push(spawn(process.execPath, ['--import', 'tsx', '--import', `data:text/javascript,${encodeURIComponent(toFake)}`, 'src/index.ts'], {
    cwd: ROOT, env: env({ PORT: new URL(base).port, ...extra }), stdio: 'ignore',
  }));
  for (let i = 0; i < 100; i++) {
    if (await fetch(`${base}/api/health`).then((r) => r.ok, () => false)) return;
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`no server at ${base}`);
}

async function account(base: string, name: string) {
  const signup = await fetch(`${base}/api/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-synapse-csrf': '1', 'x-forwarded-for': `10.1.1.${name.length}` },
    body: JSON.stringify({ username: name, password: PASSWORD }),
  });
  assert.equal(signup.status, 201);
  const cookie = signup.headers.get('set-cookie')!.split(';')[0];
  const id: number = (await signup.json()).user.id;
  const patch = async (body: object) => {
    const r = await fetch(`${base}/api/auth/profile`, {
      method: 'PATCH', headers: { 'content-type': 'application/json', 'x-synapse-csrf': '1', cookie }, body: JSON.stringify(body),
    });
    return { status: r.status, json: await r.json() };
  };
  const current = async (): Promise<string | null> =>
    (await (await fetch(`${base}/api/auth/me`, { headers: { cookie } })).json()).user.avatarUrl ?? null;
  return { id, patch, current };
}

const objectName = (url: string) => url.split('/avatars/')[1];

test.before(async () => {
  await new Promise<void>((r) => storage.listen(4111, '127.0.0.1', r));
  await start(BASE, { SUPABASE_URL: PROJECT, SUPABASE_SERVICE_ROLE_KEY: 'test-service-key' });
  await start(DEV, {});
});
test.after(() => {
  servers.forEach((s) => s.kill());
  storage.closeAllConnections();
  storage.close();
});

test('only the four image types, declared truthfully and within the size limit, are decoded', () => {
  const samples: [string, Buffer, string][] = [
    ['image/png', PNG, 'png'],
    ['image/jpeg', Buffer.from('ffd8ffe000104a464946', 'hex'), 'jpg'],
    ['image/gif', Buffer.from('GIF89a......'), 'gif'],
    ['image/webp', Buffer.from('RIFF....WEBPVP8 '), 'webp'],
  ];
  for (const [type, bytes, extension] of samples) assert.equal(decodeAvatar(dataUrl(type, bytes))?.extension, extension, type);

  const refused = [
    dataUrl('image/svg+xml', Buffer.from('<svg onload="x"/>')),
    dataUrl('image/png', Buffer.from('<svg onload="x"/>')),
    dataUrl('image/jpeg', PNG),
    dataUrl('text/html', PNG),
    dataUrl('image/webp', Buffer.from('RIFF....WAVEfmt ')),
    `data:image/png,${PNG.toString('base64')}`,
    'data:image/png;base64,', 'data:image/png;base64,@@@@',
    dataUrl('image/png', Buffer.concat([PNG, Buffer.alloc(MAX_AVATAR_BYTES)])),
  ];
  for (const url of refused) assert.equal(decodeAvatar(url), null, url.slice(0, 60));
});

test('an upload is stored under the caller\'s own new name, and replacing it removes the old file', async () => {
  const ann = await account(BASE, 'uploader');
  const first = await ann.patch({ avatarUrl: png, previousAvatarUrl: null });
  assert.equal(first.status, 200, JSON.stringify(first.json));
  const url: string = first.json.user.avatarUrl;
  assert.match(url, new RegExp(`^${PROJECT}/storage/v1/object/public/avatars/${ann.id}-\\d+\\.png$`));
  assert.deepEqual(objects.get(objectName(url)), { type: 'image/png', bytes: PNG });

  const second = await ann.patch({ avatarUrl: png, previousAvatarUrl: url });
  assert.equal(second.json.avatarCleanup, 'deleted');
  assert.deepEqual([...objects.keys()], [objectName(second.json.user.avatarUrl)]);

  // Another player can neither take the picture on nor, by naming it as the one replaced, remove it
  const bob = await account(BASE, 'thief');
  assert.equal((await bob.patch({ avatarUrl: second.json.user.avatarUrl, previousAvatarUrl: null })).status, 400);
  assert.equal((await bob.patch({ avatarUrl: null, previousAvatarUrl: second.json.user.avatarUrl })).status, 200);
  assert.equal((await bob.patch({ avatarUrl: png, previousAvatarUrl: second.json.user.avatarUrl })).status, 409);
  // A user id in the body is ignored: the session decides
  await bob.patch({ id: ann.id, userId: ann.id, avatarUrl: null, previousAvatarUrl: null });
  assert.equal(await ann.current(), second.json.user.avatarUrl);
  assert.equal(objects.size, 1);
});

test('a refused or failed upload leaves no file and no change', async () => {
  objects.clear();
  const cat = await account(BASE, 'refused_one');
  const svg = dataUrl('image/svg+xml', Buffer.from('<svg/>'));
  assert.equal((await cat.patch({ avatarUrl: svg, previousAvatarUrl: null })).status, 400);
  assert.equal((await cat.patch({ avatarUrl: png, previousAvatarUrl: 'https://example.com/stale.png' })).status, 409);

  state.failUpload = true;
  assert.equal((await cat.patch({ avatarUrl: png, previousAvatarUrl: null })).status, 503);
  state.failUpload = false;

  // The picture changes elsewhere while the upload is in flight: the new file is removed again
  const elsewhere = 'https://example.com/a.png';
  state.hold = async () => {
    state.hold = null;
    assert.equal((await cat.patch({ avatarUrl: elsewhere, previousAvatarUrl: null })).status, 200);
  };
  assert.equal((await cat.patch({ avatarUrl: png, previousAvatarUrl: null })).status, 409);
  assert.equal(await cat.current(), elsewhere);
  assert.equal(objects.size, 0);
});

test('without storage, development keeps the data URL and still checks it', async () => {
  const before = state.requests;
  const dee = await account(DEV, 'developer_one');
  assert.equal((await dee.patch({ avatarUrl: dataUrl('image/svg+xml', Buffer.from('<svg/>')), previousAvatarUrl: null })).status, 400);
  assert.equal((await dee.patch({ avatarUrl: png, previousAvatarUrl: null })).status, 200);
  assert.equal(await dee.current(), png);
  assert.equal(state.requests, before);
});

test('without storage, production answers 503 and stores nothing', () => {
  const script = `(async () => {
    const pick = (m, key) => (m[key] ? m : m.default);
    const { handleUpdateProfile } = pick(await import('./src/routes/auth/profile.ts'), 'handleUpdateProfile');
    const out = { status: 0, body: null };
    const res = { status(code) { out.status = code; return res; }, json(body) { out.body = body; return res; } };
    await handleUpdateProfile({ user: { userId: 7, username: 'x' }, body: { avatarUrl: '${png}', previousAvatarUrl: null } }, res);
    process.stdout.write('\\n@@' + JSON.stringify(out));
    process.exit(0);
  })();`;
  const out = execFileSync(process.execPath, ['--import', 'tsx', '-e', script], {
    cwd: ROOT, env: env({ NODE_ENV: 'production' }), encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 30_000,
  });
  const result = JSON.parse(out.slice(out.lastIndexOf('@@') + 2));
  assert.deepEqual(result, { status: 503, body: { error: 'Picture storage is not available right now.' } });
});
