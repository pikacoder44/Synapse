import crypto from 'node:crypto';
import { Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import pool, { isUsingMemoryStore } from './db.js';
import { getJwtSecret, isProduction } from './config.js';

export const SESSION_COOKIE = 'synapse_session';

export interface JwtPayload {
  userId: number;
  username: string;
  exp?: number;
  /** Every token issued since cookie sessions has one; tokens stored by the old client do not. */
  jti?: string;
  /** The account's session_version when it was issued. Absent means 0. */
  ver?: number;
}

/** One key per use, all from JWT_SECRET. */
const derivedKey = (use: string) => crypto.createHmac('sha256', getJwtSecret()).update(use).digest();
/**
 * Not the secret itself: a rollback to a release that ignores `ver` must not accept these tokens,
 * or sessions ended by a password change would come back.
 */
const sessionKey = () => derivedKey('synapse-session-v2');

export function signToken(userId: number, username: string, version = 0, lifetimeSeconds?: number): string {
  const expiresIn = lifetimeSeconds ?? (process.env.JWT_EXPIRES_IN ?? '7d') as jwt.SignOptions['expiresIn'];
  return jwt.sign({ userId, username, ver: version }, sessionKey(), { expiresIn, algorithm: 'HS256', jwtid: crypto.randomUUID() });
}

export function verifyToken(token: string): JwtPayload | null {
  const check = (key: string | Buffer) => {
    try {
      return jwt.verify(token, key, { algorithms: ['HS256'] }) as JwtPayload;
    } catch {
      return null;
    }
  };
  const current = check(sessionKey());
  if (current) return current;
  // shortcut: keeps sessions of the previous release signed in (it signed with the secret itself and
  // no `ver`); delete once JWT_EXPIRES_IN has passed since this release went live.
  const legacy = check(getJwtSecret());
  return legacy && legacy.ver === undefined ? legacy : null;
}

function cookieOptions(req: Request) {
  return { httpOnly: true, sameSite: 'lax' as const, secure: isProduction || req.secure, path: '/' };
}

/** Sign the user in: the token only ever lives in an HttpOnly cookie. */
export function startSession(
  req: Request,
  res: Response,
  user: { id: number; username: string; session_version?: number | null },
  lifetimeSeconds?: number,
): void {
  const token = signToken(user.id, user.username, user.session_version ?? 0, lifetimeSeconds);
  const maxAge = ((verifyToken(token)?.exp ?? 0) * 1000) - Date.now();
  res.cookie(SESSION_COOKIE, token, { ...cookieOptions(req), maxAge });
}

export function endSessionCookie(req: Request, res: Response): void {
  res.clearCookie(SESSION_COOKIE, cookieOptions(req));
}

function readCookie(req: Request, wanted: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [name, ...value] = part.trim().split('=');
    if (name === wanted) return value.join('=') || null;
  }
  return null;
}

export const readCookieToken = (req: Request) => readCookie(req, SESSION_COOKIE);

/*
 * A browser that has proved this account's password (or recovery key) before, or holds a live session
 * of it (then only until that session would end). It signs nobody in: it
 * only lets sign-in count that browser's attempts apart from strangers', who can use up the account's
 * shared allowance. Survives sign-out, ends when the password changes.
 */
const DEVICE_COOKIE = 'synapse_device';
const DEVICE_SECONDS = 180 * 86400;
const deviceMac = (body: string) => crypto.createHmac('sha256', derivedKey('synapse-device-v1')).update(body).digest('base64url');

/**
 * With `from`, the same session always gets the same device id, and so one allowance, ending with the
 * session: a stolen one cannot mint new ones or turn into a longer-lived credential.
 */
export function rememberDevice(req: Request, res: Response, user: { id: number; session_version?: number | null }, from?: { token: string; exp: number }): void {
  const now = Math.floor(Date.now() / 1000);
  const expires = from ? Math.min(from.exp, now + DEVICE_SECONDS) : now + DEVICE_SECONDS;
  const id = from ? deviceMac(from.token).slice(0, 22) : crypto.randomBytes(16).toString('base64url');
  const body = `${user.id}.${user.session_version ?? 0}.${id}.${expires}`;
  res.cookie(DEVICE_COOKIE, `${body}.${deviceMac(body)}`, { ...cookieOptions(req), path: '/api/auth', maxAge: (expires - now) * 1000 });
}

/** null unless this server issued it and it has not expired. */
export function readDevice(req: Request): { userId: number; version: number; id: string } | null {
  const [userId, version, id, expires, mac, ...rest] = (readCookie(req, DEVICE_COOKIE) ?? '').split('.');
  if (!mac || rest.length) return null;
  const given = Buffer.from(mac);
  const wanted = Buffer.from(deviceMac(`${userId}.${version}.${id}.${expires}`));
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return null;
  return Number(expires) * 1000 > Date.now() ? { userId: Number(userId), version: Number(version), id } : null;
}

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const memoryRevoked = new Set<string>();

/** Signed-out tokens are refused by every instance until they would have expired anyway. */
export async function revokeToken(token: string): Promise<void> {
  const payload = verifyToken(token);
  if (!payload) return;
  const hash = hashToken(token);
  if (isUsingMemoryStore) {
    memoryRevoked.add(hash);
    return;
  }
  await pool.query(
    `INSERT INTO revoked_sessions (token_hash, expires_at) VALUES ($1, to_timestamp($2))
     ON CONFLICT (token_hash) DO NOTHING`,
    [hash, payload.exp ?? Math.floor(Date.now() / 1000) + 30 * 86400],
  );
  await pool.query('DELETE FROM revoked_sessions WHERE expires_at < NOW()');
}

/**
 * Not signed out, and issued since the account's sessions were last ended (password change or reset).
 * One database round trip.
 */
export async function isSessionLive(token: string, payload: JwtPayload): Promise<boolean> {
  const hash = hashToken(token);
  if (isUsingMemoryStore) {
    if (memoryRevoked.has(hash)) return false;
    const { rows } = await pool.query<{ session_version?: number }>('SELECT * FROM users WHERE id = $1', [payload.userId]);
    return !!rows[0] && (rows[0].session_version ?? 0) === (payload.ver ?? 0);
  }
  const { rows } = await pool.query(
    `SELECT 1 FROM users WHERE id = $1 AND session_version = $2
       AND NOT EXISTS (SELECT 1 FROM revoked_sessions WHERE token_hash = $3)`,
    [payload.userId, payload.ver ?? 0, hash],
  );
  return rows.length > 0;
}
