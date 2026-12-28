/**
 * The public `avatars` bucket, as far as the server is concerned: which object a URL names, who owns
 * it, and uploading, copying and removing it with the service role key. The key never leaves the server.
 * Objects are named `<userId>-<digits>.<extension>`.
 *
 * A name that has been used is never made current again: a picture being taken on is first copied to a
 * fresh random name. A delete that arrives late can therefore only remove a file nothing points at.
 */
import { randomInt } from 'node:crypto';
import pool from './db.js';

const PUBLIC_PATH = '/storage/v1/object/public/avatars/';
const TIMEOUT_MS = 3000;
/** Longer than a copy: the bytes travel. With the cleanup it still fits the client's 10 s. */
const UPLOAD_TIMEOUT_MS = 5000;
export const MAX_AVATAR_BYTES = 1024 * 1024;

/** `<ref>.supabase.co`, or its direct storage hostname. */
const PROJECT_HOST = /^[a-z0-9-]+(\.storage)?\.supabase\.co$/;
const DECODE_PASSES = 3;
const ESCAPE = /%[0-9a-f]{2}/i;

/** `none`: nothing to remove. `kept`: left on purpose. `failed`: it should have gone and may not have. */
export type AvatarCleanup = 'none' | 'deleted' | 'kept' | 'failed';

let reported = '';

function isProjectUrl(url: URL | null): boolean {
  return url?.protocol === 'https:' && !url.port && !url.username && !url.password && PROJECT_HOST.test(url.hostname);
}

/** What is wrong with the configuration, naming variables only. Nothing set at all is not a mistake. */
function configurationProblem(url: URL | null): string | null {
  const configured = process.env.SUPABASE_URL ?? '';
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!configured) return key ? 'SUPABASE_URL is missing' : null;
  if (!isProjectUrl(url)) return 'SUPABASE_URL is not https://<project-ref>.supabase.co';
  // Older pages upload to VITE_SUPABASE_URL, so the server must act on that same project. On Vercel the
  // services share it, so there a key without it is refused; locally it may be left out
  const client = process.env.VITE_SUPABASE_URL ?? '';
  if (!client) return key && process.env.VERCEL ? 'VITE_SUPABASE_URL is missing' : null;
  const clientUrl = parse(client);
  if (!isProjectUrl(clientUrl)) return 'VITE_SUPABASE_URL is not https://<project-ref>.supabase.co';
  return clientUrl?.origin === url?.origin ? null : 'SUPABASE_URL does not match VITE_SUPABASE_URL';
}

/**
 * Read on each call, so nothing is captured before the environment is loaded. Only an https Supabase
 * project that the client also uses is accepted, so the service role key cannot go anywhere else.
 */
function settings() {
  const url = parse(process.env.SUPABASE_URL ?? '');
  const problem = configurationProblem(url);
  if (problem && problem !== reported) {
    reported = problem;
    console.error(`Avatar storage is misconfigured: ${problem}`);
  }
  return { origin: url && isProjectUrl(url) && !problem ? url.origin : null, problem, key: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '' };
}

/** A URL without a scheme (`//host/...`) is read as a browser would: it still names that host. */
function parse(value: string): URL | null {
  for (const base of [undefined, 'https://relative.invalid']) {
    try {
      return new URL(value, base);
    } catch {
      // Try it as relative, then give up
    }
  }
  return null;
}

/**
 * Each valid `%XX` by itself, so one bad sequence hides nothing else, for a few passes at most: stored
 * input cannot make this cost more than that. Object names are ASCII.
 */
function decode(value: string): string {
  let text = value;
  for (let pass = 0; pass < DECODE_PASSES && ESCAPE.test(text); pass++) {
    text = text.replace(/%([0-9a-f]{2})/gi, (_, hex: string) => String.fromCharCode(parseInt(hex, 16)));
  }
  return text;
}

/** `<ref>.storage.supabase.co` is the same project as `<ref>.supabase.co`; a trailing dot the same host. */
function projectName(hostname: string): string {
  return hostname.replace(/\.+$/, '').replace(/^([^.]+)\.storage\.supabase\.co$/, '$1.supabase.co');
}

/** Whether a URL is served by the configured project, whatever the scheme. */
function isProjectHost(url: URL): boolean {
  const { origin } = settings();
  return origin !== null && projectName(url.hostname) === projectName(new URL(origin).hostname);
}

/**
 * Whether a URL being saved must pass `ownedObject`: anything on the project's hosts, and anything
 * shaped like avatar storage elsewhere, which is all there is to go by without SUPABASE_URL.
 */
export function isAvatarStorageUrl(value: string): boolean {
  const url = parse(value);
  if (!url) return false;
  if (isProjectHost(url)) return true;
  // Two plain searches: a `.*` pattern takes quadratic time on a long path that repeats its start
  const path = decode(url.pathname).toLowerCase();
  const start = path.indexOf('/storage/v1/');
  return start >= 0 && path.indexOf('/avatars/', start + '/storage/v1/'.length) >= 0;
}

/**
 * The object name, only for the one canonical public URL of a file that carries this user's ID:
 * nothing encoded, no query, no other spelling. Without SUPABASE_URL the project cannot be checked,
 * but everything else must still match.
 */
export function ownedObject(value: string, userId: number): string | null {
  const url = parse(value);
  if (!url) return null;
  const name = url.pathname.slice(PUBLIC_PATH.length);
  if (value !== `${settings().origin ?? url.origin}${PUBLIC_PATH}${name}`) return null;
  return new RegExp(`^${Number(userId)}-\\d+\\.[A-Za-z0-9]{1,10}$`).test(name) ? name : null;
}

async function storage(path: string, method: string, body: unknown, contentType?: string): Promise<Response | null> {
  const { origin, key } = settings();
  if (!origin || !key) return null;
  return fetch(`${origin}/storage/v1/object/${path}`, {
    method,
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'content-type': contentType ?? 'application/json' },
    body: contentType ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body),
    signal: AbortSignal.timeout(contentType ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS),
  });
}

/** A name never used before. */
const freshName = (userId: number, extension: string) =>
  `${userId}-${Date.now()}${String(randomInt(1_000_000)).padStart(6, '0')}.${extension}`;

export interface AvatarImage {
  bytes: Buffer;
  type: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif';
  extension: 'png' | 'jpg' | 'webp' | 'gif';
}

/** The type is what the first bytes say. SVG has none here, so it is never accepted. */
function sniff(b: Buffer): Omit<AvatarImage, 'bytes'> | null {
  const head = b.toString('latin1', 0, 12);
  if (head.startsWith('\x89PNG\r\n\x1a\n')) return { type: 'image/png', extension: 'png' };
  if (head.startsWith('\xff\xd8\xff')) return { type: 'image/jpeg', extension: 'jpg' };
  if (head.startsWith('GIF87a') || head.startsWith('GIF89a')) return { type: 'image/gif', extension: 'gif' };
  if (head.startsWith('RIFF') && head.slice(8) === 'WEBP') return { type: 'image/webp', extension: 'webp' };
  return null;
}

/** A base64 `data:` URL whose content is the image type it declares, within the size limit. */
export function decodeAvatar(dataUrl: string): AvatarImage | null {
  const comma = dataUrl.indexOf(',');
  const declared = /^data:(image\/(?:png|jpeg|webp|gif));base64$/.exec(dataUrl.slice(0, Math.max(0, comma)))?.[1];
  const payload = dataUrl.slice(comma + 1);
  if (!declared || !/^[A-Za-z0-9+/]+={0,2}$/.test(payload)) return null;
  const bytes = Buffer.from(payload, 'base64');
  const found = sniff(bytes);
  return found && found.type === declared && bytes.length <= MAX_AVATAR_BYTES ? { bytes, ...found } : null;
}

/** Why a copy or an upload did not happen. */
export type CopyFailure = 'missing' | 'denied' | 'misconfigured' | 'timeout' | 'failed';

const AUTH_CODES = ['AccessDenied', 'InvalidJWT', 'InvalidSignature', 'SignatureDoesNotMatch', 'ExpiredToken', 'InvalidAccessKeyId'];

/**
 * Storage answers most errors with HTTP 400 and says what happened in the body, so only the body can
 * show that the source is missing. Anything not recognised is a plain failure.
 */
async function storageError(res: Response, action: 'copy' | 'upload'): Promise<CopyFailure> {
  const body = ((await res.json().catch(() => null)) ?? {}) as Record<string, unknown>;
  const { statusCode, code, error, message } = body;
  // Only a short identifier is logged: messages can carry details of the request
  console.error(`Avatar ${action} refused: status ${res.status}`, /^[A-Za-z]{1,40}$/.test(String(code)) ? code : '');
  if (res.status === 401 || res.status === 403 || statusCode === '401' || statusCode === '403' || AUTH_CODES.includes(String(code))) {
    return 'denied';
  }
  if (code === 'NoSuchBucket' || error === 'Bucket not found' || code === 'TenantNotFound') return 'misconfigured';
  if (code === 'NoSuchKey' || (error === 'not_found' && message === 'Object not found')) return 'missing';
  return 'failed';
}

/**
 * Copies a user's object to a name that has never been used and returns its URL.
 * `unchecked`: no service role key, so nothing can be copied, and nothing is ever deleted either.
 */
export async function copyAvatar(name: string, userId: number): Promise<{ url: string } | CopyFailure | 'unchecked'> {
  const { origin, problem } = settings();
  if (problem) return 'misconfigured';
  const fresh = freshName(userId, name.split('.').pop()!);
  try {
    const res = await storage('copy', 'POST', { bucketId: 'avatars', sourceKey: name, destinationKey: fresh });
    if (!res) return 'unchecked';
    return res.ok ? { url: `${origin}${PUBLIC_PATH}${fresh}` } : await storageError(res, 'copy');
  } catch (err: unknown) {
    const timedOut = (err as Error).name === 'TimeoutError';
    console.error(`Avatar copy failed: ${timedOut ? 'timed out' : 'request failed'}`);
    return timedOut ? 'timeout' : 'failed';
  }
}

/**
 * Stores a new picture under the user's name and returns its URL.
 * `unchecked`: storage is not configured, so nothing was sent anywhere.
 */
export async function uploadAvatar(image: AvatarImage, userId: number): Promise<{ url: string } | CopyFailure | 'unchecked'> {
  const { origin, problem } = settings();
  if (problem) return 'misconfigured';
  const fresh = freshName(userId, image.extension);
  try {
    const res = await storage(`avatars/${fresh}`, 'POST', new Uint8Array(image.bytes), image.type);
    if (!res) return 'unchecked';
    return res.ok ? { url: `${origin}${PUBLIC_PATH}${fresh}` } : await storageError(res, 'upload');
  } catch (err: unknown) {
    const timedOut = (err as Error).name === 'TimeoutError';
    console.error(`Avatar upload failed: ${timedOut ? 'timed out' : 'request failed'}`);
    // The answer was lost, so the file may be there
    await storage('avatars', 'DELETE', { prefixes: [fresh] }).catch(() => {});
    return timedOut ? 'timeout' : 'failed';
  }
}

/**
 * Whether a stored URL shows this object. Only the project can serve it, whatever another path says.
 * A project URL still encoded after the last pass could name any file, so it keeps this one.
 */
function refersTo(stored: string, name: string): boolean {
  const url = parse(stored);
  if (!url || !isProjectHost(url)) return false;
  const text = decode(url.href);
  return text.includes(name) || ESCAPE.test(text);
}

/** Removes a picture the user's profile no longer points at. Call only after that is committed. */
export async function removeOldAvatar(previous: string | null, userId: number): Promise<AvatarCleanup> {
  if (!previous || !isAvatarStorageUrl(previous)) return 'none';
  const name = ownedObject(previous, userId);
  if (!name) return 'kept';
  try {
    // Every row, the owner's too. This only narrows what `refersTo` looks at, so it must never drop a
    // row that could match: a parsed URL spells a name its stored text lacks only by losing tabs and
    // line breaks (removed here) or by percent-decoding (any `%` is let through). A row that begins
    // `data:` is never on the project, and can be large.
    const { rows } = await pool.query<{ avatar_url: string }>(
      `SELECT avatar_url FROM users
       WHERE avatar_url NOT ILIKE 'data:%'
         AND (strpos(translate(avatar_url, chr(9) || chr(10) || chr(13), ''), $1) > 0
              OR strpos(avatar_url, '%') > 0)`,
      [name],
    );
    if (rows.some((row) => refersTo(row.avatar_url, name))) return 'kept';
    const res = await storage('avatars', 'DELETE', { prefixes: [name] });
    // Storage answers 200 with an empty list when it removed nothing
    const removed: unknown = res?.ok ? await res.json() : null;
    if (Array.isArray(removed) && removed.length > 0) return 'deleted';
    console.error(`Old avatar not removed for user ${userId}:`, res ? `status ${res.status}` : 'storage is not configured');
  } catch {
    console.error(`Old avatar not removed for user ${userId}: request failed`);
  }
  return 'failed';
}
